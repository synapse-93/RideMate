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

  async function performLogin(loginEmail: string, loginPass: string): Promise<void> {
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
    <div className="space-y-5 animate-fade-up">
      {/* 1-Tap Tester Accounts (First-class clarity for testing multi-user flows & SOS) */}
      <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 space-y-3">
        <div className="flex items-center justify-between">
          <div>
            <p className="text-xs font-extrabold flex items-center gap-1.5">
              <KeyRound className="h-3.5 w-3.5 text-[var(--accent-signal)]" />
              One-Tap Tester Sign-In
            </p>
            <p className="text-[11px] text-[var(--text-muted)]">
              Tap any role to jump straight in (test SOS between @aarav &amp;
              @ananya).
            </p>
          </div>
        </div>

        <div className="divide-y divide-[var(--border-subtle)] rounded-xl border border-[var(--border-subtle)] overflow-hidden">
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
              className="btn-press flex w-full min-h-[52px] items-center justify-between gap-2 bg-[var(--bg-surface)] px-3.5 py-2.5 text-left active:bg-[var(--bg-subtle)] disabled:opacity-60"
            >
              <div className="min-w-0">
                <p className="text-xs font-bold text-[var(--text-ink)] flex items-center gap-1.5">
                  <span>{acc.name}</span>
                  <span className="font-mono text-[11px] text-[var(--accent-signal)]">
                    {acc.handle}
                  </span>
                </p>
                <p className="text-[11px] text-[var(--text-muted)] truncate">
                  {acc.note}
                </p>
              </div>
              <ChevronRight className="h-4 w-4 shrink-0 text-[var(--text-muted)]" />
            </button>
          ))}
        </div>
      </div>

      {/* Standard College Email Sign-In */}
      <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 space-y-4">
        <div className="space-y-0.5">
          <h1 className="text-base font-extrabold tracking-[-0.02em]">
            Sign in with college email
          </h1>
          <p className="text-xs text-[var(--text-muted)]">
            Or{" "}
            <Link
              href="/register"
              className="font-bold text-[var(--accent-signal)] underline"
            >
              create a new student account
            </Link>
            .
          </p>
        </div>

        {error && (
          <div className="flex items-start gap-2 rounded-xl border border-rose-500/30 bg-rose-500/10 px-3.5 py-2.5 text-xs text-rose-700 dark:text-rose-300">
            <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
        )}

        {pendingOtpEmail ? (
          <form onSubmit={handleVerifyOtp} className="space-y-3.5">
            {demoOtpBanner && (
              <div className="rounded-xl border border-[var(--verified-green)]/30 bg-[var(--verified-green)]/10 p-3 text-xs text-[var(--verified-green)]">
                <p className="font-bold flex items-center gap-1.5">
                  <CheckCircle2 className="h-4 w-4" />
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
              className="w-full min-h-[48px] rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-subtle)] px-3.5 py-2.5 text-center font-mono text-lg tracking-widest outline-none focus:border-[var(--accent-signal)]"
            />
            <button
              type="submit"
              disabled={loading}
              className="btn-press w-full min-h-[48px] rounded-xl bg-[var(--accent-signal)] px-4 text-sm font-bold text-white disabled:opacity-50"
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
              className="w-full min-h-[44px] rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-subtle)]/60 px-3.5 py-2 text-base outline-none focus:border-[var(--accent-signal)] focus:bg-[var(--bg-surface)]"
            />
            <input
              type="password"
              enterKeyHint="done"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Password"
              className="w-full min-h-[44px] rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-subtle)]/60 px-3.5 py-2 text-base outline-none focus:border-[var(--accent-signal)] focus:bg-[var(--bg-surface)]"
            />
            <button
              type="submit"
              disabled={loading}
              className="btn-press flex w-full min-h-[46px] items-center justify-center gap-2 rounded-xl bg-[var(--text-ink)] px-4 text-sm font-bold text-[var(--bg-surface)] disabled:opacity-50"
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
