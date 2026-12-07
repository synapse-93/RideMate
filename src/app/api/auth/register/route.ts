import { NextResponse } from "next/server";
import bcrypt from "bcryptjs";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import {
  generateOtpCode,
  hashOtpCode,
  isRvceEmail,
  OTP_RESEND_COOLDOWN_MS,
  OTP_TTL_MS,
  SAFE_USER_SELECT,
} from "@/lib/auth";
import { sendOtpEmail } from "@/lib/mailer";
import { normalizeUsername, USERNAME_REGEX } from "@/lib/username";

const registerSchema = z.object({
  email: z.string().trim().email("Enter a valid email address"),
  username: z
    .string()
    .transform(normalizeUsername)
    .refine(
      (val) => USERNAME_REGEX.test(val),
      "Username must be 3–20 lowercase letters, numbers, or underscores"
    ),
  password: z
    .string()
    .min(8, "Password must be at least 8 characters")
    .max(100),
  fullName: z.string().trim().min(2, "Full name is required").max(80),
  gender: z.enum(["MALE", "FEMALE", "OTHER"]),
  collegeIdNumber: z.string().trim().max(40).optional(),
  phone: z.string().trim().max(24).optional(),
});

export async function POST(request: Request) {
  try {
    const rawBody: unknown = await request.json();
    const parsed = registerSchema.safeParse(rawBody);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Invalid input" },
        { status: 400 }
      );
    }

    const email = parsed.data.email.toLowerCase();
    const username = parsed.data.username;

    const [existingEmail, existingUsername] = await Promise.all([
      prisma.user.findUnique({ where: { email } }),
      prisma.user.findUnique({ where: { username } }),
    ]);

    if (existingEmail) {
      if (!existingEmail.emailVerified) {
        return NextResponse.json(
          {
            error:
              "This email is already registered and awaiting OTP verification. Sign in to enter your code or request a new one.",
            requiresVerification: true,
            email,
          },
          { status: 409 }
        );
      }
      return NextResponse.json(
        { error: "An account with this email already exists." },
        { status: 409 }
      );
    }

    if (existingUsername) {
      return NextResponse.json(
        { error: `Username @${username} is already taken. Try another.` },
        { status: 409 }
      );
    }

    const passwordHash = await bcrypt.hash(parsed.data.password, 10);
    const otp = generateOtpCode();
    const otpHash = hashOtpCode(email, otp);
    const now = new Date();
    const otpExpiresAt = new Date(now.getTime() + OTP_TTL_MS);

    const user = await prisma.user.create({
      data: {
        email,
        username,
        passwordHash,
        fullName: parsed.data.fullName,
        gender: parsed.data.gender,
        collegeIdNumber: parsed.data.collegeIdNumber || null,
        phone: parsed.data.phone || null,
        emailVerified: false,
        rvceVerified: false,
        otpCode: otpHash,
        otpExpiresAt,
        otpAttempts: 0,
        otpSentAt: now,
      },
      select: SAFE_USER_SELECT,
    });

    let mailResult: { delivered: boolean; mode: "smtp" | "dev_console" };
    try {
      mailResult = await sendOtpEmail({
        to: email,
        fullName: parsed.data.fullName,
        otp,
        expiresMinutes: Math.round(OTP_TTL_MS / 60000),
      });
    } catch (mailError: unknown) {
      // Roll back the unverified user so they can retry cleanly once SMTP works
      await prisma.user.delete({ where: { id: user.id } }).catch(() => null);
      console.error("Failed to send OTP email during registration:", mailError);
      return NextResponse.json(
        {
          error:
            "Unable to deliver verification email right now. Please check email settings and try again.",
        },
        { status: 503 }
      );
    }

    return NextResponse.json(
      {
        user,
        emailSent: mailResult.delivered,
        deliveryMode: mailResult.mode,
        cooldownSeconds: Math.round(OTP_RESEND_COOLDOWN_MS / 1000),
        isRvceDomain: isRvceEmail(email),
        message:
          mailResult.mode === "smtp"
            ? `We sent a 6-digit verification code to ${email}. Enter it below within 10 minutes.`
            : `Dev mode: SMTP_USER is not set. Check the server terminal log for the 6-digit code sent to ${email}.`,
      },
      { status: 201 }
    );
  } catch (error: unknown) {
    console.error("Register error:", error);
    return NextResponse.json(
      { error: "Unable to complete registration. Check database connectivity." },
      { status: 500 }
    );
  }
}
