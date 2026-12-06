"use client";

import { useState, type FormEvent } from "react";
import { AlertTriangle, CheckCircle2, Flag } from "lucide-react";
import type { RideDetail, SosItem } from "@/components/ride/types";
import {
  HoldSosButton,
  type LiveSosState,
} from "@/components/sos/HoldSosButton";
import type { CurrentUser } from "@/lib/useCurrentUser";

interface RideSafetyTabProps {
  ride: RideDetail;
  me: CurrentUser | null;
  activeSosEvents: SosItem[];
  onReload: () => Promise<void>;
  onNotice: (text: string) => void;
}

const REPORT_REASONS = [
  "Reckless or unsafe driving",
  "Harassment or inappropriate behavior",
  "Wrong vehicle or unverified identity",
  "No-show or fare dispute",
] as const;

export function RideSafetyTab({
  ride,
  me,
  activeSosEvents,
  onReload,
  onNotice,
}: RideSafetyTabProps) {
  const [reportReason, setReportReason] = useState<string>(REPORT_REASONS[0]);
  const [reportDetails, setReportDetails] = useState("");
  const [submittingReport, setSubmittingReport] = useState(false);

  const initialSos: LiveSosState | null =
    activeSosEvents.length > 0
      ? {
          id: activeSosEvents[0].id,
          status: activeSosEvents[0].status,
          lat: activeSosEvents[0].lat,
          lng: activeSosEvents[0].lng,
          createdAt: activeSosEvents[0].createdAt,
          deliveries: activeSosEvents[0].deliveries ?? [],
        }
      : null;

  async function handleResolveSos(sosId: string): Promise<void> {
    await fetch(`/api/sos/${sosId}`, { method: "PATCH" });
    onNotice("SOS alert marked as resolved.");
    await onReload();
  }

  async function handleSubmitReport(e: FormEvent): Promise<void> {
    e.preventDefault();
    if (!me) return;
    setSubmittingReport(true);
    try {
      const targetId =
        me.id === ride.driverId
          ? ride.requests[0]?.passengerId ?? ride.driverId
          : ride.driverId;
      const res = await fetch("/api/reports", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          reportedUserId: targetId,
          rideId: ride.id,
          reason: reportReason,
          details: reportDetails.trim() || undefined,
        }),
      });
      if (res.ok) {
        setReportDetails("");
        onNotice("Safety report submitted to Campus Admin.");
      }
    } finally {
      setSubmittingReport(false);
    }
  }

  return (
    <div className="space-y-4">
      {activeSosEvents.length > 0 && (
        <div className="space-y-2 rounded-2xl border border-rose-500/35 bg-rose-500/10 p-3.5">
          <div className="flex items-start justify-between gap-2">
            <div className="flex items-start gap-2">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600 dark:text-rose-400" />
              <div className="space-y-0.5">
                <p className="text-xs font-extrabold text-rose-700 dark:text-rose-300">
                  Active SOS ({activeSosEvents[0].user.fullName}) · Demo Simulation
                </p>
                <p className="font-mono text-[11px] text-rose-700/80 dark:text-rose-200/80">
                  {activeSosEvents[0].lat.toFixed(4)},{" "}
                  {activeSosEvents[0].lng.toFixed(4)}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => void handleResolveSos(activeSosEvents[0].id)}
              className="btn-press inline-flex min-h-[36px] shrink-0 items-center gap-1 rounded-full bg-emerald-600 px-3 text-[11px] font-bold text-white"
            >
              <CheckCircle2 className="h-3.5 w-3.5" />
              I&apos;m Safe
            </button>
          </div>
        </div>
      )}

      {me ? (
        <HoldSosButton
          rideId={ride.id}
          fallbackLat={ride.originLat}
          fallbackLng={ride.originLng}
          initialSos={initialSos}
          onTriggered={() => void onReload()}
          compact
        />
      ) : (
        <p className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-4 text-center text-xs text-[var(--text-muted)]">
          Sign in to trigger emergency SOS alerts or contact campus safety.
        </p>
      )}

      {me && (
        <form
          onSubmit={handleSubmitReport}
          className="space-y-2.5 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3.5"
        >
          <p className="flex items-center gap-1.5 text-xs font-extrabold text-[var(--text-ink)]">
            <Flag className="h-3.5 w-3.5 text-[var(--accent-signal)]" />
            Report an issue to Campus Admin
          </p>
          <select
            value={reportReason}
            onChange={(e) => setReportReason(e.target.value)}
            className="min-h-[44px] w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 text-base font-medium text-[var(--text-ink)]"
          >
            {REPORT_REASONS.map((r) => (
              <option key={r} value={r}>
                {r}
              </option>
            ))}
          </select>
          <textarea
            rows={2}
            maxLength={300}
            value={reportDetails}
            onChange={(e) => setReportDetails(e.target.value)}
            placeholder="Optional context for reviewers…"
            className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3 text-base text-[var(--text-ink)] placeholder:text-[var(--text-muted)]/75"
          />
          <button
            type="submit"
            disabled={submittingReport}
            className="btn-press min-h-[44px] w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-xs font-extrabold text-[var(--text-ink)] disabled:opacity-50"
          >
            {submittingReport ? "Submitting…" : "Send Report"}
          </button>
        </form>
      )}
    </div>
  );
}
