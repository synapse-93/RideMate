import { sendNotification, setVapidDetails } from "web-push";
import { isFcmConfigured, sendFcmToTokens } from "@/lib/fcmServer";
import { prisma } from "@/lib/prisma";

export interface PushPayload {
  type: "SOS_CALL" | "SOS_ACK" | "NOTIFICATION";
  title: string;
  body: string;
  url?: string;
  sosEventId?: string;
}

interface StoredWebPushSubscription {
  endpoint: string;
  keys: {
    p256dh: string;
    auth: string;
  };
}

let vapidConfigured = false;

export function getVapidPublicKey(): string | null {
  const pub = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY?.trim();
  const priv = process.env.VAPID_PRIVATE_KEY?.trim();
  if (!pub || !priv) return null;
  return pub;
}

export { isFcmConfigured };

function ensureVapidConfigured(): boolean {
  if (vapidConfigured) return true;
  const pub = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY?.trim();
  const priv = process.env.VAPID_PRIVATE_KEY?.trim();
  const subject =
    process.env.VAPID_SUBJECT?.trim() || "mailto:safety@ridemate.campus";

  if (!pub || !priv) {
    return false;
  }

  try {
    setVapidDetails(subject, pub, priv);
    vapidConfigured = true;
    return true;
  } catch (err: unknown) {
    console.error("Failed to configure VAPID:", err);
    return false;
  }
}

export async function sendPushToUsers(
  userIds: string[],
  payload: PushPayload
): Promise<void> {
  if (userIds.length === 0) return;

  const webEnabled = ensureVapidConfigured();
  const fcmEnabled = isFcmConfigured();
  if (!webEnabled && !fcmEnabled) return;

  try {
    const tokens = await prisma.deviceToken.findMany({
      where: {
        userId: { in: userIds },
      },
      select: { id: true, token: true, platform: true },
    });

    if (tokens.length === 0) return;

    const webTokens = webEnabled
      ? tokens.filter((t) => t.platform === "WEB")
      : [];
    const androidTokens = fcmEnabled
      ? tokens.filter((t) => t.platform === "ANDROID")
      : [];

    const staleIds: string[] = [];

    const tasks: Array<Promise<void>> = [];

    if (webTokens.length > 0) {
      const jsonPayload = JSON.stringify(payload);
      tasks.push(
        Promise.all(
          webTokens.map(async (row) => {
            try {
              const parsed = JSON.parse(row.token) as StoredWebPushSubscription;
              if (
                !parsed?.endpoint ||
                !parsed?.keys?.p256dh ||
                !parsed?.keys?.auth
              ) {
                staleIds.push(row.id);
                return;
              }
              await sendNotification(parsed, jsonPayload, {
                urgency: payload.type === "SOS_CALL" ? "high" : "normal",
                TTL: payload.type === "SOS_CALL" ? 120 : 3600,
              });
            } catch (err: unknown) {
              const statusCode =
                typeof err === "object" &&
                err !== null &&
                "statusCode" in err &&
                typeof (err as { statusCode?: unknown }).statusCode === "number"
                  ? (err as { statusCode: number }).statusCode
                  : 0;
              if (statusCode === 404 || statusCode === 410) {
                staleIds.push(row.id);
              }
            }
          })
        ).then(() => undefined)
      );
    }

    if (androidTokens.length > 0) {
      tasks.push(
        sendFcmToTokens(androidTokens, payload).then((res) => {
          staleIds.push(...res.staleIds);
        })
      );
    }

    await Promise.all(tasks);

    if (staleIds.length > 0) {
      await prisma.deviceToken.deleteMany({
        where: { id: { in: staleIds } },
      });
    }
  } catch (err: unknown) {
    console.error("sendPushToUsers failed:", err);
  }
}
