"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState, type FormEvent } from "react";
import {
  AlertCircle,
  BadgeCheck,
  Mail,
  RefreshCw,
  UserPlus,
} from "lucide-react";
import {
  invalidateCurrentUserCache,
  setCurrentUserCache,
  type CurrentUser,
} from "@/lib/useCurrentUser";

export default function RegisterPage() {
  const router = useRouter();
  const [step, setStep] = useState<"FORM" | "OTP">("FORM");
  const [fullName, setFullName] = useState("");
  const [username, setUsername] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [gender, setGender] = useState<"MALE" | "FEMALE" | "OTHER">("FEMALE");
  const [collegeIdNumber, setCollegeIdNumber] = useState("");
  const [phone, setPhone] = useState("");

  const [otpInput, setOtpInput] = useState("");
  const [infoMessage, setInfoMessage] = useState<string | null>(null);
  const [cooldownSec, setCooldownSec] = useState(0);
  const [resending, setResending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const isRvceEmailInput = email.trim().toLowerCase().endsWith("@rvce.edu.in");

  useEffect(() => {
    if (cooldownSec <= 0) return;
    const timer = window.setInterval(() => {
      setCooldownSec((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [cooldownSec]);

  async function handleRegister(e: FormEvent): Promise<void> {
    e.preventDefault();
    setError(null);
    setInfoMessage(null);
    setLoading(true);
    try {
      const res = await fetch("/api/auth/register", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          fullName,
          username,
          email,
          password,
          gender,
          collegeIdNumber: collegeIdNumber || undefined,
          phone: phone || undefined,
        }),
      });
      const data = (await res.json()) as {
        error?: string;
        message?: string;
        requiresVerification?: boolean;
        cooldownSeconds?: number;
      };
      if (!res.ok) {
        if (data.requiresVerification) {
          setStep("OTP");
          setInfoMessage(
            data.error ??
              `This email is awaiting verification. Enter the 6-digit code sent to ${email} or request a new one.`
          );
          return;
        }
        setError(data.error ?? "Registration failed");
        return;
      }
      setInfoMessage(
        data.message ??
          `We sent a 6-digit verification code to ${email}. Enter it below within 10 minutes.`
      );
      setCooldownSec(data.cooldownSeconds ?? 60);
      setStep("OTP");
    } catch {
      setError("Network error during registration.");
    } finally {
      setLoading(false);
    }
  }

  async function handleResendOtp(): Promise<void> {
    if (cooldownSec > 0 || resending) return;
    setError(null);
    setResending(true);
    try {
      const res = await fetch("/api/auth/resend-otp", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email }),
      });
      const data = (await res.json()) as {
        error?: string;
        message?: string;
        cooldownSeconds?: number;
        retryAfterSec?: number;
      };
      if (!res.ok) {
        if (typeof data.retryAfterSec === "number") {
          setCooldownSec(data.retryAfterSec);
        }
        setError(data.error ?? "Could not resend verification code.");
        return;
      }
      setInfoMessage(
        data.message ?? `A fresh 6-digit verification code was sent to ${email}.`
      );
      setCooldownSec(data.cooldownSeconds ?? 60);
    } catch {
      setError("Network error while resending code.");
    } finally {
      setResending(false);
    }
  }

  async function handleVerifyOtp(e: FormEvent): Promise<void> {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const res = await fetch("/api/auth/verify-otp", {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, otp: otpInput }),
      });
      const data = (await res.json()) as { user?: CurrentUser; error?: string };
      if (!res.ok) {
        setError(data.error ?? "Invalid verification code");
        return;
      }
      if (data.user) {
        setCurrentUserCache(data.user);
      } else {
        invalidateCurrentUserCache();
      }
      router.push("/profile");
      router.refresh();
    } catch {
      setError("Network error while verifying code.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="animate-fade-up">
      <div className="space-y-5 rounded-[16px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5">
        <div className="space-y-1.5">
          <div className="inline-flex items-center gap-1.5 rounded-full border border-[var(--border-subtle)] bg-[var(--bg-subtle)] px-2.5 py-0.5 text-[11px] font-semibold text-[var(--text-ink)]">
            <span className="h-1.5 w-1.5 rounded-full bg-[var(--status-green)]" />
            Email OTP verified rides
          </div>
          <h1 className="pt-1 text-[24px] font-bold leading-[30px] tracking-[-0.02em] text-[var(--text-ink)]">
            {step === "FORM"
              ? "Create your RideMate account"
              : "Verify your email"}
          </h1>
          <p className="text-[13px] text-[var(--text-muted)]">
            {step === "FORM"
              ? "Any valid email works. Sign up with @rvce.edu.in to automatically unlock the RVCE Verified badge."
              : `Enter the 6-digit code emailed to ${email}`}
          </p>
        </div>

        {error && (
          <div className="flex items-start gap-2 rounded-[12px] border border-[var(--sos-red)]/35 bg-[var(--sos-red-soft)] px-3.5 py-2.5 text-xs font-medium text-[var(--sos-red-text)]">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {step === "FORM" ? (
          <form onSubmit={handleRegister} className="space-y-4">
            <div className="space-y-1">
              <label className="text-[12px] font-semibold text-[var(--text-muted)]">
                Full Name
              </label>
              <input
                type="text"
                required
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder="e.g., Kavya Menon"
                className="min-h-[44px] w-full rounded-[12px] border border-[var(--border-subtle)] bg-[var(--bg-subtle)] px-3.5 py-2 text-base outline-none focus:border-[var(--primary)] focus:bg-[var(--bg-surface)]"
              />
            </div>

            <div className="space-y-1">
              <label className="text-[12px] font-semibold text-[var(--text-muted)]">
                Username
              </label>
              <div className="relative">
                <span className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 font-mono text-sm font-semibold text-[var(--text-muted)]">
                  @
                </span>
                <input
                  type="text"
                  autoCapitalize="none"
                  autoCorrect="off"
                  required
                  minLength={3}
                  maxLength={20}
                  pattern="[a-z0-9_]{3,20}"
                  value={username}
                  onChange={(e) =>
                    setUsername(
                      e.target.value.replace(/[^a-zA-Z0-9_]/g, "").toLowerCase()
                    )
                  }
                  placeholder="kavya_m"
                  className="min-h-[44px] w-full rounded-[12px] border border-[var(--border-subtle)] bg-[var(--bg-subtle)] pl-8 pr-3.5 py-2 font-mono text-base outline-none focus:border-[var(--primary)] focus:bg-[var(--bg-surface)]"
                />
              </div>
              <p className="text-[11px] text-[var(--text-muted)]">
                3–20 lowercase letters, numbers, or underscores · used for SOS.
              </p>
            </div>

            <div className="space-y-1">
              <div className="flex items-center justify-between gap-2">
                <label className="text-[12px] font-semibold text-[var(--text-muted)]">
                  Email Address
                </label>
                {isRvceEmailInput && (
                  <span className="inline-flex items-center gap-1 rounded-full bg-[var(--bg-subtle)] px-2 py-0.5 text-[10px] font-semibold text-[var(--text-ink)]">
                    <BadgeCheck className="h-3 w-3 text-[var(--status-green)]" />
                    RVCE Verified eligible
                  </span>
                )}
              </div>
              <input
                type="email"
                inputMode="email"
                autoCapitalize="none"
                autoCorrect="off"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@rvce.edu.in or name@gmail.com"
                className="min-h-[44px] w-full rounded-[12px] border border-[var(--border-subtle)] bg-[var(--bg-subtle)] px-3.5 py-2 text-base outline-none focus:border-[var(--primary)] focus:bg-[var(--bg-surface)]"
              />
              <p className="text-[11px] text-[var(--text-muted)]">
                We&apos;ll email a 6-digit OTP to verify your account. Use{" "}
                <span className="font-mono">@rvce.edu.in</span> for an automatic
                RVCE Verified badge.
              </p>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <label className="text-[12px] font-semibold text-[var(--text-muted)]">
                  Gender
                </label>
                <select
                  value={gender}
                  onChange={(e) =>
                    setGender(e.target.value as "MALE" | "FEMALE" | "OTHER")
                  }
                  className="min-h-[44px] w-full rounded-[12px] border border-[var(--border-subtle)] bg-[var(--bg-subtle)] px-3 py-2 text-base outline-none focus:border-[var(--primary)] focus:bg-[var(--bg-surface)]"
                >
                  <option value="FEMALE">Female</option>
                  <option value="MALE">Male</option>
                  <option value="OTHER">Other</option>
                </select>
              </div>

              <div className="space-y-1">
                <label className="text-[12px] font-semibold text-[var(--text-muted)]">
                  USN / College ID (Optional)
                </label>
                <input
                  type="text"
                  autoCapitalize="characters"
                  value={collegeIdNumber}
                  onChange={(e) => setCollegeIdNumber(e.target.value)}
                  placeholder="1RV23CS045"
                  className="min-h-[44px] w-full rounded-[12px] border border-[var(--border-subtle)] bg-[var(--bg-subtle)] px-3 py-2 font-mono text-base outline-none focus:border-[var(--primary)] focus:bg-[var(--bg-surface)]"
                />
              </div>
            </div>

            <div className="space-y-1">
              <label className="text-[12px] font-semibold text-[var(--text-muted)]">
                Phone (Optional)
              </label>
              <input
                type="tel"
                inputMode="tel"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="+91 98450 12345"
                className="min-h-[44px] w-full rounded-[12px] border border-[var(--border-subtle)] bg-[var(--bg-subtle)] px-3.5 py-2 font-mono text-base outline-none focus:border-[var(--primary)] focus:bg-[var(--bg-surface)]"
              />
            </div>

            <div className="space-y-1">
              <label className="text-[12px] font-semibold text-[var(--text-muted)]">
                Password (8+ characters)
              </label>
              <input
                type="password"
                enterKeyHint="done"
                required
                minLength={8}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••"
                className="min-h-[44px] w-full rounded-[12px] border border-[var(--border-subtle)] bg-[var(--bg-subtle)] px-3.5 py-2 text-base outline-none focus:border-[var(--primary)] focus:bg-[var(--bg-surface)]"
              />
            </div>

            <button
              type="submit"
              disabled={loading}
              className="btn-press flex min-h-[48px] w-full items-center justify-center gap-2 rounded-full bg-[var(--primary)] px-4 text-sm font-semibold text-[var(--on-primary)] hover:opacity-90 disabled:opacity-50"
            >
              <UserPlus className="h-4 w-4" />
              {loading ? "Sending verification code…" : "Send Verification Code"}
            </button>
          </form>
        ) : (
          <form onSubmit={handleVerifyOtp} className="space-y-4">
            {infoMessage && (
              <div className="flex items-start gap-2.5 rounded-[12px] border border-[var(--border-subtle)] bg-[var(--bg-subtle)] p-3.5 text-xs text-[var(--text-ink)]">
                <Mail className="mt-0.5 h-4 w-4 shrink-0 text-[var(--text-muted)]" />
                <span>{infoMessage}</span>
              </div>
            )}

            <div className="space-y-1">
              <label className="text-[12px] font-semibold text-[var(--text-muted)]">
                6-Digit Verification Code
              </label>
              <input
                type="text"
                inputMode="numeric"
                autoComplete="one-time-code"
                required
                maxLength={6}
                value={otpInput}
                onChange={(e) =>
                  setOtpInput(e.target.value.replace(/\D/g, "").slice(0, 6))
                }
                placeholder="000000"
                className="min-h-[48px] w-full rounded-[12px] border border-[var(--border-subtle)] bg-[var(--bg-subtle)] px-3.5 py-3 text-center font-mono text-xl tracking-[0.35em] outline-none focus:border-[var(--primary)]"
              />
            </div>

            <button
              type="submit"
              disabled={loading || otpInput.length !== 6}
              className="btn-press min-h-[48px] w-full rounded-full bg-[var(--primary)] px-4 text-sm font-semibold text-[var(--on-primary)] hover:opacity-90 disabled:opacity-50"
            >
              {loading ? "Verifying…" : "Verify & Continue"}
            </button>

            <div className="flex items-center justify-between pt-1 text-xs">
              <span className="text-[var(--text-muted)]">
                Didn&apos;t receive the email?
              </span>
              <button
                type="button"
                disabled={cooldownSec > 0 || resending}
                onClick={() => void handleResendOtp()}
                className="btn-press inline-flex items-center gap-1.5 font-semibold text-[var(--text-ink)] underline disabled:no-underline disabled:opacity-50"
              >
                <RefreshCw
                  className={`h-3.5 w-3.5 ${resending ? "animate-spin" : ""}`}
                />
                {cooldownSec > 0
                  ? `Resend in ${cooldownSec}s`
                  : resending
                  ? "Sending…"
                  : "Resend code"}
              </button>
            </div>
          </form>
        )}

        <p className="text-center text-xs text-[var(--text-muted)]">
          Already registered?{" "}
          <Link
            href="/login"
            className="font-semibold text-[var(--text-ink)] underline"
          >
            Sign in
          </Link>
        </p>
      </div>
    </div>
  );
}
