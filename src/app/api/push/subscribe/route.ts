import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { getCurrentUser } from "@/lib/auth";
import { getVapidPublicKey } from "@/lib/pushServer";

export const dynamic = "force-dynamic";

const subscriptionSchema = z.object({
  endpoint: z.string().url().max(2048),
  keys: z.object({
    p256dh: z.string().min(10).max(512),
    auth: z.string().min(6).max(256),
  }),
});

export async function GET() {
  const publicKey = getVapidPublicKey();
  return NextResponse.json({
    publicKey,
    configured: Boolean(publicKey),
  });
}

export async function POST(request: Request) {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const raw: unknown = await request.json();
    const parsed = subscriptionSchema.safeParse(raw);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Invalid push subscription payload" },
        { status: 400 }
      );
    }

    const tokenStr = JSON.stringify(parsed.data);

    await prisma.deviceToken.upsert({
      where: { token: tokenStr },
      update: { userId: user.id, platform: "WEB" },
      create: {
        userId: user.id,
        token: tokenStr,
        platform: "WEB",
      },
    });

    return NextResponse.json({ ok: true });
  } catch (err: unknown) {
    console.error("POST /api/push/subscribe error:", err);
    return NextResponse.json(
      { error: "Failed to save push subscription" },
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
    const parsed = subscriptionSchema.safeParse(raw);
    if (!parsed.success) {
      return NextResponse.json({ ok: true });
    }
    const tokenStr = JSON.stringify(parsed.data);
    await prisma.deviceToken.deleteMany({
      where: { userId: user.id, token: tokenStr },
    });
    return NextResponse.json({ ok: true });
  } catch {
    return NextResponse.json({ ok: true });
  }
}
