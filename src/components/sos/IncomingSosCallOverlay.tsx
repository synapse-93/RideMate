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
        <div className="sheet-scroll flex w-full min-[520px]:max-w-[440px] flex-col justify-between gap-4 bg-[#000000] p-5 text-white pt-safe pb-safe min-[480px]:border-x min-[480px]:border-white/15">
          <div className="flex items-center justify-between gap-3">
            <div className="flex min-w-0 items-center gap-2.5">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#34C759]/20 text-[#34C759]">
                <ShieldAlert className="h-5 w-5" />
              </span>
              <div className="min-w-0">
                <p className="text-[11px] font-semibold tracking-[0.02em] text-[#34C759]">
                  {activeAcknowledged.isTest
                    ? "Test SOS Answered · Demo Simulation"
                    : "SOS Acknowledged · Live Location"}
                </p>
                <p className="truncate text-[15px] font-semibold">
                  {activeAcknowledged.sender.fullName}{" "}
                  {activeAcknowledged.sender.username && (
                    <span className="font-mono text-xs text-[#98989D]">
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
              className="btn-press flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-white/15 bg-[#1C1C1E] text-white"
            >
              <X className="h-5 w-5" />
            </button>
          </div>

          <RideMap
            gpsDot={{
              lat: activeAcknowledged.lat,
              lng: activeAcknowledged.lng,
              label: `${activeAcknowledged.sender.fullName}'s SOS Pin`,
            }}
            heightClassName="h-[40dvh] min-h-[240px]"
            frameClassName="rounded-[16px] border border-white/15"
          />

          <div className="space-y-2.5 rounded-[16px] border border-white/15 bg-[#1C1C1E] p-4 text-xs">
            <div className="flex items-center justify-between">
              <span className="text-[#98989D]">GPS Coordinates</span>
              <span className="font-mono font-semibold tabular-nums text-white">
                {activeAcknowledged.lat.toFixed(5)},{" "}
                {activeAcknowledged.lng.toFixed(5)}
              </span>
            </div>
            {activeAcknowledged.accuracyMeters !== null && (
              <div className="flex items-center justify-between">
                <span className="text-[#98989D]">Accuracy</span>
                <span className="font-mono tabular-nums">
                  ±{Math.round(activeAcknowledged.accuracyMeters)} m
                </span>
              </div>
            )}
            {activeAcknowledged.note && (
              <p className="rounded-[12px] bg-[#2C2C2E] px-3 py-2 text-white/90">
                {activeAcknowledged.note}
              </p>
            )}
            {activeAcknowledged.ride && (
              <div className="space-y-1 border-t border-white/10 pt-2.5">
                <p className="flex items-center gap-1.5 font-semibold text-white">
                  <Car className="h-3.5 w-3.5" />
                  In Active Ride · {activeAcknowledged.ride.driverName}
                </p>
                <p className="text-[#98989D]">
                  {shortPlace(activeAcknowledged.ride.originLabel)} →{" "}
                  {shortPlace(activeAcknowledged.ride.destLabel)}
                </p>
                {activeAcknowledged.ride.vehicleModel && (
                  <p className="font-mono text-[#98989D]">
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
              className="btn-press inline-flex min-h-[48px] items-center justify-center gap-2 rounded-full bg-white px-4 text-sm font-semibold text-black"
            >
              <ExternalLink className="h-4 w-4" />
              Open in Maps
            </a>
            {activeAcknowledged.ride ? (
              <Link
                href={`/rides/${activeAcknowledged.ride.id}`}
                onClick={() => setAcknowledgedAlert(null)}
                className="btn-press inline-flex min-h-[48px] items-center justify-center gap-2 rounded-full border border-white/20 bg-[#1C1C1E] px-4 text-sm font-semibold text-white"
              >
                <MapPin className="h-4 w-4" />
                Open Active Ride
              </Link>
            ) : (
              <button
                type="button"
                onClick={() => setAcknowledgedAlert(null)}
                className="btn-press min-h-[48px] rounded-full border border-white/20 bg-[#1C1C1E] px-4 text-sm font-semibold text-white"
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
      className="fixed inset-0 z-[100] flex justify-center bg-black/90"
    >
      <div className="flex w-full min-[520px]:max-w-[440px] flex-col justify-between overflow-hidden bg-[#000000] px-6 py-8 text-white pt-safe pb-safe min-[480px]:border-x min-[480px]:border-white/15">
        <div className="flex flex-col items-center gap-2 pt-2">
          <div className="inline-flex items-center gap-2 rounded-full bg-[#FF3B30] px-4 py-1.5 text-xs font-bold uppercase tracking-[0.12em] text-black">
            <span className="h-2 w-2 animate-ping rounded-full bg-black" />
            {activeIncoming.isTest
              ? "TEST SOS · DEMO SIMULATION"
              : "EMERGENCY SOS CALL"}
          </div>
          <span className="font-mono text-sm font-semibold tabular-nums text-[#98989D]">
            {formatDurationMMSS(elapsedSec)}
          </span>
        </div>

        <div className="my-auto flex flex-col items-center space-y-5 text-center">
          <div className="relative flex h-40 w-40 items-center justify-center">
            <span className="sos-radar-ring absolute inset-0 rounded-full border border-[#FF3B30]/45" />
            <span
              className="sos-radar-ring absolute inset-0 rounded-full border border-[#FF3B30]/45"
              style={{ animationDelay: "0.7s" }}
            />
            <span
              className="sos-radar-ring absolute inset-0 rounded-full border border-[#FF3B30]/45"
              style={{ animationDelay: "1.4s" }}
            />
            <div className="relative flex h-24 w-24 items-center justify-center rounded-full bg-[#FF3B30] text-2xl font-bold text-black">
              {getInitials(activeIncoming.sender.fullName, "SO")}
            </div>
          </div>

          <div className="max-w-xs space-y-1">
            <h2 className="text-[24px] font-bold tracking-[-0.02em]">
              {activeIncoming.sender.fullName}
            </h2>
            {activeIncoming.sender.username && (
              <p className="font-mono text-sm font-semibold text-[#98989D]">
                @{activeIncoming.sender.username}
              </p>
            )}
            <p className="pt-1 font-mono text-xs tabular-nums text-[#98989D]">
              GPS: {activeIncoming.lat.toFixed(4)},{" "}
              {activeIncoming.lng.toFixed(4)}
            </p>
            {activeIncoming.ride && (
              <div className="mt-2 space-y-0.5 rounded-[16px] border border-white/15 bg-[#1C1C1E] px-4 py-2.5 text-xs text-white/90">
                <p className="font-semibold">
                  {shortPlace(activeIncoming.ride.originLabel)} →{" "}
                  {shortPlace(activeIncoming.ride.destLabel)}
                </p>
                {activeIncoming.ride.vehicleModel && (
                  <p className="font-mono text-[11px] text-[#98989D]">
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
              className="btn-press inline-flex min-h-[44px] items-center gap-2 rounded-full border border-white/25 bg-[#1C1C1E] px-4 text-xs font-semibold text-white"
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
              className="btn-press flex h-16 w-16 items-center justify-center rounded-full border border-white/20 bg-[#1C1C1E] text-white"
            >
              <VolumeX className="h-7 w-7" />
            </button>
            <span className="text-xs font-semibold text-[#98989D]">
              Decline
            </span>
          </div>

          <div className="flex flex-col items-center gap-2">
            <button
              type="button"
              disabled={acking}
              onClick={() => void handleAcknowledgeAndLocate()}
              aria-label="Answer SOS and view location"
              className="btn-press relative flex h-16 w-16 items-center justify-center rounded-full bg-[#34C759] text-black disabled:opacity-60"
            >
              <span className="absolute inset-0 animate-ping rounded-full bg-[#34C759] opacity-40" />
              <PhoneCall className="relative h-7 w-7" />
            </button>
            <span className="text-xs font-semibold text-[#34C759]">
              {acking ? "Connecting…" : "Answer & Locate"}
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}
