"use client";

import { useState, type FormEvent } from "react";
import { AlertTriangle, CheckCircle2, Flag, Share2 } from "lucide-react";
import type { RideDetail, SosItem } from "@/components/ride/types";
import {
  HoldSosButton,
  type LiveSosState,
} from "@/components/sos/HoldSosButton";
import { shortPlace } from "@/lib/format";
import { hapticImpact } from "@/lib/hapticsClient";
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
  const [sharedFeedback, setSharedFeedback] = useState(false);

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

  async function handleShareTrip(): Promise<void> {
    void hapticImpact("light");
    const url =
      typeof window !== "undefined"
        ? window.location.href
        : `/rides/${ride.id}`;
    const text = `RideMate Live Trip: ${shortPlace(ride.originLabel)} → ${shortPlace(ride.destLabel)} with ${ride.driver.fullName}`;
    try {
      if (typeof navigator !== "undefined" && navigator.share) {
        await navigator.share({ title: "RideMate Live Trip", text, url });
      } else if (typeof navigator !== "undefined" && navigator.clipboard) {
        await navigator.clipboard.writeText(`${text} ${url}`);
      }
      setSharedFeedback(true);
      setTimeout(() => setSharedFeedback(false), 2600);
    } catch {
      // User dismissed share sheet
    }
  }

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
    <div className="space-y-3">
      {/* Share Live Trip with Trusted Contact Row */}
      <button
        type="button"
        onClick={() => void handleShareTrip()}
        className="btn-press flex min-h-[48px] w-full items-center justify-between gap-2 rounded-[16px] border border-[var(--border-subtle)] bg-[var(--bg-subtle)] px-3.5 py-2.5 text-left hover:opacity-90"
      >
        <div className="flex items-center gap-2.5 min-w-0">
          <Share2
            className="h-[18px] w-[18px] shrink-0 text-[var(--primary)]"
            aria-hidden="true"
          />
          <span className="truncate text-[13px] font-medium text-[var(--text-ink)]">
            {sharedFeedback
              ? "Trip link copied for trusted contact"
              : "Share live trip with trusted contact"}
          </span>
        </div>
        <span
          className="h-2 w-2 shrink-0 rounded-full bg-[var(--status-green)]"
          aria-hidden="true"
        />
      </button>

      {activeSosEvents.length > 0 && (
        <div className="space-y-2 rounded-[16px] border border-[var(--sos-red)]/35 bg-[var(--sos-red-soft)] p-3.5">
          <div className="flex items-start justify-between gap-2">
            <div className="flex items-start gap-2">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-[var(--sos-red-text)]" />
              <div className="space-y-0.5">
                <p className="text-xs font-bold text-[var(--sos-red-text)]">
                  Active SOS ({activeSosEvents[0].user.fullName}) · Demo
                  Simulation
                </p>
                <p className="font-mono text-[11px] tabular-nums text-[var(--sos-red-text)] opacity-85">
                  {activeSosEvents[0].lat.toFixed(4)},{" "}
                  {activeSosEvents[0].lng.toFixed(4)}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => void handleResolveSos(activeSosEvents[0].id)}
              className="btn-press inline-flex min-h-[36px] shrink-0 items-center gap-1 rounded-full bg-[var(--primary)] px-3 text-[11px] font-semibold text-[var(--on-primary)]"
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
        <p className="rounded-[16px] border border-[var(--border-subtle)] bg-[var(--bg-subtle)] p-4 text-center text-xs text-[var(--text-muted)]">
          Sign in to trigger emergency SOS alerts or contact campus safety.
        </p>
      )}

      {me && (
        <form
          onSubmit={handleSubmitReport}
          className="space-y-2.5 rounded-[16px] border border-[var(--border-subtle)] bg-[var(--bg-subtle)] p-3.5"
        >
          <p className="flex items-center gap-1.5 text-[12px] font-semibold text-[var(--text-ink)]">
            <Flag className="h-3.5 w-3.5 text-[var(--primary)]" />
            Report an issue to Campus Admin
          </p>
          <select
            value={reportReason}
            onChange={(e) => setReportReason(e.target.value)}
            className="min-h-[44px] w-full rounded-[12px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 text-base font-medium text-[var(--text-ink)]"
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
            className="w-full rounded-[12px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3 text-base text-[var(--text-ink)] placeholder:text-[var(--text-muted)]"
          />
          <button
            type="submit"
            disabled={submittingReport}
            className="btn-press min-h-[44px] w-full rounded-full border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-xs font-semibold text-[var(--text-ink)] hover:bg-[var(--bg-canvas)] disabled:opacity-50"
          >
            {submittingReport ? "Submitting…" : "Send Report"}
          </button>
        </form>
      )}
    </div>
  );
}
