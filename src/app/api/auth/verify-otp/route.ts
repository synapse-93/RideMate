import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import {
  isRvceEmail,
  OTP_MAX_ATTEMPTS,
  SAFE_USER_SELECT,
  setAuthCookie,
  signAuthToken,
  verifyOtpHash,
} from "@/lib/auth";

const verifyOtpSchema = z.object({
  email: z.string().trim().email("Enter a valid email address"),
  otp: z
    .string()
    .trim()
    .regex(/^\d{6}$/, "OTP must be exactly 6 digits"),
});

export async function POST(request: Request) {
  try {
    const rawBody: unknown = await request.json();
    const parsed = verifyOtpSchema.safeParse(rawBody);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Invalid OTP payload" },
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
        {
          alreadyVerified: true,
          error: "This email is already verified. Please sign in with your password.",
        },
        { status: 400 }
      );
    }

    if (user.otpAttempts >= OTP_MAX_ATTEMPTS) {
      await prisma.user.update({
        where: { id: user.id },
        data: { otpCode: null, otpExpiresAt: null },
      });
      return NextResponse.json(
        {
          error:
            "Too many incorrect attempts. Please request a new 6-digit code.",
        },
        { status: 429 }
      );
    }

    if (
      !user.otpCode ||
      !user.otpExpiresAt ||
      user.otpExpiresAt.getTime() < Date.now()
    ) {
      return NextResponse.json(
        {
          error:
            "Verification code has expired. Please request a new 6-digit code.",
        },
        { status: 400 }
      );
    }

    const isMatch = verifyOtpHash(email, parsed.data.otp, user.otpCode);
    if (!isMatch) {
      const nextAttempts = user.otpAttempts + 1;
      const lockedOut = nextAttempts >= OTP_MAX_ATTEMPTS;

      await prisma.user.update({
        where: { id: user.id },
        data: {
          otpAttempts: nextAttempts,
          ...(lockedOut ? { otpCode: null, otpExpiresAt: null } : {}),
        },
      });

      if (lockedOut) {
        return NextResponse.json(
          {
            error:
              "Too many incorrect attempts (5/5). Request a new 6-digit code to continue.",
          },
          { status: 429 }
        );
      }

      const remaining = OTP_MAX_ATTEMPTS - nextAttempts;
      return NextResponse.json(
        {
          error: `Incorrect 6-digit code. ${remaining} attempt${
            remaining === 1 ? "" : "s"
          } remaining.`,
        },
        { status: 400 }
      );
    }

    const rvceVerified = isRvceEmail(user.email);

    const updatedUser = await prisma.user.update({
      where: { id: user.id },
      data: {
        emailVerified: true,
        rvceVerified,
        ...(rvceVerified ? { idVerificationStatus: "APPROVED" } : {}),
        otpCode: null,
        otpExpiresAt: null,
        otpAttempts: 0,
      },
      select: SAFE_USER_SELECT,
    });

    const token = await signAuthToken({
      userId: updatedUser.id,
      email: updatedUser.email,
      role: updatedUser.role,
      gender: updatedUser.gender,
    });
    await setAuthCookie(token);

    return NextResponse.json({ user: updatedUser });
  } catch (error: unknown) {
    console.error("Verify OTP error:", error);
    return NextResponse.json(
      { error: "Failed to verify OTP." },
      { status: 500 }
    );
  }
}
