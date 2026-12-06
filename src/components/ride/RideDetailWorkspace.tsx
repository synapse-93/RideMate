"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { MessageSquare, ShieldAlert, Ticket } from "lucide-react";
import type { SelectedLocation } from "@/components/map/LocationAutocomplete";
import { RideMap } from "@/components/map/RideMap";
import { RideChatTab } from "@/components/ride/RideChatTab";
import { RideOverviewTab } from "@/components/ride/RideOverviewTab";
import { RideSafetyTab } from "@/components/ride/RideSafetyTab";
import type { RideDetail } from "@/components/ride/types";
import { BottomSheet, type SheetDetent } from "@/components/ui/BottomSheet";
import { ConfettiBurst } from "@/components/ui/ConfettiBurst";
import {
  interpolateAlongPolyline,
  parsePolyline,
  type LatLng,
} from "@/lib/geo";
import { hapticImpact } from "@/lib/hapticsClient";
import { reverseGeocodeClient } from "@/lib/locationClient";
import { useCurrentUser } from "@/lib/useCurrentUser";

type RideTab = "TRIP" | "CHAT" | "SAFETY";

async function fetchRideDetailById(
  rideId: string
): Promise<{ ride: RideDetail | null; error: string | null }> {
  try {
    const res = await fetch(`/api/rides/${rideId}`, { cache: "no-store" });
    if (!res.ok) {
      return { ride: null, error: "Ride not found or unavailable." };
    }
    const data = (await res.json()) as { ride?: RideDetail };
    return { ride: data.ride ?? null, error: data.ride ? null : "Ride not found." };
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

  const reloadRide = useCallback(async () => {
    const { ride: nextRide, error: nextErr } = await fetchRideDetailById(rideId);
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
      const { ride: nextRide, error: nextErr } = await fetchRideDetailById(rideId);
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
    if (!ride || polyline.length < 2 || (!simPlaying && simProgress === 0)) {
      return null;
    }
    const pos = interpolateAlongPolyline(polyline, simProgress);
    if (!pos) return null;
    return {
      lat: pos.lat,
      lng: pos.lng,
      label: `${Math.round(simProgress * 100)}% to ${ride.destLabel.split(",")[0]}`,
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
        Loading ride pass…
      </div>
    );
  }

  if (!ride || error) {
    return (
      <div className="flex h-[100dvh] flex-col items-center justify-center gap-3 px-6 text-center">
        <p className="text-sm font-bold text-[var(--text-ink)]">
          {error ?? "Ride not found."}
        </p>
        <Link
          href="/find"
          className="btn-press inline-flex min-h-[44px] items-center rounded-full bg-[var(--accent-signal)] px-5 text-xs font-bold text-white"
        >
          Back to Find Rides
        </Link>
      </div>
    );
  }

  const bottomPaddingPx = detent === "collapsed" ? 295 : 470;

  return (
    <div className="relative h-[100dvh] w-full overflow-hidden">
      <ConfettiBurst active={showConfetti} />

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
        topPaddingPx={68}
        frameClassName=""
        heightClassName="h-full"
      />

      <BottomSheet
        detent={detent}
        onDetentChange={setDetent}
        collapsedHeightPx={270}
        expandedHeightVh={78}
        bottomOffsetPx={0}
        header={
          <div className="grid grid-cols-3 gap-1.5 rounded-xl bg-[var(--bg-subtle)] p-1">
            {(
              [
                { id: "TRIP", label: "Trip", icon: Ticket },
                { id: "CHAT", label: "Chat", icon: MessageSquare },
                {
                  id: "SAFETY",
                  label: activeSosEvents.length > 0 ? "SOS Live" : "Safety",
                  icon: ShieldAlert,
                },
              ] as const
            ).map((item) => {
              const Icon = item.icon;
              const active = tab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onPointerDown={(e) => e.stopPropagation()}
                  onClick={() => {
                    void hapticImpact("light");
                    setTab(item.id);
                    if (item.id !== "TRIP") setDetent("expanded");
                  }}
                  className={`flex min-h-[38px] items-center justify-center gap-1.5 rounded-lg text-xs font-bold transition-colors ${
                    active
                      ? item.id === "SAFETY" && activeSosEvents.length > 0
                        ? "bg-rose-600 text-white shadow-2xs"
                        : "bg-[var(--bg-surface)] text-[var(--text-ink)] shadow-2xs"
                      : "text-[var(--text-muted)]"
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" />
                  {item.label}
                </button>
              );
            })}
          </div>
        }
      >
        {notice && (
          <div className="mb-3 rounded-xl border border-[var(--accent-signal)]/30 bg-[var(--accent-signal)]/10 px-3 py-2 text-xs font-semibold text-[var(--text-ink)]">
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
