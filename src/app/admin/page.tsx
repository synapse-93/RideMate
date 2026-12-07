"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { Check, Flag, ShieldCheck, X } from "lucide-react";
import { shortPlace } from "@/lib/format";

interface VerificationUser {
  id: string;
  fullName: string;
  email: string;
  collegeIdNumber: string | null;
  idCardUrl: string | null;
  idVerificationStatus: "NONE" | "PENDING" | "APPROVED" | "REJECTED";
}

interface ReportRecord {
  id: string;
  reason: string;
  details: string | null;
  status: "OPEN" | "REVIEWED" | "DISMISSED";
  createdAt: string;
  reporter: { id: string; fullName: string; email: string };
  reportedUser: {
    id: string;
    fullName: string;
    email: string;
    avgRating: number;
  };
  ride: {
    id: string;
    originLabel: string;
    destLabel: string;
    status: string;
  } | null;
}

export default function AdminPage() {
  const [pending, setPending] = useState<VerificationUser[]>([]);
  const [reviewed, setReviewed] = useState<VerificationUser[]>([]);
  const [reports, setReports] = useState<ReportRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const refreshQueues = useCallback(async () => {
    try {
      const [verRes, repRes] = await Promise.all([
        fetch("/api/admin/verifications", { cache: "no-store" }),
        fetch("/api/admin/reports", { cache: "no-store" }),
      ]);
      if (verRes.status === 403 || repRes.status === 403) {
        setError("Admin access required.");
        return;
      }
      if (verRes.ok) {
        const verData = (await verRes.json()) as {
          pending: VerificationUser[];
          reviewed: VerificationUser[];
        };
        setPending(verData.pending);
        setReviewed(verData.reviewed);
      }
      if (repRes.ok) {
        const repData = (await repRes.json()) as { reports: ReportRecord[] };
        setReports(repData.reports);
      }
    } catch {
      setError("Failed to load admin queues.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    async function init(): Promise<void> {
      try {
        const [verRes, repRes] = await Promise.all([
          fetch("/api/admin/verifications", { cache: "no-store" }),
          fetch("/api/admin/reports", { cache: "no-store" }),
        ]);
        if (cancelled) return;
        if (verRes.status === 403 || repRes.status === 403) {
          setError("Admin access required.");
          return;
        }
        if (verRes.ok) {
          const verData = (await verRes.json()) as {
            pending: VerificationUser[];
            reviewed: VerificationUser[];
          };
          setPending(verData.pending);
          setReviewed(verData.reviewed);
        }
        if (repRes.ok) {
          const repData = (await repRes.json()) as { reports: ReportRecord[] };
          setReports(repData.reports);
        }
      } catch {
        if (!cancelled) setError("Failed to load admin queues.");
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    void init();
    return () => {
      cancelled = true;
    };
  }, []);

  async function handleVerificationDecision(
    userId: string,
    decision: "APPROVED" | "REJECTED"
  ): Promise<void> {
    const res = await fetch("/api/admin/verifications", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ userId, decision }),
    });
    if (res.ok) {
      void refreshQueues();
    }
  }

  async function handleReportDecision(
    reportId: string,
    status: "REVIEWED" | "DISMISSED"
  ): Promise<void> {
    const res = await fetch("/api/admin/reports", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ reportId, status }),
    });
    if (res.ok) {
      void refreshQueues();
    }
  }

  if (loading) {
    return (
      <div className="py-12 text-center text-sm text-[var(--text-muted)]">
        Loading Admin dashboard…
      </div>
    );
  }

  if (error) {
    return (
      <div className="py-12 text-center text-sm font-semibold text-[var(--sos-red-text)]">
        {error}
      </div>
    );
  }

  return (
    <div className="animate-fade-up space-y-6">
      <div>
        <h1 className="flex items-center gap-2 text-[24px] font-bold leading-[30px] tracking-[-0.02em] text-[var(--text-ink)]">
          <ShieldCheck className="h-5 w-5 text-[var(--primary)]" />
          Campus Admin
        </h1>
        <p className="text-[13px] text-[var(--text-muted)]">
          Approve student ID badges and review community safety reports.
        </p>
      </div>

      {/* Pending ID Queue */}
      <section className="space-y-3">
        <h2 className="flex items-center gap-2 text-[16px] font-bold tracking-[-0.01em] text-[var(--text-ink)]">
          <span className="h-2 w-2 rounded-full bg-[var(--status-green)]" />
          Pending Student IDs
          <span className="rounded-full border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 py-0.5 font-mono text-xs text-[var(--text-muted)]">
            {pending.length}
          </span>
        </h2>

        {pending.length === 0 ? (
          <div className="rounded-[16px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6 text-center text-xs text-[var(--text-muted)]">
            All caught up — no pending ID reviews.
          </div>
        ) : (
          <div className="space-y-3">
            {pending.map((student) => (
              <div
                key={student.id}
                className="space-y-3.5 rounded-[16px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4"
              >
                <div>
                  <p className="text-[15px] font-semibold text-[var(--text-ink)]">
                    {student.fullName}
                  </p>
                  <p className="break-all text-xs text-[var(--text-muted)]">
                    {student.email} · ID:{" "}
                    <span className="font-mono">
                      {student.collegeIdNumber ?? "—"}
                    </span>
                  </p>
                </div>

                {student.idCardUrl ? (
                  /* eslint-disable-next-line @next/next/no-img-element */
                  <img
                    src={student.idCardUrl}
                    alt={`ID card for ${student.fullName}`}
                    className="max-h-48 w-full rounded-[12px] border border-[var(--border-subtle)] bg-[var(--bg-subtle)] object-contain"
                  />
                ) : (
                  <p className="text-xs text-[var(--text-muted)]">
                    No ID image attached.
                  </p>
                )}

                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      void handleVerificationDecision(student.id, "APPROVED")
                    }
                    className="btn-press inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-full bg-[var(--primary)] px-3 text-xs font-semibold text-[var(--on-primary)]"
                  >
                    <Check className="h-4 w-4" />
                    Approve
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      void handleVerificationDecision(student.id, "REJECTED")
                    }
                    className="btn-press inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-full border border-[var(--sos-red)]/35 bg-[var(--sos-red-soft)] px-3 text-xs font-semibold text-[var(--sos-red-text)]"
                  >
                    <X className="h-4 w-4" />
                    Reject
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Safety Reports */}
      <section className="space-y-3">
        <h2 className="flex items-center gap-2 text-[16px] font-bold tracking-[-0.01em] text-[var(--text-ink)]">
          <Flag className="h-4 w-4 text-[var(--sos-red-text)]" />
          Safety Reports
          <span className="rounded-full border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 py-0.5 font-mono text-xs text-[var(--text-muted)]">
            {reports.length}
          </span>
        </h2>

        {reports.length === 0 ? (
          <div className="rounded-[16px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6 text-center text-xs text-[var(--text-muted)]">
            No safety reports filed.
          </div>
        ) : (
          <div className="space-y-3">
            {reports.map((rep) => (
              <div
                key={rep.id}
                className="space-y-3 rounded-[16px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4"
              >
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span
                      className={`rounded-full px-2.5 py-0.5 text-[10px] font-semibold uppercase ${
                        rep.status === "OPEN"
                          ? "bg-[var(--sos-red-soft)] text-[var(--sos-red-text)]"
                          : "border border-[var(--border-subtle)] bg-[var(--bg-subtle)] text-[var(--text-muted)]"
                      }`}
                    >
                      {rep.status}
                    </span>
                    <span className="text-xs font-semibold text-[var(--text-ink)]">
                      {rep.reason}
                    </span>
                  </div>
                  <p className="text-xs text-[var(--text-muted)]">
                    Reported:{" "}
                    <strong className="text-[var(--text-ink)]">
                      {rep.reportedUser.fullName}
                    </strong>{" "}
                    · By: {rep.reporter.fullName}
                  </p>
                  {rep.details && (
                    <p className="pt-0.5 text-xs text-[var(--text-ink)]">
                      {rep.details}
                    </p>
                  )}
                  {rep.ride && (
                    <Link
                      href={`/rides/${rep.ride.id}`}
                      className="inline-block pt-0.5 text-xs font-semibold text-[var(--text-ink)] underline"
                    >
                      Open ride: {shortPlace(rep.ride.originLabel)} →{" "}
                      {shortPlace(rep.ride.destLabel)}
                    </Link>
                  )}
                </div>

                {rep.status === "OPEN" && (
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        void handleReportDecision(rep.id, "REVIEWED")
                      }
                      className="btn-press min-h-[44px] rounded-full bg-[var(--primary)] px-3 text-xs font-semibold text-[var(--on-primary)]"
                    >
                      Mark Reviewed
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        void handleReportDecision(rep.id, "DISMISSED")
                      }
                      className="btn-press min-h-[44px] rounded-full border border-[var(--border-subtle)] px-3 text-xs font-semibold text-[var(--text-ink)]"
                    >
                      Dismiss
                    </button>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Recently Reviewed Students */}
      {reviewed.length > 0 && (
        <section className="space-y-2.5">
          <h2 className="text-[12px] font-semibold text-[var(--text-muted)]">
            Recently Reviewed Students
          </h2>
          <div className="divide-y divide-[var(--border-subtle)] rounded-[16px] border border-[var(--border-subtle)] bg-[var(--bg-surface)]">
            {reviewed.map((u) => (
              <div
                key={u.id}
                className="flex items-center justify-between gap-2 px-4 py-3 text-xs"
              >
                <div className="min-w-0">
                  <p className="truncate font-semibold text-[var(--text-ink)]">
                    {u.fullName}
                  </p>
                  <p className="truncate text-[11px] text-[var(--text-muted)]">
                    {u.email}
                  </p>
                </div>
                <span
                  className={`inline-flex shrink-0 items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[10px] font-semibold ${
                    u.idVerificationStatus === "APPROVED"
                      ? "border border-[var(--border-subtle)] bg-[var(--bg-subtle)] text-[var(--text-ink)]"
                      : "bg-[var(--sos-red-soft)] text-[var(--sos-red-text)]"
                  }`}
                >
                  {u.idVerificationStatus === "APPROVED" && (
                    <span className="h-1.5 w-1.5 rounded-full bg-[var(--status-green)]" />
                  )}
                  {u.idVerificationStatus}
                </span>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
