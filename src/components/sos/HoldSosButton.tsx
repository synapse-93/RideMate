"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { CheckCircle2, Radio, ShieldAlert } from "lucide-react";

interface SosDeliveryItem {
  id: string;
  status: "SENT" | "ACKNOWLEDGED";
  acknowledgedAt: string | null;
  recipient: {
    id: string;
    username: string | null;
    fullName: string;
  };
}

export interface LiveSosState {
  id: string;
  status: "ACTIVE" | "ACKNOWLEDGED" | "RESOLVED";
  lat: number;
  lng: number;
  createdAt: string;
  deliveries: SosDeliveryItem[];
}

interface HoldSosButtonProps {
  rideId?: string;
  fallbackLat: number;
  fallbackLng: number;
  initialSos?: LiveSosState | null;
  onTriggered?: (sos: LiveSosState) => void;
  compact?: boolean;
}

const HOLD_DURATION_MS = 2000;
const CIRCLE_RADIUS = 22;
const CIRCLE_CIRCUMFERENCE = 2 * Math.PI * CIRCLE_RADIUS;

function getBrowserCoordinates(
  fallbackLat: number,
  fallbackLng: number
): Promise<{ lat: number; lng: number; accuracyMeters?: number }> {
  return new Promise((resolve) => {
    if (
      typeof navigator === "undefined" ||
      !navigator.geolocation
    ) {
      resolve({ lat: fallbackLat, lng: fallbackLng });
      return;
    }

    let settled = false;
    const timeoutId = setTimeout(() => {
      if (!settled) {
        settled = true;
        resolve({ lat: fallbackLat, lng: fallbackLng });
      }
    }, 3000);

    navigator.geolocation.getCurrentPosition(
      (pos) => {
        if (settled) return;
        settled = true;
        clearTimeout(timeoutId);
        resolve({
          lat: pos.coords.latitude,
          lng: pos.coords.longitude,
          accuracyMeters: pos.coords.accuracy,
        });
      },
      () => {
        if (settled) return;
        settled = true;
        clearTimeout(timeoutId);
        resolve({ lat: fallbackLat, lng: fallbackLng });
      },
      { enableHighAccuracy: true, timeout: 2800, maximumAge: 10_000 }
    );
  });
}

