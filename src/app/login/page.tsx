"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useState, type FormEvent } from "react";
import {
  AlertCircle,
  ChevronDown,
  ChevronRight,
  KeyRound,
  LogIn,
  Mail,
  RefreshCw,
  X,
} from "lucide-react";
import { RideMateLogo } from "@/components/brand/RideMateLogo";
import {
  invalidateCurrentUserCache,
  setCurrentUserCache,
  type CurrentUser,
} from "@/lib/useCurrentUser";

const DEMO_ACCOUNTS = [
  {
    handle: "@aarav",
    note: "Driver · Car",
    name: "Aarav Sharma",
    email: "aarav.driver@rvce.edu.in",
  },
  {
    handle: "@ananya",
    note: "Female Rider",
    name: "Ananya Rao",
    email: "ananya.student@college.edu.in",
  },
  {
    handle: "@priya",
    note: "Driver · Women-Only",
    name: "Priya Nair",
    email: "priya.driver@rvce.edu.in",
  },
  {
    handle: "@admin",
    note: "Campus Admin",
    name: "Campus Admin",
    email: "admin@rvce.edu.in",
  },
  {
    handle: "@rohan",
    note: "Student · Pending ID",
    name: "Rohan Kulkarni",
    email: "rohan.student@college.edu.in",
  },
] as const;

function LoginFormContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const nextUrl = searchParams.get("next") || "/";

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const [pendingOtpEmail, setPendingOtpEmail] = useState<string | null>(null);
  const [otpNotice, setOtpNotice] = useState<string | null>(null);
  const [cooldownSec, setCooldownSec] = useState(0);
  const [resending, setResending] = useState(false);
  const [otpInput, setOtpInput] = useState("");
  const [demoSheetOpen, setDemoSheetOpen] = useState(false);

  useEffect(() => {
    if (cooldownSec <= 0) return;
    const timer = window.setInterval(() => {
      setCooldownSec((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [cooldownSec]);

  async function performLogin(
    loginEmail: string,
    loginPass: string
  ): Promise<void> {
    setError(null);
    setLoading(true);
    try {
      const res = await fetch("/api/auth/login", {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: loginEmail, password: loginPass }),
      });
      const data = (await res.json()) as {
        user?: CurrentUser;
        error?: string;
        requiresVerification?: boolean;
        cooldownSeconds?: number;
        email?: string;
      };

      if (!res.ok) {
        if (data.requiresVerification && data.email) {
          setPendingOtpEmail(data.email);
          setOtpNotice(
            data.error ??
              `Enter the 6-digit verification code emailed to ${data.email}.`
          );
          setCooldownSec(data.cooldownSeconds ?? 60);
          setError(null);
        } else {
          setError(data.error ?? "Invalid email or password.");
        }
        return;
      }

      setDemoSheetOpen(false);
      if (data.user) {
        setCurrentUserCache(data.user);
      } else {
        invalidateCurrentUserCache();
      }
      router.push(nextUrl);
      router.refresh();
    } catch {
      setError("Network error while signing in.");
    } finally {
      setLoading(false);
    }
  }

  async function handleSubmit(e: FormEvent): Promise<void> {
    e.preventDefault();
    await performLogin(email, password);
  }

  async function handleResendOtp(): Promise<void> {
    if (!pendingOtpEmail || cooldownSec > 0 || resending) return;
    setError(null);
    setResending(true);
    try {
      const res = await fetch("/api/auth/resend-otp", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: pendingOtpEmail }),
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
      setOtpNotice(
        data.message ?? `A fresh 6-digit code was sent to ${pendingOtpEmail}.`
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
    if (!pendingOtpEmail) return;
    setError(null);
    setLoading(true);
    try {
      const res = await fetch("/api/auth/verify-otp", {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: pendingOtpEmail, otp: otpInput }),
      });
      const data = (await res.json()) as { user?: CurrentUser; error?: string };
      if (!res.ok) {
        setError(data.error ?? "Invalid verification code.");
        return;
      }
      if (data.user) {
        setCurrentUserCache(data.user);
      } else {
        invalidateCurrentUserCache();
      }
      router.push(nextUrl);
      router.refresh();
    } catch {
      setError("Failed to verify code.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="animate-fade-up flex min-h-[calc(100dvh-7.5rem)] flex-col justify-between py-4">
      {/* Clean Production College Sign-In */}
      <div className="space-y-6">
        <div className="flex flex-col items-center space-y-2 pt-4 text-center">
          <RideMateLogo size={52} />
          <h1 className="text-[22px] font-bold tracking-[-0.02em] text-[var(--text-ink)]">
            Sign in to RideMate
          </h1>
          <p className="text-[13px] text-[var(--text-muted)]">
            Verified student carpooling across Bengaluru
          </p>
        </div>

        <div className="space-y-4 rounded-[20px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5">
          {error && (
            <div className="flex items-start gap-2 rounded-[12px] border border-[var(--sos-red)]/35 bg-[var(--sos-red-soft)] px-3.5 py-2.5 text-xs font-medium text-[var(--sos-red-text)]">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          {pendingOtpEmail ? (
            <form onSubmit={handleVerifyOtp} className="space-y-3.5">
              <div className="flex items-start gap-2.5 rounded-[12px] border border-[var(--border-subtle)] bg-[var(--bg-subtle)] p-3 text-xs text-[var(--text-ink)]">
                <Mail className="mt-0.5 h-4 w-4 shrink-0 text-[var(--text-muted)]" />
                <span>
                  {otpNotice ??
                    `Enter the 6-digit verification code emailed to ${pendingOtpEmail}.`}
                </span>
              </div>
              <input
                type="text"
                inputMode="numeric"
                autoComplete="one-time-code"
                maxLength={6}
                required
                value={otpInput}
                onChange={(e) =>
                  setOtpInput(e.target.value.replace(/\D/g, "").slice(0, 6))
                }
                placeholder="Enter 6-digit code"
                className="min-h-[48px] w-full rounded-[12px] border border-[var(--border-subtle)] bg-[var(--bg-subtle)] px-3.5 py-2.5 text-center font-mono text-lg tracking-widest outline-none focus:border-[var(--primary)]"
              />
              <button
                type="submit"
                disabled={loading || otpInput.length !== 6}
                className="btn-press min-h-[48px] w-full rounded-full bg-[var(--primary)] px-4 text-sm font-semibold text-[var(--on-primary)] disabled:opacity-50"
              >
                {loading ? "Verifying…" : "Verify & Sign In"}
              </button>
              <div className="flex items-center justify-between text-xs">
                <button
                  type="button"
                  onClick={() => {
                    setPendingOtpEmail(null);
                    setOtpInput("");
                    setError(null);
                  }}
                  className="text-[var(--text-muted)] underline"
                >
                  Use another email
                </button>
                <button
                  type="button"
                  disabled={cooldownSec > 0 || resending}
                  onClick={() => void handleResendOtp()}
                  className="inline-flex items-center gap-1 font-semibold text-[var(--text-ink)] underline disabled:no-underline disabled:opacity-50"
                >
                  <RefreshCw
                    className={`h-3 w-3 ${resending ? "animate-spin" : ""}`}
                  />
                  {cooldownSec > 0 ? `Resend in ${cooldownSec}s` : "Resend code"}
                </button>
              </div>
            </form>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-3.5">
              <div className="space-y-1.5">
                <label className="block text-[12px] font-semibold text-[var(--text-ink)]">
                  Email Address
                </label>
                <input
                  type="email"
                  inputMode="email"
                  autoCapitalize="none"
                  autoCorrect="off"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@rvce.edu.in or email@gmail.com"
                  className="min-h-[48px] w-full rounded-[12px] border border-[var(--border-subtle)] bg-[var(--bg-subtle)] px-3.5 py-2 text-base outline-none focus:border-[var(--primary)] focus:bg-[var(--bg-surface)]"
                />
              </div>

              <div className="space-y-1.5">
                <label className="block text-[12px] font-semibold text-[var(--text-ink)]">
                  Password
                </label>
                <input
                  type="password"
                  enterKeyHint="done"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Enter password"
                  className="min-h-[48px] w-full rounded-[12px] border border-[var(--border-subtle)] bg-[var(--bg-subtle)] px-3.5 py-2 text-base outline-none focus:border-[var(--primary)] focus:bg-[var(--bg-surface)]"
                />
              </div>

              <button
                type="submit"
                disabled={loading}
                className="btn-press flex min-h-[50px] w-full items-center justify-center gap-2 rounded-full bg-[var(--primary)] px-4 text-sm font-semibold text-[var(--on-primary)] hover:opacity-90 disabled:opacity-50"
              >
                <LogIn className="h-4 w-4" />
                {loading ? "Signing in…" : "Sign In"}
              </button>
            </form>
          )}

          <p className="pt-1 text-center text-[13px] text-[var(--text-muted)]">
            New to RideMate?{" "}
            <Link
              href="/register"
              className="font-semibold text-[var(--text-ink)] underline"
            >
              Create student account
            </Link>
          </p>
        </div>
        {/* Subtle, tucked-away Demo Accounts pill right below Sign-In card */}
        <div className="flex justify-center pt-1">
          <button
            type="button"
            onClick={() => setDemoSheetOpen(true)}
            className="btn-press inline-flex min-h-[40px] items-center gap-1.5 rounded-full border border-dashed border-[var(--border-subtle)] bg-[var(--bg-surface)] px-4 text-xs font-medium text-[var(--text-muted)] hover:text-[var(--text-ink)]"
          >
            <KeyRound className="h-3.5 w-3.5" />
            <span>Demo sign-in</span>
            <ChevronDown className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {/* Hidden One-Tap Demo Accounts Drawer (opens on tap) */}
      {demoSheetOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Demo accounts"
          className="fixed inset-0 z-50 mx-auto flex w-full min-[520px]:max-w-[440px] flex-col justify-end bg-black/45"
        >
          <button
            type="button"
            aria-label="Close demo accounts"
            onClick={() => setDemoSheetOpen(false)}
            className="flex-1 w-full cursor-default"
          />
          <div className="sheet-enter space-y-3 rounded-t-[24px] border-t border-[var(--border-subtle)] bg-[var(--bg-surface)] px-5 pt-3 pb-[calc(1.5rem+env(safe-area-inset-bottom,0px))] shadow-2xl">
            <div className="flex items-center justify-between">
              <p className="text-[14px] font-bold text-[var(--text-ink)]">
                Quick Demo Accounts
              </p>
              <button
                type="button"
                onClick={() => setDemoSheetOpen(false)}
                aria-label="Close"
                className="flex h-9 w-9 items-center justify-center rounded-full bg-[var(--bg-subtle)] text-[var(--text-ink)]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="divide-y divide-[var(--border-subtle)] overflow-hidden rounded-[14px] border border-[var(--border-subtle)]">
              {DEMO_ACCOUNTS.map((acc) => (
                <button
                  key={acc.email}
                  type="button"
                  disabled={loading}
                  onClick={() => {
                    setEmail(acc.email);
                    setPassword("Password123!");
                    setPendingOtpEmail(null);
                    void performLogin(acc.email, "Password123!");
                  }}
                  className="btn-press flex min-h-[50px] w-full items-center justify-between gap-2 bg-[var(--bg-surface)] px-3.5 py-2.5 text-left hover:bg-[var(--bg-subtle)] disabled:opacity-60"
                >
                  <div className="min-w-0">
                    <p className="flex items-center gap-1.5 text-[13px] font-semibold text-[var(--text-ink)]">
                      <span>{acc.name}</span>
                      <span className="font-mono text-[11px] text-[var(--text-muted)]">
                        {acc.handle}
                      </span>
                    </p>
                    <p className="truncate text-[11px] text-[var(--text-muted)]">
                      {acc.note}
                    </p>
                  </div>
                  <ChevronRight className="h-4 w-4 shrink-0 text-[var(--text-muted)]" />
                </button>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default function LoginPage() {
  return (
    <Suspense
      fallback={
        <div className="py-12 text-center text-sm text-[var(--text-muted)]">
          Loading sign-in…
        </div>
      }
    >
      <LoginFormContent />
    </Suspense>
  );
}
