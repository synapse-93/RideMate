"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  Car,
  ExternalLink,
  MapPin,
  PhoneCall,
  ShieldAlert,
  Volume2,
  VolumeX,
  X,
} from "lucide-react";
import { RideMap } from "@/components/map/RideMap";
import { getInitials, shortPlace } from "@/lib/format";
import { showDeviceNotification } from "@/lib/notificationsClient";
import {
  startSosRingtone,
  stopSosRingtone,
  unlockAudio,
} from "@/lib/sosAudio";

export interface IncomingSosAlert {
  deliveryId: string;
  sosEventId: string;
  status: "SENT" | "ACKNOWLEDGED";
  createdAt: string;
  lat: number;
  lng: number;
  accuracyMeters: number | null;
  note: string | null;
  isTest?: boolean;
  sender: {
    id: string;
    fullName: string;
    username: string | null;
  };
  ride: {
    id: string;
    originLabel: string;
    destLabel: string;
    driverName: string;
    vehicleType: string;
    vehicleModel: string | null;
    vehiclePlate: string | null;
  } | null;
}

interface IncomingSosCallOverlayProps {
  authenticated: boolean;
}

function formatDurationMMSS(seconds: number): string {
  const safe = Math.max(0, Math.floor(seconds));
  const mins = String(Math.floor(safe / 60)).padStart(2, "0");
  const secs = String(safe % 60).padStart(2, "0");
  return `${mins}:${secs}`;
}

