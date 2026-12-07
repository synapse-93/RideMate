import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import {
  generateOtpCode,
  getOtpCooldownRemainingSec,
  hashOtpCode,
  OTP_RESEND_COOLDOWN_MS,
  OTP_TTL_MS,
} from "@/lib/auth";
import { sendOtpEmail } from "@/lib/mailer";

const resendOtpSchema = z.object({
  email: z.string().trim().email("Enter a valid email address"),
});

export async function POST(request: Request) {
  try {
    const rawBody: unknown = await request.json();
    const parsed = resendOtpSchema.safeParse(rawBody);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Invalid email address" },
        { status: 400 }
      );
    }

    const email = parsed.data.email.toLowerCase();
    const user = await prisma.user.findUnique({ where: { email } });

    if (!user) {
      return NextResponse.json(
        { error: "No account found for this email." },
        { status: 404 }
      );
    }

    if (user.emailVerified) {
      return NextResponse.json(
        { error: "This email is already verified. Please sign in directly." },
        { status: 400 }
      );
    }

    const retryAfterSec = getOtpCooldownRemainingSec(user.otpSentAt);
    if (retryAfterSec > 0) {
      return NextResponse.json(
        {
          error: `Please wait ${retryAfterSec}s before requesting another code.`,
          retryAfterSec,
        },
        { status: 429 }
      );
    }

    const otp = generateOtpCode();
    const otpHash = hashOtpCode(email, otp);
    const now = new Date();
    const otpExpiresAt = new Date(now.getTime() + OTP_TTL_MS);

    await prisma.user.update({
      where: { id: user.id },
      data: {
        otpCode: otpHash,
        otpExpiresAt,
        otpAttempts: 0,
        otpSentAt: now,
      },
    });

    const mailResult = await sendOtpEmail({
      to: email,
      fullName: user.fullName,
      otp,
      expiresMinutes: Math.round(OTP_TTL_MS / 60000),
    });

    return NextResponse.json({
      ok: true,
      emailSent: mailResult.delivered,
      deliveryMode: mailResult.mode,
      cooldownSeconds: Math.round(OTP_RESEND_COOLDOWN_MS / 1000),
      message:
        mailResult.mode === "smtp"
          ? `A fresh 6-digit code was sent to ${email}.`
          : `Dev mode: Check the server terminal log for the new code for ${email}.`,
    });
  } catch (error: unknown) {
    console.error("Resend OTP error:", error);
    return NextResponse.json(
      { error: "Unable to resend verification code right now." },
      { status: 500 }
    );
  }
}
