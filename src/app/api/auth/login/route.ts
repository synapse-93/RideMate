import { NextResponse } from "next/server";
import bcrypt from "bcryptjs";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import {
  generateOtpCode,
  getOtpCooldownRemainingSec,
  hashOtpCode,
  OTP_RESEND_COOLDOWN_MS,
  OTP_TTL_MS,
  SAFE_USER_SELECT,
  setAuthCookie,
  signAuthToken,
} from "@/lib/auth";
import { sendOtpEmail } from "@/lib/mailer";

const loginSchema = z.object({
  email: z.string().trim().email("Enter a valid email address"),
  password: z.string().min(1, "Password is required"),
});

export async function POST(request: Request) {
  try {
    const rawBody: unknown = await request.json();
    const parsed = loginSchema.safeParse(rawBody);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Invalid credentials" },
        { status: 400 }
      );
    }

    const email = parsed.data.email.toLowerCase();
    const user = await prisma.user.findUnique({ where: { email } });
    if (!user) {
      return NextResponse.json(
        { error: "Invalid email or password." },
        { status: 401 }
      );
    }

    const validPassword = await bcrypt.compare(
      parsed.data.password,
      user.passwordHash
    );
    if (!validPassword) {
      return NextResponse.json(
        { error: "Invalid email or password." },
        { status: 401 }
      );
    }

    if (!user.emailVerified) {
      const remaining = getOtpCooldownRemainingSec(user.otpSentAt);
      let cooldownSeconds = remaining;

      if (remaining === 0) {
        const otp = generateOtpCode();
        const otpHash = hashOtpCode(email, otp);
        const now = new Date();

        await prisma.user.update({
          where: { id: user.id },
          data: {
            otpCode: otpHash,
            otpExpiresAt: new Date(now.getTime() + OTP_TTL_MS),
            otpAttempts: 0,
            otpSentAt: now,
          },
        });

        try {
          await sendOtpEmail({
            to: user.email,
            fullName: user.fullName,
            otp,
            expiresMinutes: Math.round(OTP_TTL_MS / 60000),
          });
          cooldownSeconds = Math.round(OTP_RESEND_COOLDOWN_MS / 1000);
        } catch (mailError: unknown) {
          console.error("Failed to send OTP on unverified login:", mailError);
        }
      }

      return NextResponse.json(
        {
          error:
            remaining > 0
              ? `Please enter the 6-digit code sent to ${user.email}. You can request a new code in ${remaining}s.`
              : `Please enter the 6-digit verification code we just sent to ${user.email}.`,
          requiresVerification: true,
          email: user.email,
          cooldownSeconds,
        },
        { status: 403 }
      );
    }

    const token = await signAuthToken({
      userId: user.id,
      email: user.email,
      role: user.role,
      gender: user.gender,
    });
    await setAuthCookie(token);

    const safeUser = await prisma.user.findUnique({
      where: { id: user.id },
      select: SAFE_USER_SELECT,
    });

    return NextResponse.json({ user: safeUser });
  } catch (error: unknown) {
    console.error("Login error:", error);
    return NextResponse.json(
      { error: "Login failed. Ensure database is running and seeded." },
      { status: 500 }
    );
  }
}