export function IncomingSosCallOverlay({
  authenticated,
}: IncomingSosCallOverlayProps) {
  const [incomingAlert, setIncomingAlert] = useState<IncomingSosAlert | null>(
    null
  );
  const [acknowledgedAlert, setAcknowledgedAlert] =
    useState<IncomingSosAlert | null>(null);
  const [mutedIds, setMutedIds] = useState<Record<string, boolean>>({});
  const [audioBlocked, setAudioBlocked] = useState(false);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [acking, setAcking] = useState(false);
  const mutedIdsRef = useRef<Record<string, boolean>>({});
  const notifiedSosIdsRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    mutedIdsRef.current = mutedIds;
  }, [mutedIds]);

  useEffect(() => {
    function handleTestCall(event: Event): void {
      const custom = event as CustomEvent<IncomingSosAlert>;
      if (custom.detail) {
        setAcknowledgedAlert(null);
        setIncomingAlert(custom.detail);
        void showDeviceNotification({
          title: `Incoming SOS Call: ${custom.detail.sender.fullName}`,
          body: "Tap Answer & Locate to view live GPS location.",
          url: "/trips",
          tag: `sos-${custom.detail.sosEventId}`,
          urgent: true,
        });
      }
    }
    window.addEventListener("ridemate:test-sos-call", handleTestCall);
    return () => {
      window.removeEventListener("ridemate:test-sos-call", handleTestCall);
    };
  }, []);

  const pollIncoming = useCallback(async () => {
    if (!authenticated) return;
    try {
      const res = await fetch("/api/sos/incoming", { cache: "no-store" });
      if (!res.ok) return;
      const data = (await res.json()) as { alerts?: IncomingSosAlert[] };
      const firstActive = (data.alerts ?? []).find(
        (a) => !mutedIdsRef.current[a.sosEventId]
      );
      if (firstActive) {
        setIncomingAlert(firstActive);
        if (!notifiedSosIdsRef.current.has(firstActive.sosEventId)) {
          notifiedSosIdsRef.current.add(firstActive.sosEventId);
          void showDeviceNotification({
            title: `URGENT SOS: ${firstActive.sender.fullName}`,
            body: `${
              firstActive.sender.username
                ? `@${firstActive.sender.username} `
                : ""
            }needs help at (${firstActive.lat.toFixed(4)}, ${firstActive.lng.toFixed(4)})`,
            url: firstActive.ride ? `/rides/${firstActive.ride.id}` : "/trips",
            tag: `sos-${firstActive.sosEventId}`,
            urgent: true,
          });
        }
      } else {
        setIncomingAlert((prev) => (prev?.isTest ? prev : null));
      }
    } catch {
      // Ignore transient poll errors
    }
  }, [authenticated]);

  useEffect(() => {
    if (!authenticated) {
      stopSosRingtone();
      return;
    }

    let cancelled = false;
    async function syncIncoming(): Promise<void> {
      if (!cancelled) {
        await pollIncoming();
      }
    }
    void syncIncoming();

    function handleWakeSync(): void {
      if (document.visibilityState === "visible") {
        void syncIncoming();
      }
    }

    function handlePushEvent(): void {
      void syncIncoming();
    }

    window.addEventListener("focus", handleWakeSync);
    document.addEventListener("visibilitychange", handleWakeSync);
    window.addEventListener("ridemate:push-received", handlePushEvent);

    // Relaxed 15s fallback while app is visible (push events trigger immediate sync)
    const timer = setInterval(() => {
      if (document.visibilityState === "visible") {
        void pollIncoming();
      }
    }, 15_000);

    return () => {
      cancelled = true;
      clearInterval(timer);
      window.removeEventListener("focus", handleWakeSync);
      document.removeEventListener("visibilitychange", handleWakeSync);
      window.removeEventListener("ridemate:push-received", handlePushEvent);
      stopSosRingtone();
    };
  }, [authenticated, pollIncoming]);

  const activeIncoming = authenticated ? incomingAlert : null;
  const activeAcknowledged = authenticated ? acknowledgedAlert : null;

  useEffect(() => {
    if (!activeIncoming || activeAcknowledged) {
      stopSosRingtone();
      return;
    }

    let cancelled = false;
    async function beginRinging(): Promise<void> {
      const playing = await startSosRingtone();
      if (!cancelled) {
        setAudioBlocked(!playing);
      }
    }
    void beginRinging();

    return () => {
      cancelled = true;
      stopSosRingtone();
    };
  }, [activeIncoming, activeAcknowledged]);

  useEffect(() => {
    const active = activeIncoming ?? activeAcknowledged;
    if (!active) {
      return;
    }

    const createdMs = new Date(active.createdAt).getTime();
    const tick = () => {
      const diff = Math.floor((Date.now() - createdMs) / 1000);
      setElapsedSec(Math.max(0, diff));
    };

    const initTimer = setTimeout(tick, 0);
    const interval = setInterval(tick, 1000);
    return () => {
      clearTimeout(initTimer);
      clearInterval(interval);
    };
  }, [activeIncoming, activeAcknowledged]);

  async function handleUnmuteTap(): Promise<void> {
    const ok = await unlockAudio();
    if (ok) {
      await startSosRingtone();
      setAudioBlocked(false);
    }
  }

  function handleMuteDismiss(): void {
    if (!incomingAlert) return;
    stopSosRingtone();
    setMutedIds((prev) => ({ ...prev, [incomingAlert.sosEventId]: true }));
    setIncomingAlert(null);
  }

  async function handleAcknowledgeAndLocate(): Promise<void> {
    if (!incomingAlert || acking) return;
    setAcking(true);
    try {
      stopSosRingtone();
      if (incomingAlert.isTest) {
        setAcknowledgedAlert(incomingAlert);
        setMutedIds((prev) => ({ ...prev, [incomingAlert.sosEventId]: true }));
        setIncomingAlert(null);
        return;
      }

      const res = await fetch(`/api/sos/${incomingAlert.sosEventId}/ack`, {
        method: "POST",
      });
      if (res.ok) {
        setAcknowledgedAlert(incomingAlert);
        setMutedIds((prev) => ({ ...prev, [incomingAlert.sosEventId]: true }));
        setIncomingAlert(null);
      }
    } finally {
      setAcking(false);
    }
  }

  if (activeAcknowledged) {
    const googleMapsUrl = `https://maps.google.com/?q=${activeAcknowledged.lat},${activeAcknowledged.lng}`;
    return (
      <div className="fixed inset-0 z-[100] flex justify-center bg-black/80">
        <div className="sheet-scroll flex w-full max-w-[430px] flex-col justify-between bg-[#0F1115] text-[#F5F3EE] pt-safe pb-safe p-4 gap-4 min-[480px]:border-x min-[480px]:border-white/10">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 min-w-0">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-emerald-500/20 text-emerald-400">
                <ShieldAlert className="h-5 w-5" />
              </span>
              <div className="min-w-0">
                <p className="text-[10px] font-bold uppercase tracking-wider text-emerald-400">
                  {activeAcknowledged.isTest
                    ? "Test SOS Answered · Live Pin"
                    : "SOS Acknowledged · Live Location"}
                </p>
                <p className="text-sm font-extrabold truncate">
                  {activeAcknowledged.sender.fullName}{" "}
                  {activeAcknowledged.sender.username && (
                    <span className="font-mono text-xs text-zinc-400">
                      @{activeAcknowledged.sender.username}
                    </span>
                  )}
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={() => setAcknowledgedAlert(null)}
              aria-label="Close emergency location sheet"
              className="btn-press flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-white/15 bg-white/10 text-white"
            >
              <X className="h-5 w-5" />
            </button>
          </div>

          <RideMap
            origin={{
              lat: activeAcknowledged.lat,
              lng: activeAcknowledged.lng,
              label: `${activeAcknowledged.sender.fullName}'s SOS Pin`,
            }}
            livePosition={{
              lat: activeAcknowledged.lat,
              lng: activeAcknowledged.lng,
              label: "Emergency SOS Location",
            }}
            heightClassName="h-[40dvh] min-h-[240px]"
            frameClassName="rounded-2xl border border-white/15"
          />

          <div className="rounded-2xl border border-white/10 bg-[#171A21] p-4 space-y-2.5 text-xs">
            <div className="flex items-center justify-between">
              <span className="text-zinc-400">GPS Coordinates</span>
              <span className="font-mono font-bold text-white">
                {activeAcknowledged.lat.toFixed(5)},{" "}
                {activeAcknowledged.lng.toFixed(5)}
              </span>
            </div>
            {activeAcknowledged.accuracyMeters !== null && (
              <div className="flex items-center justify-between">
                <span className="text-zinc-400">Accuracy</span>
                <span className="font-mono">
                  ±{Math.round(activeAcknowledged.accuracyMeters)} m
                </span>
              </div>
            )}
            {activeAcknowledged.note && (
              <p className="rounded-xl bg-white/5 px-3 py-2 text-zinc-200">
                {activeAcknowledged.note}
              </p>
            )}
            {activeAcknowledged.ride && (
              <div className="border-t border-white/10 pt-2.5 space-y-1">
                <p className="font-bold flex items-center gap-1.5 text-amber-300">
                  <Car className="h-3.5 w-3.5" />
                  In Active Ride · {activeAcknowledged.ride.driverName}
                </p>
                <p className="text-zinc-300">
                  {shortPlace(activeAcknowledged.ride.originLabel)} →{" "}
                  {shortPlace(activeAcknowledged.ride.destLabel)}
                </p>
                {activeAcknowledged.ride.vehicleModel && (
                  <p className="font-mono text-zinc-400">
                    {activeAcknowledged.ride.vehicleModel}{" "}
                    {activeAcknowledged.ride.vehiclePlate
                      ? `(${activeAcknowledged.ride.vehiclePlate})`
                      : ""}
                  </p>
                )}
              </div>
            )}
          </div>

          <div className="grid grid-cols-1 gap-2.5">
            <a
              href={googleMapsUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="btn-press inline-flex min-h-[48px] items-center justify-center gap-2 rounded-2xl bg-emerald-600 px-4 text-sm font-bold text-white"
            >
              <ExternalLink className="h-4 w-4" />
              Open in Google Maps
            </a>
            {activeAcknowledged.ride ? (
              <Link
                href={`/rides/${activeAcknowledged.ride.id}`}
                onClick={() => setAcknowledgedAlert(null)}
                className="btn-press inline-flex min-h-[48px] items-center justify-center gap-2 rounded-2xl border border-white/20 bg-white/10 px-4 text-sm font-bold text-white"
              >
                <MapPin className="h-4 w-4" />
                Open Ride Pass
              </Link>
            ) : (
              <button
                type="button"
                onClick={() => setAcknowledgedAlert(null)}
                className="btn-press min-h-[48px] rounded-2xl border border-white/20 bg-white/10 px-4 text-sm font-bold text-white"
              >
                Done
              </button>
            )}
          </div>
        </div>
      </div>
    );
  }

  if (!activeIncoming) {
    return null;
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Incoming Emergency SOS Call"
      className="fixed inset-0 z-[100] flex justify-center bg-black/85"
    >
      <div className="flex w-full max-w-[430px] flex-col justify-between bg-gradient-to-b from-[#1B0B10] via-[#2A0B14] to-[#0E1015] text-white pt-safe pb-safe px-6 py-8 overflow-hidden min-[480px]:border-x min-[480px]:border-white/10">
        <div className="flex flex-col items-center gap-2 pt-2">
          <div className="inline-flex items-center gap-2 rounded-full border border-rose-400/35 bg-rose-500/20 px-4 py-1.5 text-xs font-extrabold uppercase tracking-[0.16em] text-rose-200">
            <span className="h-2.5 w-2.5 rounded-full bg-rose-500 animate-ping" />
            {activeIncoming.isTest ? "TEST SOS CALL" : "EMERGENCY SOS CALL"}
          </div>
          <span className="font-mono text-sm font-bold tracking-wider text-rose-200/80">
            {formatDurationMMSS(elapsedSec)}
          </span>
        </div>

        <div className="flex flex-col items-center text-center space-y-5 my-auto">
          <div className="relative flex h-40 w-40 items-center justify-center">
            <span className="sos-radar-ring absolute inset-0 rounded-full border border-rose-400/35" />
            <span
              className="sos-radar-ring absolute inset-0 rounded-full border border-rose-400/35"
              style={{ animationDelay: "0.7s" }}
            />
            <span
              className="sos-radar-ring absolute inset-0 rounded-full border border-rose-400/35"
              style={{ animationDelay: "1.4s" }}
            />
            <div className="relative flex h-24 w-24 items-center justify-center rounded-full border-2 border-rose-300/60 bg-gradient-to-br from-rose-600 to-[#FF5A26] text-2xl font-extrabold shadow-2xl">
              {getInitials(activeIncoming.sender.fullName, "SO")}
            </div>
          </div>

          <div className="space-y-1 max-w-xs">
            <h2 className="text-2xl font-extrabold tracking-tight">
              {activeIncoming.sender.fullName}
            </h2>
            {activeIncoming.sender.username && (
              <p className="font-mono text-sm font-semibold text-rose-200">
                @{activeIncoming.sender.username}
              </p>
            )}
            <p className="font-mono text-xs text-zinc-300 pt-1">
              GPS: {activeIncoming.lat.toFixed(4)},{" "}
              {activeIncoming.lng.toFixed(4)}
            </p>
            {activeIncoming.ride && (
              <div className="mt-2 rounded-2xl border border-white/15 bg-black/30 px-4 py-2.5 text-xs text-zinc-200 space-y-0.5">
                <p className="font-bold">
                  {shortPlace(activeIncoming.ride.originLabel)} →{" "}
                  {shortPlace(activeIncoming.ride.destLabel)}
                </p>
                {activeIncoming.ride.vehicleModel && (
                  <p className="font-mono text-[11px] text-zinc-400">
                    {activeIncoming.ride.vehicleModel}
                    {activeIncoming.ride.vehiclePlate
                      ? ` · ${activeIncoming.ride.vehiclePlate}`
                      : ""}
                  </p>
                )}
              </div>
            )}
          </div>

          {audioBlocked && (
            <button
              type="button"
              onClick={() => void handleUnmuteTap()}
              className="btn-press inline-flex min-h-[40px] items-center gap-2 rounded-full border border-amber-300/40 bg-amber-500/20 px-4 text-xs font-bold text-amber-200"
            >
              <Volume2 className="h-4 w-4" />
              Tap to Unmute Ringtone
            </button>
          )}
        </div>

        <div className="mx-auto flex w-full max-w-xs items-center justify-between pb-4">
          <div className="flex flex-col items-center gap-2">
            <button
              type="button"
              onClick={handleMuteDismiss}
              aria-label="Decline or mute SOS alert"
              className="btn-press flex h-16 w-16 items-center justify-center rounded-full border border-white/20 bg-zinc-800/90 text-white shadow-lg"
            >
              <VolumeX className="h-7 w-7" />
            </button>
            <span className="text-xs font-semibold text-zinc-300">Decline</span>
          </div>

          <div className="flex flex-col items-center gap-2">
            <button
              type="button"
              disabled={acking}
              onClick={() => void handleAcknowledgeAndLocate()}
              aria-label="Answer SOS and view location"
              className="btn-press relative flex h-16 w-16 items-center justify-center rounded-full bg-emerald-500 text-white shadow-xl disabled:opacity-60"
            >
              <span className="absolute inset-0 rounded-full bg-emerald-400 animate-ping opacity-40" />
              <PhoneCall className="relative h-7 w-7" />
            </button>
            <span className="text-xs font-bold text-emerald-300">
              {acking ? "Connecting…" : "Answer & Locate"}
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}
