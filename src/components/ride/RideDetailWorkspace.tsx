"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import type { SelectedLocation } from "@/components/map/LocationAutocomplete";
import { RideMap } from "@/components/map/RideMap";
import { RideChatTab } from "@/components/ride/RideChatTab";
import { RideOverviewTab } from "@/components/ride/RideOverviewTab";
import { RideSafetyTab } from "@/components/ride/RideSafetyTab";
import type { RideDetail } from "@/components/ride/types";
import { BottomSheet, type SheetDetent } from "@/components/ui/BottomSheet";
import { ConfettiBurst } from "@/components/ui/ConfettiBurst";
import { formatInr } from "@/lib/cost";
import { deriveBoardingPin } from "@/lib/format";
import {
  interpolateAlongPolyline,
  parsePolyline,
  type LatLng,
} from "@/lib/geo";
import { hapticImpact } from "@/lib/hapticsClient";
import { reverseGeocodeClient } from "@/lib/locationClient";
import { useCurrentUser } from "@/lib/useCurrentUser";

type RideTab = "TRIP" | "CHAT" | "SAFETY";

const PROGRESS_STAGES = [
  "Confirmed",
  "Arriving",
  "On Trip",
  "Arrived",
] as const;

function computeRideStageIndex(
  status: RideDetail["status"],
  hasAccepted: boolean,
  simProgress: number
): number {
  if (status === "COMPLETED" || simProgress >= 1) return 3;
  if (status === "IN_PROGRESS" || simProgress >= 0.25) return 2;
  if (hasAccepted || simProgress > 0) return 1;
  return 0;
}

async function fetchRideDetailById(
  rideId: string
): Promise<{ ride: RideDetail | null; error: string | null }> {
  try {
    const res = await fetch(`/api/rides/${rideId}`, { cache: "no-store" });
    if (!res.ok) {
      return { ride: null, error: "Ride not found or unavailable." };
    }
    const data = (await res.json()) as { ride?: RideDetail };
    return {
      ride: data.ride ?? null,
      error: data.ride ? null : "Ride not found.",
    };
  } catch {
    return { ride: null, error: "Network error while loading ride." };
  }
}

