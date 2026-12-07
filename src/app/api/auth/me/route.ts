import { NextResponse } from "next/server";
import { getCurrentUser, setAuthCookie, signAuthToken } from "@/lib/auth";

export const dynamic = "force-dynamic";

const NO_STORE_HEADERS = {
  "Cache-Control": "no-store, no-cache, must-revalidate, private",
  Pragma: "no-cache",
} as const;

export async function GET() {
  try {
    const user = await getCurrentUser();
    if (user) {
      // Sliding 30-day session refresh so active mobile & web users stay signed in
      const refreshedToken = await signAuthToken({
        userId: user.id,
        email: user.email,
        role: user.role,
        gender: user.gender,
      });
      await setAuthCookie(refreshedToken);
    }

    return NextResponse.json({ user }, { headers: NO_STORE_HEADERS });
  } catch (error: unknown) {
    console.error("GET /api/auth/me error:", error);
    return NextResponse.json(
      { error: "Unable to verify session right now." },
      { status: 503, headers: NO_STORE_HEADERS }
    );
  }
}
