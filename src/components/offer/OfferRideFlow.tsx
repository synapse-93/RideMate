"use client";

import { useRouter, useSearchParams } from "next/navigation";
import {
  Suspense,
  useEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
} from "react";
import {
  AlertCircle,
  Loader2,
  Minus,
  Plus,
  Route,
  Shield,
} from "lucide-react";
import {
  LocationAutocomplete,
  type SelectedLocation,
} from "@/components/map/LocationAutocomplete";
import { RideMap } from "@/components/map/RideMap";
import { BottomSheet, type SheetDetent } from "@/components/ui/BottomSheet";
import { ConfettiBurst } from "@/components/ui/ConfettiBurst";
import {
  estimateFuelSplit,
  formatInr,
  type CostVehicleType,
} from "@/lib/cost";
import {
  estimateDurationMin as estimateTravelDurationMin,
  haversineKm,
  roundKm,
  type LatLng,
} from "@/lib/geo";
import { hapticImpact, hapticNotify } from "@/lib/hapticsClient";
import { useLiveLocation } from "@/lib/liveLocationStore";
import { reverseGeocodeClient } from "@/lib/locationClient";
import { useCurrentUser } from "@/lib/useCurrentUser";

interface RouteOption {
  id: string;
  label: string;
  polyline: LatLng[];
  distanceKm: number;
  estimatedDurationMin: number;
}

const EMPTY_POLYLINE: ReadonlyArray<LatLng> = [];

