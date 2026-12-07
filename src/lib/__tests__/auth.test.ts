import { describe, expect, it } from "vitest";
import {
  generateOtpCode,
  getOtpCooldownRemainingSec,
  hashOtpCode,
  isRvceEmail,
  verifyOtpHash,
} from "../auth";

describe("auth.ts — OTP hashing, cooldown, and RVCE verification", () => {
  it("recognizes @rvce.edu.in emails strictly (case-insensitive)", () => {
    expect(isRvceEmail("student@rvce.edu.in")).toBe(true);
    expect(isRvceEmail("  STUDENT.CS22@RVCE.EDU.IN  ")).toBe(true);
    expect(isRvceEmail("someone@gmail.com")).toBe(false);
    expect(isRvceEmail("fake@notrvce.edu.in")).toBe(false);
    expect(isRvceEmail("@rvce.edu.in")).toBe(false);
  });

  it("generates cryptographically random 6-digit OTP strings", () => {
    for (let i = 0; i < 20; i++) {
      const code = generateOtpCode();
      expect(code).toMatch(/^\d{6}$/);
      expect(Number(code)).toBeGreaterThanOrEqual(100000);
      expect(Number(code)).toBeLessThanOrEqual(999999);
    }
  });

  it("hashes OTP codes with SHA-256 bound to email and verifies with timingSafeEqual", () => {
    const email = "student@rvce.edu.in";
    const otp = "482913";
    const hash = hashOtpCode(email, otp);

    expect(hash).toMatch(/^[a-f0-9]{64}$/);
    expect(hash).not.toContain(otp);
    expect(verifyOtpHash(email, otp, hash)).toBe(true);
    expect(verifyOtpHash("STUDENT@RVCE.EDU.IN", otp, hash)).toBe(true);
    expect(verifyOtpHash(email, "482914", hash)).toBe(false);
    expect(verifyOtpHash("other@rvce.edu.in", otp, hash)).toBe(false);
    expect(verifyOtpHash(email, otp, "plaintext-not-hex")).toBe(false);
  });

  it("computes 60-second resend cooldown accurately", () => {
    const now = 1_700_000_060_000;
    expect(getOtpCooldownRemainingSec(null, now)).toBe(0);
    expect(getOtpCooldownRemainingSec(new Date(now - 15_000), now)).toBe(45);
    expect(getOtpCooldownRemainingSec(new Date(now - 60_000), now)).toBe(0);
    expect(getOtpCooldownRemainingSec(new Date(now - 90_000), now)).toBe(0);
  });
});
