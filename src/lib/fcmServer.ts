import { importPKCS8, SignJWT } from "jose";

export interface FcmDispatchPayload {
  type: "SOS_CALL" | "SOS_ACK" | "NOTIFICATION";
  title: string;
  body: string;
  url?: string;
  sosEventId?: string;
}

interface FirebaseServiceAccount {
  project_id: string;
  client_email: string;
  private_key: string;
}

interface CachedAccessToken {
  token: string;
  expiresAtMs: number;
}

let cachedAccessToken: CachedAccessToken | null = null;

function parseServiceAccountFromEnv(): FirebaseServiceAccount | null {
  const rawJson = process.env.FIREBASE_SERVICE_ACCOUNT_JSON?.trim();
  if (rawJson) {
    try {
      const decoded = rawJson.startsWith("{")
        ? rawJson
        : Buffer.from(rawJson, "base64").toString("utf8");
      const parsed = JSON.parse(decoded) as Partial<FirebaseServiceAccount>;
      if (
        typeof parsed.project_id === "string" &&
        typeof parsed.client_email === "string" &&
        typeof parsed.private_key === "string"
      ) {
        return {
          project_id: parsed.project_id,
          client_email: parsed.client_email,
          private_key: parsed.private_key.replace(/\\n/g, "\n"),
        };
      }
    } catch (err: unknown) {
      console.error("Invalid FIREBASE_SERVICE_ACCOUNT_JSON:", err);
    }
  }

  const projectId = process.env.FIREBASE_PROJECT_ID?.trim();
  const clientEmail = process.env.FIREBASE_CLIENT_EMAIL?.trim();
  const privateKey = process.env.FIREBASE_PRIVATE_KEY?.trim();

  if (projectId && clientEmail && privateKey) {
    return {
      project_id: projectId,
      client_email: clientEmail,
      private_key: privateKey.replace(/\\n/g, "\n"),
    };
  }

  return null;
}

export function isFcmConfigured(): boolean {
  return parseServiceAccountFromEnv() !== null;
}

async function getGoogleFcmAccessToken(
  sa: FirebaseServiceAccount
): Promise<string | null> {
  const now = Date.now();
  if (cachedAccessToken && cachedAccessToken.expiresAtMs - now > 120_000) {
    return cachedAccessToken.token;
  }

  try {
    const key = await importPKCS8(sa.private_key, "RS256");
    const assertion = await new SignJWT({
      scope: "https://www.googleapis.com/auth/firebase.messaging",
    })
      .setProtectedHeader({ alg: "RS256", typ: "JWT" })
      .setIssuer(sa.client_email)
      .setSubject(sa.client_email)
      .setAudience("https://oauth2.googleapis.com/token")
      .setIssuedAt()
      .setExpirationTime("1h")
      .sign(key);

    const tokenRes = await fetch("https://oauth2.googleapis.com/token", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
        assertion,
      }),
      cache: "no-store",
    });

    if (!tokenRes.ok) {
      console.error("FCM OAuth token exchange failed:", tokenRes.status);
      return null;
    }

    const tokenJson = (await tokenRes.json()) as {
      access_token?: string;
      expires_in?: number;
    };
    if (!tokenJson.access_token) return null;

    const expiresInSec =
      typeof tokenJson.expires_in === "number" ? tokenJson.expires_in : 3600;
    cachedAccessToken = {
      token: tokenJson.access_token,
      expiresAtMs: now + expiresInSec * 1000,
    };
    return cachedAccessToken.token;
  } catch (err: unknown) {
    console.error("Failed to sign FCM OAuth JWT:", err);
    return null;
  }
}

export async function sendFcmToTokens(
  tokens: Array<{ id: string; token: string }>,
  payload: FcmDispatchPayload
): Promise<{ staleIds: string[] }> {
  const staleIds: string[] = [];
  if (tokens.length === 0) return { staleIds };

  const sa = parseServiceAccountFromEnv();
  if (!sa) return { staleIds };

  const accessToken = await getGoogleFcmAccessToken(sa);
  if (!accessToken) return { staleIds };

  const endpoint = `https://fcm.googleapis.com/v1/projects/${encodeURIComponent(
    sa.project_id
  )}/messages:send`;
  const isSosCall = payload.type === "SOS_CALL";

  await Promise.all(
    tokens.map(async (row) => {
      try {
        const dataMap: Record<string, string> = {
          type: payload.type,
          title: payload.title,
          body: payload.body,
          url: payload.url ?? "/",
          urgent: isSosCall ? "true" : "false",
        };
        if (payload.sosEventId) {
          dataMap.sosEventId = payload.sosEventId;
        }

        // For SOS calls, send a high-priority data-only message so our native
        // RideMateFirebaseMessagingService ALWAYS executes onMessageReceived
        // even when the Android APK is backgrounded or closed, raising a
        // full-screen lockscreen call alert.
        const message = isSosCall
          ? {
              token: row.token,
              data: dataMap,
              android: {
                priority: "HIGH",
                ttl: "120s",
              },
            }
          : {
              token: row.token,
              notification: {
                title: payload.title,
                body: payload.body,
              },
              data: dataMap,
              android: {
                priority: "HIGH",
                ttl: "3600s",
                notification: {
                  channel_id: "ridemate_general",
                  color: "#FF5A26",
                },
              },
            };

        const res = await fetch(endpoint, {
          method: "POST",
          headers: {
            Authorization: `Bearer ${accessToken}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({ message }),
          cache: "no-store",
        });

        if (!res.ok) {
          const text = await res.text().catch(() => "");
          if (
            res.status === 404 ||
            text.includes("UNREGISTERED") ||
            text.includes("registration-token-not-registered")
          ) {
            staleIds.push(row.id);
          }
        }
      } catch {
        // Ignore transient network errors per device
      }
    })
  );

  return { staleIds };
}
