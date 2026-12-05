"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { CheckCircle2, Plus, Radio, ShieldAlert, X } from "lucide-react";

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

interface QuickUserSuggestion {
  id: string;
  username: string | null;
  fullName: string;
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
const CIRCLE_RADIUS = 20;
const CIRCLE_CIRCUMFERENCE = 2 * Math.PI * CIRCLE_RADIUS;

function getBrowserCoordinates(
  fallbackLat: number,
  fallbackLng: number
): Promise<{ lat: number; lng: number; accuracyMeters?: number }> {
  return new Promise((resolve) => {
    if (typeof navigator === "undefined" || !navigator.geolocation) {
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

  // Saved + ad-hoc @username emergency recipients
  const [savedHandles, setSavedHandles] = useState<string[]>([]);
  const [extraHandles, setExtraHandles] = useState<string[]>([]);
  const [handleDraft, setHandleDraft] = useState("");
  const [suggestions, setSuggestions] = useState<QuickUserSuggestion[]>([]);
  const [warningNote, setWarningNote] = useState<string | null>(null);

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

  useEffect(() => {
    let cancelled = false;
    async function loadContacts(): Promise<void> {
      try {
        const res = await fetch("/api/contacts", { cache: "no-store" });
        if (!cancelled && res.ok) {
          const data = (await res.json()) as {
            contacts?: Array<{
              contactUser: { username: string | null };
            }>;
          };
          const handles = (data.contacts ?? [])
            .map((c) => c.contactUser.username)
            .filter((u): u is string => Boolean(u));
          setSavedHandles(handles);
        }
      } catch {
        // Ignore transient fetch failure
      }
    }
    void loadContacts();
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    const q = handleDraft.trim().replace(/^@+/, "").toLowerCase();
    if (q.length < 1) {
      return;
    }
    let cancelled = false;
    const timer = setTimeout(async () => {
      try {
        const res = await fetch(
          `/api/users/search?q=${encodeURIComponent(q)}`,
          { cache: "no-store" }
        );
        if (!cancelled && res.ok) {
          const data = (await res.json()) as { users?: QuickUserSuggestion[] };
          setSuggestions(data.users ?? []);
        }
      } catch {
        // Ignore
      }
    }, 220);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [handleDraft]);

  const visibleSuggestions =
    handleDraft.trim().replace(/^@+/, "").length >= 1 ? suggestions : [];

  function addExtraHandle(raw: string): void {
    const cleaned = raw.trim().replace(/^@+/, "").toLowerCase();
    if (!/^[a-z0-9_]{3,20}$/.test(cleaned)) {
      setError("Enter a valid @username (3–20 lowercase chars).");
      return;
    }
    setError(null);
    if (!extraHandles.includes(cleaned) && !savedHandles.includes(cleaned)) {
      setExtraHandles((prev) => [...prev, cleaned].slice(0, 5));
    }
    setHandleDraft("");
    setSuggestions([]);
  }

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
    setWarningNote(null);
    if (
      typeof navigator !== "undefined" &&
      typeof navigator.vibrate === "function"
    ) {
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
          targetUsernames: extraHandles.length > 0 ? extraHandles : undefined,
          note: rideId
            ? "Hold-to-SOS alert triggered during active ride."
            : "Hold-to-SOS alert triggered from Trips.",
        }),
      });
      const data = (await res.json()) as {
        sosEvent?: LiveSosState;
        unmatchedUsernames?: string[];
        error?: string;
      };
      if (!res.ok || !data.sosEvent) {
        setError(data.error ?? "Could not send SOS alert.");
        return;
      }
      if (data.unmatchedUsernames && data.unmatchedUsernames.length > 0) {
        setWarningNote(
          `Not found: ${data.unmatchedUsernames.map((u) => `@${u}`).join(", ")}`
        );
      }
      setLocalSos(data.sosEvent);
      onTriggered?.(data.sosEvent);
    } catch {
      setError("Network error while sending SOS alert.");
    } finally {
      setSending(false);
    }
  }, [extraHandles, fallbackLat, fallbackLng, onTriggered, rideId]);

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
    <div className="space-y-2.5">
      <div
        className={`rounded-2xl border border-rose-500/35 bg-[var(--bg-surface)] ${
          compact ? "p-3.5" : "p-4"
        } space-y-3`}
      >
        <div className="space-y-1">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs font-bold text-rose-600 dark:text-rose-400 flex items-center gap-1.5">
              <ShieldAlert className="h-4 w-4 shrink-0" />
              Emergency SOS Call
            </p>
            <span className="rounded-full bg-amber-500/15 px-2 py-0.5 text-[10px] font-bold uppercase text-amber-700 dark:text-amber-300">
              Demo Simulation
            </span>
          </div>
          <p className="text-[11px] text-[var(--text-muted)]">
            Hold 2s to ring your Safety Circle &amp; co-riders in-app, or ping
            any student by @username below.
          </p>
        </div>

        {/* Saved + On-the-spot @username SOS targets */}
        {(savedHandles.length > 0 || extraHandles.length > 0) && (
          <div className="flex flex-wrap items-center gap-1.5">
            {savedHandles.map((handle) => (
              <span
                key={`saved-${handle}`}
                className="rounded-full bg-rose-500/10 border border-rose-500/20 px-2.5 py-0.5 font-mono text-[10px] font-bold text-rose-700 dark:text-rose-300"
              >
                @{handle}
              </span>
            ))}
            {extraHandles.map((handle) => (
              <button
                key={`extra-${handle}`}
                type="button"
                onClick={() =>
                  setExtraHandles((prev) => prev.filter((h) => h !== handle))
                }
                className="btn-press inline-flex items-center gap-1 rounded-full bg-[var(--accent-signal)]/12 border border-[var(--accent-signal)]/30 px-2.5 py-0.5 font-mono text-[10px] font-bold text-[var(--accent-signal)]"
              >
                @{handle}
                <X className="h-3 w-3" />
              </button>
            ))}
          </div>
        )}

        <div className="relative">
          <div className="flex gap-1.5">
            <div className="relative flex-1 min-w-0">
              <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 font-mono text-xs font-bold text-[var(--text-muted)]">
                @
              </span>
              <input
                type="text"
                autoCapitalize="none"
                autoCorrect="off"
                value={handleDraft}
                onChange={(e) =>
                  setHandleDraft(
                    e.target.value.replace(/[^a-zA-Z0-9_@]/g, "").toLowerCase()
                  )
                }
                onKeyDown={(e) => {
                  if (e.key === "Enter" && handleDraft.trim().length >= 3) {
                    e.preventDefault();
                    addExtraHandle(handleDraft);
                  }
                }}
                placeholder="Ping extra @username (optional)"
                className="w-full min-h-[40px] rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-subtle)]/55 pl-7 pr-3 py-1.5 font-mono text-base outline-none focus:border-rose-500 focus:bg-[var(--bg-surface)]"
              />
            </div>
            {handleDraft.trim().replace(/^@+/, "").length >= 3 && (
              <button
                type="button"
                onClick={() => addExtraHandle(handleDraft)}
                aria-label="Add @username to SOS alert"
                className="btn-press flex h-[40px] w-[40px] shrink-0 items-center justify-center rounded-xl bg-[var(--text-ink)] text-[var(--bg-surface)]"
              >
                <Plus className="h-4 w-4" />
              </button>
            )}
          </div>

          {visibleSuggestions.length > 0 && (
            <div className="animate-fade-up absolute left-0 right-0 z-30 mt-1 max-h-40 overflow-y-auto rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] divide-y divide-[var(--border-subtle)] shadow-lg">
              {visibleSuggestions.map((u) => (
                <button
                  key={u.id}
                  type="button"
                  onClick={() => u.username && addExtraHandle(u.username)}
                  className="btn-press flex w-full min-h-[40px] items-center justify-between px-3 py-1.5 text-left text-xs"
                >
                  <span className="font-bold truncate">{u.fullName}</span>
                  {u.username && (
                    <span className="font-mono text-[11px] text-[var(--accent-signal)]">
                      @{u.username}
                    </span>
                  )}
                </button>
              ))}
            </div>
          )}
        </div>

        <button
          type="button"
          onPointerDown={startHold}
          onPointerUp={stopHold}
          onPointerLeave={stopHold}
          onPointerCancel={stopHold}
          onContextMenu={(e) => e.preventDefault()}
          disabled={sending}
          className={`btn-press select-none touch-none w-full min-h-[56px] relative inline-flex items-center justify-center gap-3 rounded-2xl px-4 py-2 text-xs font-extrabold text-white shadow-sm transition-colors ${
            holding ? "bg-rose-700 scale-[0.98]" : "bg-rose-600"
          } disabled:opacity-60`}
        >
          <span className="relative flex h-11 w-11 items-center justify-center shrink-0">
            <svg className="h-11 w-11 -rotate-90" viewBox="0 0 48 48">
              <circle
                cx="24"
                cy="24"
                r={CIRCLE_RADIUS}
                fill="none"
                stroke="rgba(255,255,255,0.28)"
                strokeWidth="3.5"
              />
              <circle
                cx="24"
                cy="24"
                r={CIRCLE_RADIUS}
                fill="none"
                stroke="#ffffff"
                strokeWidth="3.5"
                strokeLinecap="round"
                strokeDasharray={CIRCLE_CIRCUMFERENCE}
                strokeDashoffset={strokeDashoffset}
              />
            </svg>
            <span className="absolute font-mono text-[10px] font-extrabold">
              {sending ? "…" : holding ? `${Math.round(progress * 2)}s` : "SOS"}
            </span>
          </span>
          <span className="text-left">
            <span className="block text-sm">
              {sending
                ? "Ringing Contacts…"
                : holding
                ? "Keep Holding…"
                : "Hold 2s for Emergency SOS"}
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
      {warningNote && (
        <p className="text-xs font-medium text-amber-700 dark:text-amber-300">
          {warningNote}
        </p>
      )}

      {activeSos && (
        <div className="card-enter rounded-2xl border border-rose-500/40 bg-rose-500/[0.06] p-3.5 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 text-xs font-extrabold text-rose-700 dark:text-rose-300">
              <Radio className="h-4 w-4 animate-pulse shrink-0" />
              Live SOS Receipts ({activeSos.status})
            </div>
            <button
              type="button"
              onClick={() => void handleResolve()}
              className="btn-press min-h-[34px] rounded-xl bg-rose-600 px-3 text-[11px] font-bold text-white"
            >
              Mark Safe
            </button>
          </div>

          {activeSos.deliveries.length === 0 ? (
            <p className="text-xs text-[var(--text-muted)]">
              SOS logged! Add @username contacts in Profile or above to ring
              friends directly.
            </p>
          ) : (
            <div className="divide-y divide-[var(--border-subtle)] rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)]">
              {activeSos.deliveries.map((del) => {
                const acked = del.status === "ACKNOWLEDGED";
                return (
                  <div
                    key={del.id}
                    className="flex items-center justify-between gap-2 px-3 py-2.5 text-xs"
                  >
                    <div className="min-w-0 truncate">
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
                      <span className="inline-flex items-center gap-1 font-mono text-[10px] font-bold text-[var(--verified-green)] shrink-0">
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        Ack{" "}
                        {del.acknowledgedAt
                          ? new Date(del.acknowledgedAt).toLocaleTimeString(
                              "en-IN",
                              { hour: "2-digit", minute: "2-digit" }
                            )
                          : "now"}
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1.5 font-mono text-[10px] font-bold text-rose-600 dark:text-rose-400 shrink-0">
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
