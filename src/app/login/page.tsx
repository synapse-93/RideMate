"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useState, type FormEvent } from "react";
import {
  AlertCircle,
  CheckCircle2,
  ChevronRight,
  KeyRound,
  LogIn,
} from "lucide-react";
import { invalidateCurrentUserCache } from "@/lib/useCurrentUser";

const DEMO_ACCOUNTS = [
  {
    handle: "@aarav",
    note: "Driver · Car · trusts @ananya",
    name: "Aarav Sharma",
    email: "aarav.driver@rvce.edu.in",
  },
  {
    handle: "@ananya",
    note: "Female Rider · receives @aarav's SOS",
    name: "Ananya Rao",
    email: "ananya.student@college.edu.in",
  },
  {
    handle: "@priya",
    note: "Driver · Women-Only rides",
    name: "Priya Nair",
    email: "priya.driver@rvce.edu.in",
  },
  {
    handle: "@admin",
    note: "Campus Admin · ID approvals",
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
  const nextUrl = searchParams.get("next") || "/find";

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const [pendingOtpEmail, setPendingOtpEmail] = useState<string | null>(null);
  const [demoOtpBanner, setDemoOtpBanner] = useState<string | null>(null);
  const [otpInput, setOtpInput] = useState("");

  async function performLogin(
    loginEmail: string,
    loginPass: string
  ): Promise<void> {
    setError(null);
    setLoading(true);
    try {
      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: loginEmail, password: loginPass }),
      });
      const data = (await res.json()) as {
        error?: string;
        requiresVerification?: boolean;
        demoOtp?: string;
        email?: string;
      };

      if (!res.ok) {
        if (data.requiresVerification && data.email) {
          setPendingOtpEmail(data.email);
          setDemoOtpBanner(data.demoOtp ?? null);
          setError(data.error ?? "Please verify your campus code.");
        } else {
          setError(data.error ?? "Sign in failed");
        }
        return;
      }

      invalidateCurrentUserCache();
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

  async function handleVerifyOtp(e: FormEvent): Promise<void> {
    e.preventDefault();
    if (!pendingOtpEmail) return;
    setError(null);
    setLoading(true);
    try {
      const res = await fetch("/api/auth/verify-otp", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: pendingOtpEmail, otp: otpInput }),
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) {
        setError(data.error ?? "Invalid verification code");
        return;
      }
      invalidateCurrentUserCache();
      router.push(nextUrl);
      router.refresh();
    } catch {
      setError("Failed to verify code.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="animate-fade-up space-y-5">
      {/* 1-Tap Tester Accounts */}
      <div className="space-y-3 rounded-[16px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4">
        <div>
          <p className="flex items-center gap-1.5 text-[14px] font-bold text-[var(--text-ink)]">
            <KeyRound className="h-4 w-4 text-[var(--primary)]" />
            One-Tap Tester Sign-In
          </p>
          <p className="mt-0.5 text-[12px] text-[var(--text-muted)]">
            Tap any student role to jump right in (test SOS between @aarav &amp;
            @ananya).
          </p>
        </div>

        <div className="divide-y divide-[var(--border-subtle)] overflow-hidden rounded-[12px] border border-[var(--border-subtle)]">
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
              className="btn-press flex min-h-[52px] w-full items-center justify-between gap-2 bg-[var(--bg-surface)] px-3.5 py-2.5 text-left hover:bg-[var(--bg-subtle)] disabled:opacity-60"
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

      {/* Standard College Email Sign-In */}
      <div className="space-y-4 rounded-[16px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4">
        <div className="space-y-0.5">
          <h1 className="text-[20px] font-bold tracking-[-0.015em] text-[var(--text-ink)]">
            Sign in with college email
          </h1>
          <p className="text-[13px] text-[var(--text-muted)]">
            Or{" "}
            <Link
              href="/register"
              className="font-semibold text-[var(--text-ink)] underline"
            >
              create a new student account
            </Link>
            .
          </p>
        </div>

        {error && (
          <div className="flex items-start gap-2 rounded-[12px] border border-[var(--sos-red)]/35 bg-[var(--sos-red-soft)] px-3.5 py-2.5 text-xs font-medium text-[var(--sos-red-text)]">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {pendingOtpEmail ? (
          <form onSubmit={handleVerifyOtp} className="space-y-3.5">
            {demoOtpBanner && (
              <div className="rounded-[12px] border border-[var(--border-subtle)] bg-[var(--bg-subtle)] p-3 text-xs text-[var(--text-ink)]">
                <p className="flex items-center gap-1.5 font-semibold">
                  <CheckCircle2 className="h-4 w-4 text-[var(--status-green)]" />
                  6-digit code:{" "}
                  <strong className="font-mono text-sm tracking-widest">
                    {demoOtpBanner}
                  </strong>
                </p>
              </div>
            )}
            <input
              type="text"
              inputMode="numeric"
              autoComplete="one-time-code"
              maxLength={6}
              required
              value={otpInput}
              onChange={(e) => setOtpInput(e.target.value)}
              placeholder="123456"
              className="min-h-[48px] w-full rounded-[12px] border border-[var(--border-subtle)] bg-[var(--bg-subtle)] px-3.5 py-2.5 text-center font-mono text-lg tracking-widest outline-none focus:border-[var(--primary)]"
            />
            <button
              type="submit"
              disabled={loading}
              className="btn-press min-h-[48px] w-full rounded-full bg-[var(--primary)] px-4 text-sm font-semibold text-[var(--on-primary)] disabled:opacity-50"
            >
              {loading ? "Verifying…" : "Verify & Sign In"}
            </button>
          </form>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-3">
            <input
              type="email"
              inputMode="email"
              autoCapitalize="none"
              autoCorrect="off"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@rvce.edu.in"
              className="min-h-[46px] w-full rounded-[12px] border border-[var(--border-subtle)] bg-[var(--bg-subtle)] px-3.5 py-2 text-base outline-none focus:border-[var(--primary)] focus:bg-[var(--bg-surface)]"
            />
            <input
              type="password"
              enterKeyHint="done"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Password"
              className="min-h-[46px] w-full rounded-[12px] border border-[var(--border-subtle)] bg-[var(--bg-subtle)] px-3.5 py-2 text-base outline-none focus:border-[var(--primary)] focus:bg-[var(--bg-surface)]"
            />
            <button
              type="submit"
              disabled={loading}
              className="btn-press flex min-h-[48px] w-full items-center justify-center gap-2 rounded-full bg-[var(--primary)] px-4 text-sm font-semibold text-[var(--on-primary)] hover:opacity-90 disabled:opacity-50"
            >
              <LogIn className="h-4 w-4" />
              {loading ? "Signing in…" : "Sign In"}
            </button>
          </form>
        )}
      </div>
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
