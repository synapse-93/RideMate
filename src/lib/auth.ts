import crypto from "crypto";
import { cookies } from "next/headers";
import type {
  Gender,
  IdVerificationStatus,
  Role,
  VehicleType,
} from "@prisma/client";
import { prisma } from "./prisma";
import {
  AUTH_COOKIE_NAME,
  TOKEN_TTL_SECONDS,
  signAuthToken,
  verifyAuthToken,
  type AuthTokenPayload,
} from "./jwt";

export { AUTH_COOKIE_NAME, signAuthToken, verifyAuthToken };
export type { AuthTokenPayload };

export interface SafeUser {
  id: string;
  email: string;
  username: string | null;
  fullName: string;
  collegeIdNumber: string | null;
  gender: Gender;
  role: Role;
  emailVerified: boolean;
  rvceVerified: boolean;
  idCardUrl: string | null;
  idVerificationStatus: IdVerificationStatus;
  vehicleType: VehicleType;
  vehicleModel: string | null;
  vehiclePlate: string | null;
  showPhonePrivacy: boolean;
  phone: string | null;
  avgRating: number;
  totalRatings: number;
  emergencyContactName: string | null;
  emergencyContactPhone: string | null;
  createdAt: Date;
}

export const SAFE_USER_SELECT = {
  id: true,
  email: true,
  username: true,
  fullName: true,
  collegeIdNumber: true,
  gender: true,
  role: true,
  emailVerified: true,
  rvceVerified: true,
  idCardUrl: true,
  idVerificationStatus: true,
  vehicleType: true,
  vehicleModel: true,
  vehiclePlate: true,
  showPhonePrivacy: true,
  phone: true,
  avgRating: true,
  totalRatings: true,
  emergencyContactName: true,
  emergencyContactPhone: true,
  createdAt: true,
} as const;

export async function setAuthCookie(token: string): Promise<void> {
  const cookieStore = await cookies();
  const expires = new Date(Date.now() + TOKEN_TTL_SECONDS * 1000);
  cookieStore.set(AUTH_COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: TOKEN_TTL_SECONDS,
    expires,
  });
}

export async function clearAuthCookie(): Promise<void> {
  const cookieStore = await cookies();
  cookieStore.set(AUTH_COOKIE_NAME, "", {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 0,
    expires: new Date(0),
  });
}

export async function getCurrentUser(): Promise<SafeUser | null> {
  const cookieStore = await cookies();
  const token = cookieStore.get(AUTH_COOKIE_NAME)?.value;
  if (!token) {
    return null;
  }

  const verified = await verifyAuthToken(token);
  if (!verified) {
    return null;
  }

  const user = await prisma.user.findUnique({
    where: { id: verified.userId },
    select: SAFE_USER_SELECT,
  });

  return user;
}

export const OTP_TTL_MS = 10 * 60 * 1000;
export const OTP_MAX_ATTEMPTS = 5;
export const OTP_RESEND_COOLDOWN_MS = 60 * 1000;

export function isRvceEmail(email: string): boolean {
  const normalized = email.trim().toLowerCase();
  const parts = normalized.split("@");
  return parts.length === 2 && parts[0].length > 0 && parts[1] === "rvce.edu.in";
}

export function generateOtpCode(): string {
  return String(crypto.randomInt(100000, 1000000));
}

export function hashOtpCode(email: string, otp: string): string {
  return crypto
    .createHash("sha256")
    .update(`${email.trim().toLowerCase()}:${otp.trim()}`)
    .digest("hex");
}

export function verifyOtpHash(
  email: string,
  otp: string,
  storedHash: string
): boolean {
  if (!storedHash || !/^[a-f0-9]{64}$/i.test(storedHash)) {
    return false;
  }
  const expectedHex = hashOtpCode(email, otp);
  const expectedBuf = Buffer.from(expectedHex, "hex");
  const actualBuf = Buffer.from(storedHash, "hex");
  if (expectedBuf.length !== actualBuf.length) {
    return false;
  }
  return crypto.timingSafeEqual(expectedBuf, actualBuf);
}

export function getOtpCooldownRemainingSec(
  otpSentAt: Date | null | undefined,
  nowMs = Date.now()
): number {
  if (!otpSentAt) return 0;
  const remainingMs = otpSentAt.getTime() + OTP_RESEND_COOLDOWN_MS - nowMs;
  return remainingMs > 0 ? Math.ceil(remainingMs / 1000) : 0;
}