export function HoldSosButton({
  rideId,
  fallbackLat,
  fallbackLng,
  initialSos = null,
  onTriggered,
  compact = false,
}: HoldSosButtonProps) {
  const [progress, setProgress] = useState(0);
  const [holding, setHolding] = useState(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [localSos, setLocalSos] = useState<LiveSosState | null>(null);
  const [resolvedIds, setResolvedIds] = useState<Record<string, boolean>>({});

  const rafRef = useRef<number | null>(null);
  const startTimeRef = useRef<number>(0);
  const firedRef = useRef<boolean>(false);

  const candidateSos =
    localSos ??
    (initialSos && initialSos.status !== "RESOLVED" ? initialSos : null);
  const activeSos =
    candidateSos &&
    candidateSos.status !== "RESOLVED" &&
    !resolvedIds[candidateSos.id]
      ? candidateSos
      : null;

  const pollSosReceipts = useCallback(async (sosId: string) => {
    try {
      const res = await fetch(`/api/sos/${sosId}`, { cache: "no-store" });
      if (!res.ok) return;
      const data = (await res.json()) as { sosEvent?: LiveSosState };
      if (data.sosEvent) {
        if (data.sosEvent.status === "RESOLVED") {
          setResolvedIds((prev) => ({ ...prev, [sosId]: true }));
          setLocalSos(null);
        } else {
          setLocalSos(data.sosEvent);
        }
      }
    } catch {
      // Ignore transient poll errors
    }
  }, []);

  useEffect(() => {
    if (!activeSos) return;
    const sosId = activeSos.id;
    const interval = setInterval(() => {
      void pollSosReceipts(sosId);
    }, 3000);
    return () => clearInterval(interval);
  }, [activeSos, pollSosReceipts]);

  const fireSos = useCallback(async () => {
    setSending(true);
    setError(null);
    if (typeof navigator !== "undefined" && typeof navigator.vibrate === "function") {
      try {
        navigator.vibrate([120, 60, 220]);
      } catch {
        // Ignore
      }
    }

    try {
      const coords = await getBrowserCoordinates(fallbackLat, fallbackLng);
      const res = await fetch("/api/sos", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          rideId,
          lat: coords.lat,
          lng: coords.lng,
          accuracyMeters: coords.accuracyMeters,
          note: rideId
            ? "Hold-to-SOS alert triggered during active ride."
            : "Hold-to-SOS alert triggered from Trips.",
        }),
      });
      const data = (await res.json()) as {
        sosEvent?: LiveSosState;
        error?: string;
      };
      if (!res.ok || !data.sosEvent) {
        setError(data.error ?? "Could not send SOS alert.");
        return;
      }
      setLocalSos(data.sosEvent);
      onTriggered?.(data.sosEvent);
    } catch {
      setError("Network error while sending SOS alert.");
    } finally {
      setSending(false);
    }
  }, [fallbackLat, fallbackLng, onTriggered, rideId]);

  function stopHold(): void {
    setHolding(false);
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (!firedRef.current) {
      setProgress(0);
    }
  }

  function startHold(): void {
    if (sending) return;
    firedRef.current = false;
    setHolding(true);
    setError(null);
    startTimeRef.current = performance.now();

    const step = (now: number) => {
      const elapsed = now - startTimeRef.current;
      const pct = Math.min(1, elapsed / HOLD_DURATION_MS);
      setProgress(pct);
      if (pct >= 1) {
        firedRef.current = true;
        setHolding(false);
        setProgress(0);
        void fireSos();
        return;
      }
      rafRef.current = requestAnimationFrame(step);
    };

    rafRef.current = requestAnimationFrame(step);
  }

  async function handleResolve(): Promise<void> {
    if (!activeSos) return;
    const targetId = activeSos.id;
    const res = await fetch(`/api/sos/${targetId}`, { method: "PATCH" });
    if (res.ok) {
      setResolvedIds((prev) => ({ ...prev, [targetId]: true }));
      setLocalSos(null);
    }
  }

  const strokeDashoffset = CIRCLE_CIRCUMFERENCE * (1 - progress);

  return (
    <div className="space-y-3">
      <div
        className={`rounded-2xl border border-rose-500/35 bg-[var(--bg-surface)] ${
          compact ? "p-3.5" : "p-4"
        } flex flex-wrap items-center justify-between gap-3`}
      >
        <div className="space-y-0.5 min-w-0 flex-1">
          <p className="text-xs font-bold text-rose-600 dark:text-rose-400 flex items-center gap-1.5">
            <ShieldAlert className="h-4 w-4 shrink-0" />
            Emergency SOS Call
            <span className="rounded-full bg-amber-500/15 px-2 py-0.5 text-[10px] font-bold uppercase text-amber-700 dark:text-amber-300">
              Demo Simulation
            </span>
          </p>
          <p className="text-xs text-[var(--text-muted)]">
            Press &amp; hold for 2 seconds to ring your @username trusted
            contacts &amp; co-riders.
          </p>
        </div>

        <button
          type="button"
          onPointerDown={startHold}
          onPointerUp={stopHold}
          onPointerLeave={stopHold}
          onPointerCancel={stopHold}
          onContextMenu={(e) => e.preventDefault()}
          disabled={sending}
          className={`btn-press select-none touch-none relative inline-flex items-center gap-2.5 rounded-2xl px-4 py-2.5 text-xs font-extrabold text-white shadow-sm transition-colors ${
            holding
              ? "bg-rose-700 scale-[0.98]"
              : "bg-rose-600 hover:bg-rose-500"
          } disabled:opacity-60 shrink-0`}
        >
          <span className="relative flex h-12 w-12 items-center justify-center">
            <svg className="h-12 w-12 -rotate-90" viewBox="0 0 52 52">
              <circle
                cx="26"
                cy="26"
                r={CIRCLE_RADIUS}
                fill="none"
                stroke="rgba(255,255,255,0.28)"
                strokeWidth="4"
              />
              <circle
                cx="26"
                cy="26"
                r={CIRCLE_RADIUS}
                fill="none"
                stroke="#ffffff"
                strokeWidth="4"
                strokeLinecap="round"
                strokeDasharray={CIRCLE_CIRCUMFERENCE}
                strokeDashoffset={strokeDashoffset}
              />
            </svg>
            <span className="absolute font-mono text-[11px] font-extrabold">
              {sending ? "…" : holding ? `${Math.round(progress * 2)}s` : "SOS"}
            </span>
          </span>
          <span className="text-left">
            <span className="block">
              {sending
                ? "Calling Contacts…"
                : holding
                ? "Keep Holding…"
                : "Hold 2s for SOS"}
            </span>
            <span className="block text-[10px] font-medium text-rose-100/85">
              Prevents accidental tap
            </span>
          </span>
        </button>
      </div>

      {error && (
        <p className="text-xs font-semibold text-rose-600 dark:text-rose-400">
          {error}
        </p>
      )}

      {/* Live Alert Delivery Receipts Card */}
      {activeSos && (
        <div className="card-enter rounded-2xl border border-rose-500/40 bg-rose-500/[0.06] p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs font-extrabold text-rose-700 dark:text-rose-300">
              <Radio className="h-4 w-4 animate-pulse" />
              Live SOS Alert Receipts ({activeSos.status})
            </div>
            <button
              type="button"
              onClick={() => void handleResolve()}
              className="btn-press rounded-xl bg-rose-600 px-3 py-1 text-[11px] font-bold text-white hover:bg-rose-500"
            >
              Mark Safe / Resolve
            </button>
          </div>

          {activeSos.deliveries.length === 0 ? (
            <p className="text-xs text-[var(--text-muted)]">
              SOS logged! Add @username trusted contacts in your Profile to ring
              friends directly.
            </p>
          ) : (
            <div className="divide-y divide-[var(--border-subtle)] rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)]">
              {activeSos.deliveries.map((del) => {
                const acked = del.status === "ACKNOWLEDGED";
                return (
                  <div
                    key={del.id}
                    className="flex items-center justify-between gap-2 px-3.5 py-2.5 text-xs"
                  >
                    <div className="min-w-0">
                      <span className="font-bold text-[var(--text-ink)]">
                        {del.recipient.fullName}
                      </span>{" "}
                      {del.recipient.username && (
                        <span className="font-mono text-[11px] text-[var(--text-muted)]">
                          @{del.recipient.username}
                        </span>
                      )}
                    </div>
                    {acked ? (
                      <span className="inline-flex items-center gap-1 font-mono text-[11px] font-bold text-[var(--verified-green)] shrink-0">
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        Acknowledged at{" "}
                        {del.acknowledgedAt
                          ? new Date(del.acknowledgedAt).toLocaleTimeString(
                              "en-IN",
                              { hour: "2-digit", minute: "2-digit" }
                            )
                          : "just now"}
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1.5 font-mono text-[11px] font-bold text-rose-600 dark:text-rose-400 shrink-0">
                        <span className="h-2 w-2 rounded-full bg-rose-500 animate-ping" />
                        Ringing…
                      </span>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