function defaultDepartureLocalValue(): string {
  const d = new Date(Date.now() + 90 * 60 * 1000);
  d.setMinutes(Math.ceil(d.getMinutes() / 15) * 15, 0, 0);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(
    d.getHours()
  )}:${pad(d.getMinutes())}`;
}

function formatClockLabel(localVal: string): string {
  const d = new Date(localVal);
  if (Number.isNaN(d.getTime())) return "8:15 AM";
  return d.toLocaleTimeString("en-IN", {
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
  });
}

function parseQueryLoc(
  params: URLSearchParams,
  prefix: "from" | "to"
): SelectedLocation | null {
  const label = params.get(`${prefix}Label`);
  const lat = Number(params.get(`${prefix}Lat`));
  const lng = Number(params.get(`${prefix}Lng`));
  if (label && Number.isFinite(lat) && Number.isFinite(lng)) {
    return { label, lat, lng };
  }
  return null;
}

function OfferRideFlowInner() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { user } = useCurrentUser();
  const { location: liveLoc } = useLiveLocation();

  const [detent, setDetent] = useState<SheetDetent>("collapsed");
  const [pickMode, setPickMode] = useState<"ORIGIN" | "DEST">("DEST");
  const [timePickerOpen, setTimePickerOpen] = useState(false);

  const [manualOrigin, setManualOrigin] = useState<SelectedLocation | null>(
    () => parseQueryLoc(searchParams, "from")
  );
  const origin: SelectedLocation | null = useMemo(
    () =>
      manualOrigin ??
      (liveLoc
        ? { label: liveLoc.label, lat: liveLoc.lat, lng: liveLoc.lng }
        : null),
    [manualOrigin, liveLoc]
  );
  const setOrigin = setManualOrigin;

  const [dest, setDest] = useState<SelectedLocation | null>(() =>
    parseQueryLoc(searchParams, "to")
  );
  const [routeOptions, setRouteOptions] = useState<RouteOption[]>([]);
  const [selectedRouteId, setSelectedRouteId] = useState<string | null>(null);
  const [isFallbackRoute, setIsFallbackRoute] = useState(false);
  const [routing, setRouting] = useState(false);

  const [departureLocal, setDepartureLocal] = useState(
    defaultDepartureLocalValue
  );
  const [seatsTotal, setSeatsTotal] = useState(2);
  const [costPerSeatInr, setCostPerSeatInr] = useState(40);
  const [womenOnly, setWomenOnly] = useState(false);
  const [notes, setNotes] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [showConfetti, setShowConfetti] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const effectiveVehicle: CostVehicleType = user?.vehicleType ?? "CAR";
  const maxSeats = effectiveVehicle === "TWO_WHEELER" ? 1 : 4;
  const activeSeats = Math.min(seatsTotal, maxSeats);
  const activeSeatsRef = useRef(activeSeats);

  useEffect(() => {
    activeSeatsRef.current = activeSeats;
  }, [activeSeats]);

  const activeRoute = useMemo<RouteOption | null>(() => {
    if (routeOptions.length === 0) return null;
    return (
      routeOptions.find((r) => r.id === selectedRouteId) ?? routeOptions[0]
    );
  }, [routeOptions, selectedRouteId]);

  const polyline = activeRoute?.polyline ?? EMPTY_POLYLINE;
  const alternatePolylines = useMemo(
    () =>
      routeOptions
        .filter((r) => r.id !== activeRoute?.id)
        .map((r) => r.polyline),
    [routeOptions, activeRoute]
  );
  const distanceKm = activeRoute?.distanceKm ?? 0;
  const estimatedDurationMin = activeRoute?.estimatedDurationMin ?? 0;

  // Compute live Valhalla + OSRM multi-route road options when origin & dest change
  useEffect(() => {
    if (!origin || !dest) return;

    let cancelled = false;
    async function computeRoute(): Promise<void> {
      if (!origin || !dest) return;
      setRouting(true);
      try {
        const res = await fetch("/api/route", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            origin: { lat: origin.lat, lng: origin.lng },
            dest: { lat: dest.lat, lng: dest.lng },
            vehicleType: effectiveVehicle,
          }),
        });
        if (!cancelled && res.ok) {
          const data = (await res.json()) as {
            polyline: LatLng[];
            distanceKm: number;
            estimatedDurationMin: number;
            routes?: RouteOption[];
            isFallback?: boolean;
          };
          const nextRoutes: RouteOption[] =
            Array.isArray(data.routes) && data.routes.length > 0
              ? data.routes
              : [
                  {
                    id: "primary-0",
                    label: "Fastest route",
                    polyline: data.polyline,
                    distanceKm: data.distanceKm,
                    estimatedDurationMin: data.estimatedDurationMin,
                  },
                ];
          setRouteOptions(nextRoutes);
          setSelectedRouteId(nextRoutes[0].id);
          setIsFallbackRoute(Boolean(data.isFallback));

          const split = estimateFuelSplit(
            nextRoutes[0].distanceKm,
            effectiveVehicle,
            activeSeatsRef.current
          );
          setCostPerSeatInr(split.perSeatCostInr);
        }
      } finally {
        if (!cancelled) setRouting(false);
      }
    }
    void computeRoute();
    return () => {
      cancelled = true;
    };
  }, [origin, dest, effectiveVehicle]);

  function handleSelectRoute(option: RouteOption): void {
    void hapticImpact("light");
    setSelectedRouteId(option.id);
    const est = estimateFuelSplit(
      option.distanceKm,
      effectiveVehicle,
      activeSeats
    );
    setCostPerSeatInr(est.perSeatCostInr);
  }

  async function handleMapClick(coords: LatLng): Promise<void> {
    void hapticImpact("light");
    const resolved = await reverseGeocodeClient(coords.lat, coords.lng);
    const loc: SelectedLocation = {
      label: resolved.label,
      lat: coords.lat,
      lng: coords.lng,
    };
    if (pickMode === "ORIGIN") {
      setOrigin(loc);
      setPickMode("DEST");
    } else {
      setDest(loc);
    }
  }

  function updateSeats(delta: number): void {
    void hapticImpact("light");
    const next = Math.max(1, Math.min(maxSeats, activeSeats + delta));
    setSeatsTotal(next);
    if (distanceKm > 0) {
      const est = estimateFuelSplit(distanceKm, effectiveVehicle, next);
      setCostPerSeatInr(est.perSeatCostInr);
    }
  }

  async function handlePublish(e: FormEvent): Promise<void> {
    e.preventDefault();
    if (!origin || !dest) {
      setError("Set both pickup and drop-off points first.");
      return;
    }
    if (!user) {
      router.push("/login?next=/offer");
      return;
    }

    setSubmitting(true);
    setError(null);
    try {
      const fallbackDist = roundKm(
        Math.max(0.5, haversineKm(origin, dest) * 1.22)
      );
      const submitPolyline: LatLng[] =
        activeRoute && activeRoute.polyline.length >= 2
          ? activeRoute.polyline
          : [
              { lat: origin.lat, lng: origin.lng },
              { lat: dest.lat, lng: dest.lng },
            ];
      const submitDistanceKm =
        activeRoute && activeRoute.distanceKm > 0
          ? activeRoute.distanceKm
          : fallbackDist;
      const submitDurationMin =
        activeRoute && activeRoute.estimatedDurationMin > 0
          ? activeRoute.estimatedDurationMin
          : estimateTravelDurationMin(submitDistanceKm, 24);

      const res = await fetch("/api/rides", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          originLabel: origin.label,
          originLat: origin.lat,
          originLng: origin.lng,
          destLabel: dest.label,
          destLat: dest.lat,
          destLng: dest.lng,
          polyline: submitPolyline,
          distanceKm: submitDistanceKm,
          estimatedDurationMin: submitDurationMin,
          departureTime: new Date(departureLocal).toISOString(),
          seatsTotal: activeSeats,
          costPerSeatInr,
          womenOnly: user.gender === "FEMALE" ? womenOnly : false,
          notes: notes.trim() || undefined,
        }),
      });
      const data = (await res.json()) as {
        ride?: { id: string };
        error?: string;
      };
      if (!res.ok || !data.ride) {
        setError(data.error ?? "Unable to publish ride.");
        void hapticNotify("error");
        return;
      }

      void hapticNotify("success");
      setShowConfetti(true);
      setTimeout(() => {
        router.push(`/rides/${data.ride!.id}`);
      }, 650);
    } catch {
      setError("Network error while publishing ride.");
      void hapticNotify("error");
    } finally {
      setSubmitting(false);
    }
  }

  const fuelEstimate =
    distanceKm > 0
      ? estimateFuelSplit(distanceKm, effectiveVehicle, activeSeats)
      : null;

  const showRouteStrip = Boolean(origin && dest && (routing || routeOptions.length > 0));
  const collapsedHeightPx =
    (user?.gender === "FEMALE" ? 396 : 340) + (showRouteStrip ? 56 : 0);
  const bottomPaddingPx =
    detent === "collapsed" ? collapsedHeightPx + 68 : 490;

  const liveGpsDot = useMemo(
    () =>
      liveLoc
        ? { lat: liveLoc.lat, lng: liveLoc.lng, label: liveLoc.label }
        : null,
    [liveLoc]
  );

  return (
    <div className="relative h-[100dvh] w-full overflow-hidden bg-[var(--bg-surface)]">
      <ConfettiBurst active={showConfetti} />

      {/* Top Monochrome Map Canvas with Solid Route Line + Alternate Grey Routes */}
      <RideMap
        origin={origin}
        dest={dest}
        gpsDot={liveGpsDot}
        polyline={polyline}
        alternatePolylines={alternatePolylines}
        onMapClick={(coords) => void handleMapClick(coords)}
        onGpsLocate={(loc) => {
          setOrigin({ label: loc.label, lat: loc.lat, lng: loc.lng });
          setPickMode("DEST");
        }}
        bottomPaddingPx={bottomPaddingPx}
        topPaddingPx={72}
        frameClassName=""
        heightClassName="h-full"
      />

      {/* Overlapping Bottom Sheet: Offer Ride Form */}
      <BottomSheet
        detent={detent}
        onDetentChange={setDetent}
        collapsedHeightPx={collapsedHeightPx}
        expandedHeightVh={78}
        bottomOffsetPx={0}
      >
        <form onSubmit={handlePublish} className="flex flex-col gap-3">
          {error && (
            <div className="flex items-start gap-2 rounded-[12px] border border-[var(--sos-red)]/30 bg-[var(--sos-red-soft)] p-3 text-xs font-semibold text-[var(--sos-red-text)]">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          {/* Pickup & Dropoff Inputs */}
          <div className="flex flex-col gap-2">
            <LocationAutocomplete
              placeholder="Pickup location (tap map or GPS)"
              value={origin}
              onChange={(loc) => {
                setOrigin(loc);
                if (!loc) {
                  setRouteOptions([]);
                  setSelectedRouteId(null);
                  setIsFallbackRoute(false);
                } else if (!dest) {
                  setPickMode("DEST");
                }
              }}
              dotColor="circle"
              allowCurrentLocation
              inlineGpsPill={!origin}
              compact
            />

            <LocationAutocomplete
              placeholder="Dropoff destination"
              value={dest}
              onChange={(loc) => {
                setDest(loc);
                if (!loc) {
                  setRouteOptions([]);
                  setSelectedRouteId(null);
                  setIsFallbackRoute(false);
                }
              }}
              dotColor="ink"
              compact
            />
          </div>

          {/* Google-Maps-Style Multi-Route Selector Chips */}
          {showRouteStrip && (
            <div className="space-y-1.5">
              {isFallbackRoute && !routing && (
                <div className="flex items-center gap-1.5 rounded-[10px] border border-[var(--border-subtle)] bg-[var(--bg-subtle)] px-2.5 py-1.5 text-[11px] font-medium text-[var(--text-muted)]">
                  <AlertCircle className="h-3.5 w-3.5 shrink-0 text-[var(--sos-red)]" />
                  <span>
                    Road routing busy — showing estimated straight-line fallback
                  </span>
                </div>
              )}
              <div className="no-scrollbar flex items-center gap-2 overflow-x-auto pb-0.5">
                {routing ? (
                  <div className="inline-flex min-h-[44px] items-center gap-2 rounded-[14px] border border-[var(--border-subtle)] bg-[var(--bg-subtle)] px-3 text-xs font-medium text-[var(--text-muted)]">
                    <Loader2 className="h-3.5 w-3.5 animate-spin text-[var(--primary)]" />
                    <span>Finding best Bengaluru routes…</span>
                  </div>
                ) : (
                  routeOptions.map((opt) => {
                    const isSelected = opt.id === activeRoute?.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => handleSelectRoute(opt)}
                        aria-pressed={isSelected}
                        className={`btn-press flex min-h-[44px] shrink-0 flex-col items-start justify-center rounded-[14px] border px-3 py-1.5 text-left transition-colors ${
                          isSelected
                            ? "border-[var(--primary)] bg-[var(--primary)] text-[var(--on-primary)]"
                            : "border-[var(--border-subtle)] bg-[var(--bg-subtle)] text-[var(--text-ink)] hover:bg-[var(--bg-surface)]"
                        }`}
                      >
                        <span className="flex max-w-[185px] items-center gap-1 truncate text-[11px] font-semibold">
                          <Route className="h-3 w-3 shrink-0 opacity-80" />
                          <span className="truncate">{opt.label}</span>
                        </span>
                        <span
                          className={`font-mono text-[11px] font-semibold tabular-nums ${
                            isSelected
                              ? "opacity-90"
                              : "text-[var(--text-muted)]"
                          }`}
                        >
                          {opt.distanceKm.toFixed(1)} km · ~
                          {opt.estimatedDurationMin} min
                        </span>
                      </button>
                    );
                  })
                )}
              </div>
            </div>
          )}

          {/* Time, Seats, and ₹ Split Row */}
          <div className="grid grid-cols-3 gap-2">
            {/* Leave At */}
            <button
              type="button"
              onClick={() => {
                void hapticImpact("light");
                setTimePickerOpen((o) => !o);
                setDetent("expanded");
              }}
              className="btn-press flex flex-col gap-1 rounded-[16px] border border-[var(--border-subtle)] bg-[var(--bg-subtle)] p-3 text-left"
            >
              <span className="text-[11px] font-semibold tracking-[0.02em] text-[var(--text-muted)]">
                Leave at
              </span>
              <span className="font-mono text-[14px] font-semibold tabular-nums text-[var(--text-ink)]">
                {formatClockLabel(departureLocal)}
              </span>
            </button>

            {/* Seats Stepper */}
            <div className="flex flex-col gap-1 rounded-[16px] border border-[var(--border-subtle)] bg-[var(--bg-subtle)] p-3">
              <span className="text-[11px] font-semibold tracking-[0.02em] text-[var(--text-muted)]">
                Seats
              </span>
              <div className="flex items-center justify-between">
                <button
                  type="button"
                  onClick={() => updateSeats(-1)}
                  disabled={activeSeats <= 1}
                  aria-label="Decrease seats"
                  className="btn-press inline-flex h-6 w-6 items-center justify-center rounded-full border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-ink)] disabled:opacity-35"
                >
                  <Minus className="h-3.5 w-3.5" />
                </button>
                <span className="font-mono text-[14px] font-semibold tabular-nums text-[var(--text-ink)]">
                  {activeSeats}
                </span>
                <button
                  type="button"
                  onClick={() => updateSeats(1)}
                  disabled={activeSeats >= maxSeats}
                  aria-label="Increase seats"
                  className="btn-press inline-flex h-6 w-6 items-center justify-center rounded-full border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-ink)] disabled:opacity-35"
                >
                  <Plus className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>

            {/* ₹ Fuel Split */}
            <label className="flex flex-col gap-1 rounded-[16px] border border-[var(--border-subtle)] bg-[var(--bg-subtle)] p-3">
              <span className="text-[11px] font-semibold tracking-[0.02em] text-[var(--text-muted)]">
                Split / seat
              </span>
              <div className="flex items-center font-mono text-[14px] font-semibold tabular-nums text-[var(--text-ink)]">
                <span>₹</span>
                <input
                  type="number"
                  min={0}
                  max={500}
                  required
                  aria-label="Fuel split per seat in rupees"
                  value={costPerSeatInr}
                  onChange={(e) => setCostPerSeatInr(Number(e.target.value))}
                  className="w-full min-w-0 border-0 bg-transparent p-0 font-mono text-[14px] font-semibold tabular-nums text-[var(--text-ink)] focus:ring-0"
                />
              </div>
            </label>
          </div>

          {/* Expandable Exact Departure Picker */}
          {timePickerOpen && (
            <div className="animate-fade-up space-y-1.5 rounded-[16px] border border-[var(--border-subtle)] bg-[var(--bg-subtle)] p-3">
              <label className="block text-[11px] font-semibold text-[var(--text-muted)]">
                Exact departure date &amp; time
              </label>
              <input
                type="datetime-local"
                required
                value={departureLocal}
                onChange={(e) => setDepartureLocal(e.target.value)}
                className="min-h-[44px] w-full rounded-[12px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 text-base font-medium text-[var(--text-ink)]"
              />
            </div>
          )}

          {/* Women-Only Toggle Row (Strictly rendered for FEMALE users; enforced server-side) */}
          {user?.gender === "FEMALE" && (
            <div className="flex min-h-[48px] items-center justify-between gap-3 rounded-[16px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2.5">
              <div className="flex items-center gap-2.5 min-w-0">
                <Shield
                  className="h-[18px] w-[18px] shrink-0 text-[var(--primary)]"
                  aria-hidden="true"
                />
                <div className="flex min-w-0 flex-col">
                  <span className="text-[12px] font-semibold text-[var(--text-ink)]">
                    Women-Only Co-riders
                  </span>
                  <span className="truncate text-[11px] font-medium text-[var(--text-muted)]">
                    Visible only to verified female students
                  </span>
                </div>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={womenOnly}
                aria-label="Toggle Women-Only co-riders"
                onClick={() => {
                  void hapticImpact("light");
                  setWomenOnly((w) => !w);
                }}
                className={`flex h-7 w-12 shrink-0 items-center rounded-full p-1 transition-colors ${
                  womenOnly
                    ? "justify-end bg-[var(--primary)]"
                    : "justify-start bg-[var(--border-subtle)]"
                }`}
              >
                <span className="h-5 w-5 rounded-full bg-[var(--bg-surface)] shadow-sm" />
              </button>
            </div>
          )}

          {/* Full-Width Solid Black "Publish Ride" CTA */}
          <button
            type="submit"
            disabled={submitting || !origin || !dest}
            className="btn-press inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-full bg-[var(--primary)] px-5 py-3 text-[14px] font-semibold text-[var(--on-primary)] hover:opacity-90 disabled:opacity-45"
          >
            {submitting && <Loader2 className="h-4 w-4 animate-spin" />}
            <span>{submitting ? "Publishing…" : "Publish Ride"}</span>
          </button>

          {/* Extra Route Metadata & Pickup Note (visible cleanly when dragged up) */}
          <div className="space-y-3 border-t border-[var(--border-subtle)] pt-3">
            {routing ? (
              <div className="flex items-center gap-2 text-xs font-medium text-[var(--text-muted)]">
                <Loader2 className="h-3.5 w-3.5 animate-spin text-[var(--primary)]" />
                Calculating Bengaluru road route…
              </div>
            ) : (
              distanceKm > 0 && (
                <div className="flex items-center justify-between rounded-[12px] bg-[var(--bg-subtle)] px-3 py-2 text-xs">
                  <span className="font-mono font-semibold tabular-nums text-[var(--text-ink)]">
                    {distanceKm.toFixed(1)} km · ~{estimatedDurationMin} min
                  </span>
                  {fuelEstimate && (
                    <button
                      type="button"
                      onClick={() =>
                        setCostPerSeatInr(fuelEstimate.perSeatCostInr)
                      }
                      className="font-mono text-[11px] font-semibold tabular-nums text-[var(--text-muted)] underline"
                    >
                      Est. {formatInr(fuelEstimate.perSeatCostInr)}/seat
                    </button>
                  )}
                </div>
              )
            )}

            <div className="grid grid-cols-2 gap-1 rounded-full border border-[var(--border-subtle)] bg-[var(--bg-subtle)] p-1">
              <button
                type="button"
                onClick={() => setPickMode("ORIGIN")}
                className={`min-h-[36px] rounded-full text-[12px] font-semibold transition-colors ${
                  pickMode === "ORIGIN"
                    ? "bg-[var(--primary)] text-[var(--on-primary)]"
                    : "text-[var(--text-muted)]"
                }`}
              >
                Tap Map: Pickup
              </button>
              <button
                type="button"
                onClick={() => setPickMode("DEST")}
                className={`min-h-[36px] rounded-full text-[12px] font-semibold transition-colors ${
                  pickMode === "DEST"
                    ? "bg-[var(--primary)] text-[var(--on-primary)]"
                    : "text-[var(--text-muted)]"
                }`}
              >
                Tap Map: Drop-off
              </button>
            </div>

            <input
              type="text"
              maxLength={140}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Optional pickup note (e.g., RVCE Main Gate bus bay)"
              className="min-h-[44px] w-full rounded-[16px] border border-[var(--border-subtle)] bg-[var(--bg-subtle)] px-3.5 text-base text-[var(--text-ink)] placeholder:text-[var(--text-muted)]"
            />
          </div>
        </form>
      </BottomSheet>
    </div>
  );
}

export function OfferRideFlow() {
  return (
    <Suspense
      fallback={
        <div className="flex h-[100dvh] items-center justify-center text-sm font-medium text-[var(--text-muted)]">
          Loading map…
        </div>
      }
    >
      <OfferRideFlowInner />
    </Suspense>
  );
}