export function RideDetailWorkspace({ rideId }: { rideId: string }) {
  const { user: me } = useCurrentUser();
  const [ride, setRide] = useState<RideDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [showConfetti, setShowConfetti] = useState(false);

  const [tab, setTab] = useState<RideTab>("TRIP");
  const [detent, setDetent] = useState<SheetDetent>("collapsed");
  const [pickup, setPickup] = useState<SelectedLocation | null>(null);

  const [simPlaying, setSimPlaying] = useState(false);
  const [simProgress, setSimProgress] = useState(0);

  // Allow the floating top-right Red SOS pill in AppShell to open the Safety tab directly
  useEffect(() => {
    function openSafety(): void {
      setTab("SAFETY");
      setDetent("expanded");
    }
    window.addEventListener("ridemate:open-ride-safety", openSafety);
    return () =>
      window.removeEventListener("ridemate:open-ride-safety", openSafety);
  }, []);

  const reloadRide = useCallback(async () => {
    const { ride: nextRide, error: nextErr } = await fetchRideDetailById(
      rideId
    );
    if (nextErr) {
      setError(nextErr);
    } else if (nextRide) {
      setError(null);
      setRide(nextRide);
      setPickup(
        (prev) =>
          prev ?? {
            label: nextRide.originLabel,
            lat: nextRide.originLat,
            lng: nextRide.originLng,
          }
      );
    }
    setLoading(false);
  }, [rideId]);

  useEffect(() => {
    let cancelled = false;
    async function initialLoad(): Promise<void> {
      const { ride: nextRide, error: nextErr } = await fetchRideDetailById(
        rideId
      );
      if (cancelled) return;
      if (nextErr) {
        setError(nextErr);
      } else if (nextRide) {
        setError(null);
        setRide(nextRide);
        setPickup(
          (prev) =>
            prev ?? {
              label: nextRide.originLabel,
              lat: nextRide.originLat,
              lng: nextRide.originLng,
            }
        );
      }
      setLoading(false);
    }
    void initialLoad();
    return () => {
      cancelled = true;
    };
  }, [rideId]);

  // Simulated GPS vehicle glide along polyline (Demo Simulation)
  useEffect(() => {
    if (!simPlaying) return;
    const timer = setInterval(() => {
      setSimProgress((p) => {
        if (p >= 1) {
          setSimPlaying(false);
          return 1;
        }
        return Math.min(1, Number((p + 0.035).toFixed(3)));
      });
    }, 600);
    return () => clearInterval(timer);
  }, [simPlaying]);

  const polyline = useMemo(
    () => (ride ? parsePolyline(ride.routePolyline) : []),
    [ride]
  );

  const livePosition = useMemo(() => {
    if (!ride || polyline.length < 2) {
      return null;
    }
    const progressToShow =
      simPlaying || simProgress > 0
        ? simProgress
        : ride.status === "IN_PROGRESS"
        ? 0.42
        : 0;
    if (progressToShow === 0 && !simPlaying) return null;
    const pos = interpolateAlongPolyline(polyline, progressToShow);
    if (!pos) return null;
    return {
      lat: pos.lat,
      lng: pos.lng,
      label: `${Math.round(progressToShow * 100)}% to ${ride.destLabel.split(",")[0]}`,
    };
  }, [ride, polyline, simPlaying, simProgress]);

  const activeSosEvents = useMemo(
    () =>
      ride
        ? ride.sosEvents.filter((s) => !s.resolved && s.status !== "RESOLVED")
        : [],
    [ride]
  );

  async function handleMapClick(coords: LatLng): Promise<void> {
    if (!ride || me?.id === ride.driverId) return;
    void hapticImpact("light");
    const resolved = await reverseGeocodeClient(coords.lat, coords.lng);
    setPickup({
      label: resolved.label,
      lat: coords.lat,
      lng: coords.lng,
    });
  }

  if (loading) {
    return (
      <div className="flex h-[100dvh] items-center justify-center text-sm font-medium text-[var(--text-muted)]">
        Loading active ride…
      </div>
    );
  }

  if (!ride || error) {
    return (
      <div className="flex h-[100dvh] flex-col items-center justify-center gap-3 px-6 text-center">
        <p className="text-sm font-semibold text-[var(--text-ink)]">
          {error ?? "Ride not found."}
        </p>
        <Link
          href="/find"
          className="btn-press inline-flex min-h-[44px] items-center rounded-full bg-[var(--primary)] px-5 text-xs font-semibold text-[var(--on-primary)]"
        >
          Back to Find Rides
        </Link>
      </div>
    );
  }

  const isDriver = me?.id === ride.driverId;
  const myRequest = me
    ? ride.requests.find((r) => r.passengerId === me.id) ?? null
    : null;
  const showPin = isDriver || myRequest?.status === "ACCEPTED";
  const boardingPin = deriveBoardingPin(ride.id);
  const hasAccepted = ride.requests.some((r) => r.status === "ACCEPTED");
  const stageIdx = computeRideStageIndex(ride.status, hasAccepted, simProgress);

  const collapsedHeightPx = 356;
  const bottomPaddingPx =
    detent === "collapsed" ? collapsedHeightPx + 68 : 495;

  return (
    <div className="relative h-[100dvh] w-full overflow-hidden bg-[var(--bg-surface)]">
      <ConfettiBurst active={showConfetti} />

      {/* Live Monochrome Map */}
      <RideMap
        origin={{
          lat: ride.originLat,
          lng: ride.originLng,
          label: ride.originLabel,
        }}
        dest={{
          lat: ride.destLat,
          lng: ride.destLng,
          label: ride.destLabel,
        }}
        gpsDot={
          pickup ?? {
            lat: ride.originLat,
            lng: ride.originLng,
            label: "Pickup point",
          }
        }
        pickup={
          pickup &&
          (pickup.lat !== ride.originLat || pickup.lng !== ride.originLng)
            ? pickup
            : null
        }
        livePosition={livePosition}
        polyline={polyline}
        onMapClick={(c) => void handleMapClick(c)}
        bottomPaddingPx={bottomPaddingPx}
        topPaddingPx={72}
        frameClassName=""
        heightClassName="h-full"
      />

      {/* Overlapping Bottom Sheet: 4-Stage Stepper, Boarding PIN, and Tabs */}
      <BottomSheet
        detent={detent}
        onDetentChange={setDetent}
        collapsedHeightPx={collapsedHeightPx}
        expandedHeightVh={80}
        bottomOffsetPx={64}
        header={
          <div className="flex flex-col gap-3">
            {/* 4-Stage Monochrome Black Progress Stepper */}
            <div className="grid grid-cols-4 items-center gap-1" aria-label="Ride progress">
              {PROGRESS_STAGES.map((label, idx) => {
                const completed = idx < stageIdx;
                const current = idx === stageIdx;
                return (
                  <div
                    key={label}
                    className="flex flex-col items-center gap-1.5"
                  >
                    <div className="flex w-full items-center justify-center">
                      <span
                        className={`rounded-full ${
                          current
                            ? "h-3.5 w-3.5 bg-[var(--primary)] ring-4 ring-[var(--bg-subtle)]"
                            : completed
                            ? "h-3 w-3 bg-[var(--primary)]"
                            : "h-3 w-3 bg-[var(--border-subtle)]"
                        }`}
                      />
                    </div>
                    <span
                      className={`text-[11px] font-semibold tracking-[0.02em] ${
                        completed || current
                          ? "text-[var(--text-ink)]"
                          : "text-[var(--text-muted)]"
                      }`}
                    >
                      {label}
                    </span>
                  </div>
                );
              })}
            </div>

            {/* High-Contrast Solid Black Boarding PIN / Driver Strip */}
            <div className="flex items-center justify-between gap-3 rounded-[16px] bg-[var(--primary)] px-4 py-3 text-[var(--on-primary)]">
              <div className="min-w-0 flex flex-col gap-0.5">
                <div className="flex items-center gap-1.5">
                  <span
                    className="h-1.5 w-1.5 shrink-0 rounded-full bg-[var(--status-green)]"
                    aria-hidden="true"
                  />
                  <span className="truncate text-[11px] font-semibold tracking-[0.02em] opacity-85">
                    {ride.driver.fullName}
                    {ride.driver.vehiclePlate
                      ? ` · ${ride.driver.vehiclePlate}`
                      : ride.driver.vehicleModel
                      ? ` · ${ride.driver.vehicleModel}`
                      : ""}
                  </span>
                </div>
                <span className="truncate text-[13px] font-medium">
                  {showPin
                    ? `Share PIN at pickup · ~${ride.estimatedDurationMin} min trip`
                    : `${ride.distanceKm.toFixed(1)} km · ${ride.seatsAvailable} seat${
                        ride.seatsAvailable === 1 ? "" : "s"
                      } left`}
                </span>
              </div>

              {showPin ? (
                <div className="flex shrink-0 flex-col items-center rounded-[8px] bg-[var(--bg-surface)] px-3 py-1 text-[var(--text-ink)]">
                  <span className="text-[10px] font-semibold tracking-[0.02em] text-[var(--text-muted)]">
                    PIN
                  </span>
                  <span className="font-mono text-[14px] font-semibold tabular-nums tracking-widest text-[var(--text-ink)]">
                    {boardingPin}
                  </span>
                </div>
              ) : (
                <div className="flex shrink-0 flex-col items-center rounded-[8px] bg-[var(--bg-surface)] px-3 py-1.5 text-[var(--text-ink)]">
                  <span className="font-mono text-[14px] font-semibold tabular-nums">
                    {formatInr(ride.costPerSeatInr)}
                  </span>
                  <span className="text-[10px] font-semibold text-[var(--text-muted)]">
                    per seat
                  </span>
                </div>
              )}
            </div>

            {/* Pill Tab Switcher: Ride Info / Chat / Safety */}
            <div
              role="tablist"
              aria-label="Ride details and safety"
              className="grid grid-cols-3 gap-1 rounded-full border border-[var(--border-subtle)] bg-[var(--bg-subtle)] p-1"
            >
              {(
                [
                  { id: "TRIP", label: "Ride Info" },
                  { id: "CHAT", label: "Chat" },
                  {
                    id: "SAFETY",
                    label: activeSosEvents.length > 0 ? "SOS Live" : "Safety",
                  },
                ] as const
              ).map((item) => {
                const active = tab === item.id;
                return (
                  <button
                    key={item.id}
                    role="tab"
                    type="button"
                    aria-selected={active}
                    onPointerDown={(e) => e.stopPropagation()}
                    onClick={() => {
                      void hapticImpact("light");
                      setTab(item.id);
                      if (item.id !== "TRIP") setDetent("expanded");
                    }}
                    className={`btn-press inline-flex min-h-[44px] items-center justify-center rounded-full text-[13px] font-semibold transition-colors ${
                      active
                        ? item.id === "SAFETY" && activeSosEvents.length > 0
                          ? "bg-[var(--sos-red)] text-[var(--on-sos)]"
                          : "bg-[var(--primary)] text-[var(--on-primary)]"
                        : "bg-transparent text-[var(--text-muted)] hover:text-[var(--text-ink)]"
                    }`}
                  >
                    {item.label}
                  </button>
                );
              })}
            </div>
          </div>
        }
      >
        {notice && (
          <div className="mb-3 rounded-[12px] border border-[var(--border-subtle)] bg-[var(--bg-subtle)] px-3.5 py-2.5 text-xs font-semibold text-[var(--text-ink)]">
            {notice}
          </div>
        )}

        {tab === "TRIP" && (
          <RideOverviewTab
            ride={ride}
            me={me}
            pickup={pickup}
            onPickupChange={setPickup}
            simPlaying={simPlaying}
            simProgress={simProgress}
            onToggleSim={() => setSimPlaying((s) => !s)}
            onResetSim={() => {
              setSimPlaying(false);
              setSimProgress(0);
            }}
            onReload={reloadRide}
            onNotice={setNotice}
            onCelebrate={() => {
              setShowConfetti(true);
              setTimeout(() => setShowConfetti(false), 1200);
            }}
          />
        )}

        {tab === "CHAT" && (
          <RideChatTab ride={ride} me={me} active={tab === "CHAT"} />
        )}

        {tab === "SAFETY" && (
          <RideSafetyTab
            ride={ride}
            me={me}
            activeSosEvents={activeSosEvents}
            onReload={reloadRide}
            onNotice={setNotice}
          />
        )}
      </BottomSheet>
    </div>
  );
}
