import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { getCurrentUser } from "@/lib/auth";
import { getVapidPublicKey, isFcmConfigured } from "@/lib/pushServer";

export const dynamic = "force-dynamic";

const webSubscriptionSchema = z.object({
  platform: z.literal("WEB").optional(),
  endpoint: z.string().url().max(2048),
  keys: z.object({
    p256dh: z.string().min(10).max(512),
    auth: z.string().min(6).max(256),
  }),
});

const androidTokenSchema = z.object({
  platform: z.literal("ANDROID"),
  token: z.string().trim().min(20).max(1024),
});

const registerSchema = z.union([androidTokenSchema, webSubscriptionSchema]);

export async function GET() {
  const publicKey = getVapidPublicKey();
  return NextResponse.json({
    publicKey,
    configured: Boolean(publicKey),
    fcmConfigured: isFcmConfigured(),
  });
}

export async function POST(request: Request) {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const raw: unknown = await request.json();
    const parsed = registerSchema.safeParse(raw);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Invalid push registration payload" },
        { status: 400 }
      );
    }

    if (parsed.data.platform === "ANDROID") {
      await prisma.deviceToken.upsert({
        where: { token: parsed.data.token },
        update: { userId: user.id, platform: "ANDROID" },
        create: {
          userId: user.id,
          token: parsed.data.token,
          platform: "ANDROID",
        },
      });
      return NextResponse.json({ ok: true, platform: "ANDROID" });
    }

    const tokenStr = JSON.stringify({
      endpoint: parsed.data.endpoint,
      keys: parsed.data.keys,
    });

    await prisma.deviceToken.upsert({
      where: { token: tokenStr },
      update: { userId: user.id, platform: "WEB" },
      create: {
        userId: user.id,
        token: tokenStr,
        platform: "WEB",
      },
    });

    return NextResponse.json({ ok: true, platform: "WEB" });
  } catch (err: unknown) {
    console.error("POST /api/push/subscribe error:", err);
    return NextResponse.json(
      { error: "Failed to save push registration" },
      { status: 500 }
    );
  }
}

export async function DELETE(request: Request) {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const raw: unknown = await request.json();
    const parsed = registerSchema.safeParse(raw);
    if (!parsed.success) {
      return NextResponse.json({ ok: true });
    }

    const tokenStr =
      parsed.data.platform === "ANDROID"
        ? parsed.data.token
        : JSON.stringify({
            endpoint: parsed.data.endpoint,
            keys: parsed.data.keys,
          });

    await prisma.deviceToken.deleteMany({
      where: { userId: user.id, token: tokenStr },
    });
    return NextResponse.json({ ok: true });
  } catch {
    return NextResponse.json({ ok: true });
  }
}
