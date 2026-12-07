"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { MessageSquare, Play, ShieldAlert, X } from "lucide-react";
import type { SelectedLocation } from "@/components/map/LocationAutocomplete";
import { RideMap } from "@/components/map/RideMap";
import { RideChatTab } from "@/components/ride/RideChatTab";
import { RideOverviewTab } from "@/components/ride/RideOverviewTab";
import { RideSafetyTab } from "@/components/ride/RideSafetyTab";
import type { RideDetail, RideRequestItem } from "@/components/ride/types";
import { BottomSheet, type SheetDetent } from "@/components/ui/BottomSheet";
import { ConfettiBurst } from "@/components/ui/ConfettiBurst";
import {
  interpolateAlongPolyline,
  parsePolyline,
  type LatLng,
} from "@/lib/geo";
import { hapticImpact } from "@/lib/hapticsClient";
import { useLiveLocation } from "@/lib/liveLocationStore";
import { reverseGeocodeClient } from "@/lib/locationClient";
import { useCurrentUser } from "@/lib/useCurrentUser";

type ExtraDrawer = null | "CHAT" | "SAFETY";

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
  const { location: myLiveLoc } = useLiveLocation();

  const [ride, setRide] = useState<RideDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [showConfetti, setShowConfetti] = useState(false);

  const [detent, setDetent] = useState<SheetDetent>("collapsed");
  const [drawer, setDrawer] = useState<ExtraDrawer>(null);

  // Driver setting pickup point for a requesting/accepted rider
  const [editingPickupForId, setEditingPickupForId] = useState<string | null>(
    null
  );
  const [driverDraftPickup, setDriverDraftPickup] =
    useState<SelectedLocation | null>(null);

  // Optional indoor desk Demo Simulation (explicitly tucked inside Safety drawer)
  const [simPlaying, setSimPlaying] = useState(false);
  const [simProgress, setSimProgress] = useState(0);

  const lastPushedGpsAtRef = useRef(0);

  // Listen to top-right floating SOS button in AppShell
  useEffect(() => {
    function openSafety(): void {
      setDrawer("SAFETY");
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
      }
      setLoading(false);
    }
    void initialLoad();
    return () => {
      cancelled = true;
    };
  }, [rideId]);

  const isDriver = Boolean(me && ride && me.id === ride.driverId);
  const myRequest = useMemo(
    () =>
      me && ride
        ? ride.requests.find((r) => r.passengerId === me.id) ?? null
        : null,
    [me, ride]
  );
  const isParticipant = Boolean(
    isDriver ||
      myRequest?.status === "ACCEPTED" ||
      myRequest?.status === "PENDING"
  );

  // Real-time live GPS broadcast while ride is IN_PROGRESS (either Driver OR Accepted Rider)
  useEffect(() => {
    if (!ride || ride.status !== "IN_PROGRESS" || !myLiveLoc) return;
    if (!isDriver && myRequest?.status !== "ACCEPTED") return;

    const now = Date.now();
    if (now - lastPushedGpsAtRef.current < 6000) return;
    lastPushedGpsAtRef.current = now;

    void fetch(`/api/rides/${ride.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        liveLat: myLiveLoc.lat,
        liveLng: myLiveLoc.lng,
      }),
    }).catch(() => {
      // Retry on next GPS update
    });
  }, [ride, isDriver, myRequest, myLiveLoc]);

  // Poll ride state & peer live GPS every 5s ONLY while active participant on an open/live ride
  useEffect(() => {
    if (!ride || !isParticipant) return;
    if (ride.status === "COMPLETED" || ride.status === "CANCELLED") return;

    const interval = setInterval(() => {
      if (document.visibilityState === "visible") {
        void reloadRide();
      }
    }, 5000);
    return () => clearInterval(interval);
  }, [ride, isParticipant, reloadRide]);

  // Optional indoor Demo Simulation glide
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

  // Live marker: prefers REAL streamed GPS from DB; falls back to Demo Simulation only if user turned it on
  const livePosition = useMemo(() => {
    if (!ride) return null;
    if (simPlaying || simProgress > 0) {
      const pos = interpolateAlongPolyline(polyline, simProgress);
      if (pos) {
        return {
          lat: pos.lat,
          lng: pos.lng,
          label: `${Math.round(simProgress * 100)}% along route`,
          isDemo: true,
        };
      }
    }
    if (
      ride.status === "IN_PROGRESS" &&
      typeof ride.liveLat === "number" &&
      typeof ride.liveLng === "number"
    ) {
      return {
        lat: ride.liveLat,
        lng: ride.liveLng,
        label: ride.liveUpdatedByName ?? "Active Ride",
        isDemo: false,
      };
    }
    return null;
  }, [ride, polyline, simPlaying, simProgress]);

  const activeSosEvents = useMemo(
    () =>
      ride
        ? ride.sosEvents.filter((s) => !s.resolved && s.status !== "RESOLVED")
        : [],
    [ride]
  );

  // Map pins for Driver Pickup assignment & Rider view
  const editingReq = useMemo(
    () =>
      ride && editingPickupForId
        ? ride.requests.find((r) => r.id === editingPickupForId) ?? null
        : null,
    [ride, editingPickupForId]
  );

  const riderPin = useMemo(() => {
    if (!ride || !isDriver) return null;
    const target =
      editingReq ?? ride.requests.find((r) => r.status === "PENDING") ?? null;
    if (!target) return null;
    return {
      lat: target.pickupLat,
      lng: target.pickupLng,
      label: `${target.passenger.fullName} (${target.pickupLabel.split(",")[0]})`,
    };
  }, [ride, isDriver, editingReq]);

  const confirmedPickupPin = useMemo(() => {
    if (driverDraftPickup) return driverDraftPickup;
    if (myRequest?.status === "ACCEPTED") {
      return {
        lat: myRequest.pickupLat,
        lng: myRequest.pickupLng,
        label: myRequest.pickupLabel,
      };
    }
    if (isDriver && ride) {
      const accepted = ride.requests.find((r) => r.status === "ACCEPTED");
      if (accepted) {
        return {
          lat: accepted.pickupLat,
          lng: accepted.pickupLng,
          label: accepted.pickupLabel,
        };
      }
    }
    return null;
  }, [driverDraftPickup, myRequest, isDriver, ride]);

  async function handleMapClick(coords: LatLng): Promise<void> {
    if (!editingPickupForId) return;
    void hapticImpact("light");
    const resolved = await reverseGeocodeClient(coords.lat, coords.lng);
    setDriverDraftPickup({
      label: resolved.label,
      lat: coords.lat,
      lng: coords.lng,
    });
  }

  function handleStartEditPickup(req: RideRequestItem): void {
    setEditingPickupForId(req.id);
    setDriverDraftPickup({
      label: req.pickupLabel,
      lat: req.pickupLat,
      lng: req.pickupLng,
    });
    setDetent("collapsed");
    setNotice("Tap anywhere on the map to adjust the pickup point.");
  }

  if (loading) {
    return (
      <div className="flex h-[100dvh] items-center justify-center text-sm font-medium text-[var(--text-muted)]">
        Loading ride…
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
          className="btn-press inline-flex min-h-[44px] items-center rounded-full bg-[var(--primary)] px-5 text-xs font-semibold text-[var(--on-primary)]"
        >
          Back to Find Rides
        </Link>
      </div>
    );
  }

  const collapsedHeightPx = 310;
  const bottomPaddingPx = detent === "collapsed" ? collapsedHeightPx + 64 : 520;

  return (
    <div className="relative h-[100dvh] w-full overflow-hidden bg-[var(--bg-surface)]">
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
        riderPin={riderPin}
        pickup={confirmedPickupPin}
        gpsDot={
          myLiveLoc && ride.status !== "IN_PROGRESS"
            ? {
                lat: myLiveLoc.lat,
                lng: myLiveLoc.lng,
                label: myLiveLoc.label,
              }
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

      {/* Focused Main Ride Sheet (Chat & SOS tucked cleanly as extra option buttons!) */}
      <BottomSheet
        detent={detent}
        onDetentChange={setDetent}
        collapsedHeightPx={collapsedHeightPx}
        expandedHeightVh={76}
        bottomOffsetPx={0}
        header={
          <div className="flex items-center justify-between gap-2 pb-1">
            <div className="min-w-0">
              <p className="truncate text-[15px] font-bold text-[var(--text-ink)]">
                {editingPickupForId
                  ? "Tap map to set pickup point"
                  : ride.status === "IN_PROGRESS"
                  ? "Live Ride"
                  : ride.status === "COMPLETED"
                  ? "Ride Completed"
                  : "Ride Details"}
              </p>
            </div>

            {/* Extra Option: Compact Chat Trigger (SOS lives in top-right floating pill) */}
            <div
              className="flex shrink-0 items-center gap-1.5"
              onPointerDown={(e) => e.stopPropagation()}
            >
              <button
                type="button"
                onClick={() => {
                  void hapticImpact("light");
                  setDrawer("CHAT");
                }}
                className="btn-press inline-flex min-h-[36px] items-center gap-1.5 rounded-full border border-[var(--border-subtle)] bg-[var(--bg-subtle)] px-3.5 text-xs font-semibold text-[var(--text-ink)]"
              >
                <MessageSquare className="h-3.5 w-3.5" />
                Chat
              </button>
              {activeSosEvents.length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    void hapticImpact("medium");
                    setDrawer("SAFETY");
                  }}
                  className="btn-press inline-flex min-h-[36px] items-center gap-1.5 rounded-full bg-[var(--sos-red)] px-3 text-xs font-semibold text-[var(--on-sos)]"
                >
                  <ShieldAlert className="h-3.5 w-3.5" />
                  SOS Live
                </button>
              )}
            </div>
          </div>
        }
      >
        {notice && (
          <div className="mb-3 flex items-center justify-between gap-2 rounded-[12px] border border-[var(--border-subtle)] bg-[var(--bg-subtle)] px-3 py-2 text-xs font-medium text-[var(--text-ink)]">
            <span>{notice}</span>
            <button
              type="button"
              onClick={() => setNotice(null)}
              aria-label="Dismiss notice"
              className="p-0.5 text-[var(--text-muted)]"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        )}

        <RideOverviewTab
          ride={ride}
          me={me}
          editingPickupForId={editingPickupForId}
          driverDraftPickup={driverDraftPickup}
          onStartEditPickup={handleStartEditPickup}
          onCancelEditPickup={() => {
            setEditingPickupForId(null);
            setDriverDraftPickup(null);
          }}
          onDriverDraftPickupChange={setDriverDraftPickup}
          onReload={reloadRide}
          onNotice={setNotice}
          onCelebrate={() => {
            setShowConfetti(true);
            setTimeout(() => setShowConfetti(false), 1200);
          }}
        />
      </BottomSheet>

      {/* Extra Option Drawer: Chat */}
      {drawer === "CHAT" && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Ride chat"
          className="fixed inset-0 z-50 mx-auto flex w-full min-[520px]:max-w-[440px] flex-col justify-end bg-black/45"
        >
          <button
            type="button"
            aria-label="Close chat"
            onClick={() => setDrawer(null)}
            className="flex-1 w-full cursor-default"
          />
          <div className="sheet-enter rounded-t-[24px] border-t border-[var(--border-subtle)] bg-[var(--bg-surface)] px-5 pt-3 pb-[calc(1.25rem+env(safe-area-inset-bottom,0px))] shadow-2xl space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-[15px] font-bold text-[var(--text-ink)]">
                Ride Chat
              </h2>
              <button
                type="button"
                onClick={() => setDrawer(null)}
                aria-label="Close chat"
                className="flex h-9 w-9 items-center justify-center rounded-full bg-[var(--bg-subtle)] text-[var(--text-ink)]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <RideChatTab ride={ride} me={me} active={drawer === "CHAT"} />
          </div>
        </div>
      )}

      {/* Extra Option Drawer: Safety / SOS + Optional Desk Demo Simulation */}
      {drawer === "SAFETY" && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Safety and SOS"
          className="fixed inset-0 z-50 mx-auto flex w-full min-[520px]:max-w-[440px] flex-col justify-end bg-black/45"
        >
          <button
            type="button"
            aria-label="Close safety drawer"
            onClick={() => setDrawer(null)}
            className="flex-1 w-full cursor-default"
          />
          <div className="sheet-enter max-h-[82dvh] sheet-scroll rounded-t-[24px] border-t border-[var(--border-subtle)] bg-[var(--bg-surface)] px-5 pt-3 pb-[calc(1.5rem+env(safe-area-inset-bottom,0px))] shadow-2xl space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-[15px] font-bold text-[var(--text-ink)]">
                Safety &amp; Emergency SOS
              </h2>
              <button
                type="button"
                onClick={() => setDrawer(null)}
                aria-label="Close safety drawer"
                className="flex h-9 w-9 items-center justify-center rounded-full bg-[var(--bg-subtle)] text-[var(--text-ink)]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <RideSafetyTab
              ride={ride}
              me={me}
              activeSosEvents={activeSosEvents}
              onReload={reloadRide}
              onNotice={setNotice}
            />

            {/* Discreet Optional Desk Simulation Toggle */}
            <div className="flex items-center justify-between gap-2 rounded-[14px] border border-[var(--border-subtle)] bg-[var(--bg-subtle)] px-3.5 py-2.5 text-xs">
              <div>
                <p className="font-semibold text-[var(--text-ink)]">
                  Route Preview · Demo Simulation
                </p>
                <p className="text-[11px] text-[var(--text-muted)]">
                  Simulate movement along map for indoor demos
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setSimPlaying((p) => !p);
                  setDrawer(null);
                }}
                className="btn-press inline-flex min-h-[34px] items-center gap-1 rounded-full bg-[var(--primary)] px-3 text-[11px] font-semibold text-[var(--on-primary)]"
              >
                <Play className="h-3 w-3" />
                {simPlaying ? "Pause" : "Run"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
