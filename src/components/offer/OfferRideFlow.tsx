"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState, type FormEvent } from "react";
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  ArrowUpDown,
  Clock,
  Fuel,
  Loader2,
  PlusCircle,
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
import type { LatLng } from "@/lib/geo";
import { hapticImpact, hapticNotify } from "@/lib/hapticsClient";
import { reverseGeocodeClient } from "@/lib/locationClient";
import { useCurrentUser } from "@/lib/useCurrentUser";

function defaultDepartureLocalValue(): string {
  const d = new Date(Date.now() + 90 * 60 * 1000);
  d.setMinutes(Math.ceil(d.getMinutes() / 15) * 15, 0, 0);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(
    d.getHours()
  )}:${pad(d.getMinutes())}`;
}

export function OfferRideFlow() {
  const router = useRouter();
  const { user } = useCurrentUser();

  const [step, setStep] = useState<1 | 2>(1);
  const [detent, setDetent] = useState<SheetDetent>("collapsed");
  const [pickMode, setPickMode] = useState<"ORIGIN" | "DEST">("ORIGIN");

  const [origin, setOrigin] = useState<SelectedLocation | null>(null);
  const [dest, setDest] = useState<SelectedLocation | null>(null);
  const [polyline, setPolyline] = useState<LatLng[]>([]);
  const [distanceKm, setDistanceKm] = useState(0);
  const [estimatedDurationMin, setEstimatedDurationMin] = useState(0);
  const [routing, setRouting] = useState(false);

  const [departureLocal, setDepartureLocal] = useState(
    defaultDepartureLocalValue
  );
  const [seatsTotal, setSeatsTotal] = useState(3);
  const [costPerSeatInr, setCostPerSeatInr] = useState(35);
  const [womenOnly, setWomenOnly] = useState(false);
  const [notes, setNotes] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [showConfetti, setShowConfetti] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const effectiveVehicle: CostVehicleType = user?.vehicleType ?? "CAR";
  const maxSeats = effectiveVehicle === "TWO_WHEELER" ? 1 : 4;
  const activeSeats = Math.min(seatsTotal, maxSeats);

  // Compute live OSRM road route when both origin & destination are set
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
          }),
        });
        if (!cancelled && res.ok) {
          const data = (await res.json()) as {
            polyline: LatLng[];
            distanceKm: number;
            estimatedDurationMin: number;
          };
          setPolyline(data.polyline);
          setDistanceKm(data.distanceKm);
          setEstimatedDurationMin(data.estimatedDurationMin);

          const split = estimateFuelSplit(
            data.distanceKm,
            effectiveVehicle,
            Math.min(seatsTotal, effectiveVehicle === "TWO_WHEELER" ? 1 : 4)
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
  }, [origin, dest, effectiveVehicle, seatsTotal]);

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

  function handleSwap(): void {
    void hapticImpact("light");
    const prev = origin;
    setOrigin(dest);
    setDest(prev);
  }

  function handleAdvanceStep(): void {
    if (!origin || !dest) {
      setError("Pick both your starting point and destination first.");
      return;
    }
    setError(null);
    void hapticImpact("medium");
    setStep(2);
    setDetent("expanded");
  }

  async function handlePublish(e: FormEvent): Promise<void> {
    e.preventDefault();
    if (!origin || !dest) {
      setError("Set both pickup and drop-off points first.");
      return;
    }
    if (!user) {
      router.push("/login");
      return;
    }

    setSubmitting(true);
    setError(null);
    try {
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

  const bottomPaddingPx = detent === "collapsed" ? 295 : 460;

  return (
    <div className="relative h-[100dvh] w-full overflow-hidden">
      <ConfettiBurst active={showConfetti} />

      {/* Full-Bleed MapLibre GL Canvas */}
      <RideMap
        origin={origin}
        dest={dest}
        polyline={polyline}
        onMapClick={(coords) => void handleMapClick(coords)}
        onGpsLocate={(loc) => {
          setOrigin({ label: loc.label, lat: loc.lat, lng: loc.lng });
          setPickMode("DEST");
        }}
        bottomPaddingPx={bottomPaddingPx}
        topPaddingPx={68}
        frameClassName=""
        heightClassName="h-full"
      />

      {/* 2-Detent Progressive Bottom Sheet */}
      <BottomSheet
        detent={detent}
        onDetentChange={setDetent}
        collapsedHeightPx={270}
        expandedHeightVh={76}
        bottomOffsetPx={0}
        header={
          <div className="flex items-center justify-between gap-2">
            <div>
              <h1 className="text-base font-extrabold tracking-tight text-[var(--text-ink)]">
                {step === 1 ? "Set your route" : "Seats & fuel split"}
              </h1>
              <p className="text-[11px] text-[var(--text-muted)]">
                {step === 1
                  ? `Tap map to pin ${pickMode === "ORIGIN" ? "start" : "drop-off"} or use GPS`
                  : distanceKm > 0
                  ? `${distanceKm.toFixed(1)} km · ~${estimatedDurationMin} min`
                  : "Fair peer-to-peer fuel cost sharing"}
              </p>
            </div>
            <span className="rounded-full bg-[var(--bg-subtle)] px-2.5 py-1 font-mono text-[11px] font-bold text-[var(--text-ink)]">
              {step} / 2
            </span>
          </div>
        }
      >
        {error && (
          <div className="mb-3 flex items-start gap-2 rounded-xl border border-rose-500/30 bg-rose-500/10 p-3 text-xs font-semibold text-rose-700 dark:text-rose-300">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {step === 1 ? (
          <div className="space-y-3 pt-1">
            {/* Map Pin Target Toggle */}
            <div className="grid grid-cols-2 gap-1.5 rounded-xl bg-[var(--bg-subtle)] p-1">
              <button
                type="button"
                onClick={() => setPickMode("ORIGIN")}
                className={`min-h-[36px] rounded-lg text-xs font-bold transition-colors ${
                  pickMode === "ORIGIN"
                    ? "bg-[var(--bg-surface)] text-[var(--text-ink)] shadow-2xs"
                    : "text-[var(--text-muted)]"
                }`}
              >
                Pin Start on Map
              </button>
              <button
                type="button"
                onClick={() => setPickMode("DEST")}
                className={`min-h-[36px] rounded-lg text-xs font-bold transition-colors ${
                  pickMode === "DEST"
                    ? "bg-[var(--bg-surface)] text-[var(--text-ink)] shadow-2xs"
                    : "text-[var(--text-muted)]"
                }`}
              >
                Pin Drop-off on Map
              </button>
            </div>

            <div className="flex items-center gap-2 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)]/60 p-3">
              <div className="min-w-0 flex-1 space-y-2.5">
                <LocationAutocomplete
                  placeholder="Start (Use GPS or campus stop)"
                  value={origin}
                  onChange={(loc) => {
                    setOrigin(loc);
                    if (loc && !dest) setPickMode("DEST");
                  }}
                  dotColor="orange"
                  allowCurrentLocation
                  compact
                />
                <LocationAutocomplete
                  placeholder="Destination (Campus, Metro, Hub)"
                  value={dest}
                  onChange={setDest}
                  dotColor="ink"
                  compact
                />
              </div>
              <button
                type="button"
                onClick={handleSwap}
                aria-label="Swap start and destination"
                className="btn-press flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-ink)]"
              >
                <ArrowUpDown className="h-4 w-4" />
              </button>
            </div>

            {routing ? (
              <div className="flex items-center gap-2 text-xs font-semibold text-[var(--text-muted)]">
                <Loader2 className="h-3.5 w-3.5 animate-spin text-[var(--accent-signal)]" />
                Calculating Bengaluru road route…
              </div>
            ) : (
              distanceKm > 0 && (
                <div className="flex items-center justify-between rounded-xl bg-[var(--bg-subtle)] px-3.5 py-2.5 text-xs">
                  <span className="font-mono font-bold tabular-nums text-[var(--text-ink)]">
                    {distanceKm.toFixed(1)} km · ~{estimatedDurationMin} min
                  </span>
                  {fuelEstimate && (
                    <span className="font-mono font-bold tabular-nums text-[var(--verified-green)]">
                      Est. {formatInr(fuelEstimate.perSeatCostInr)}/seat
                    </span>
                  )}
                </div>
              )
            )}

            <button
              type="button"
              onClick={handleAdvanceStep}
              disabled={!origin || !dest}
              className="btn-press flex min-h-[50px] w-full items-center justify-center gap-2 rounded-2xl bg-[var(--accent-signal)] px-4 text-sm font-extrabold text-white active:bg-[var(--accent-signal-hover)] disabled:opacity-45"
            >
              Continue to Seats &amp; Split
              <ArrowRight className="h-4 w-4" />
            </button>
          </div>
        ) : (
          <form onSubmit={handlePublish} className="space-y-4 pt-1">
            {/* Departure Time */}
            <div className="space-y-1.5">
              <label className="flex items-center gap-1.5 text-xs font-bold text-[var(--text-ink)]">
                <Clock className="h-3.5 w-3.5 text-[var(--accent-signal)]" />
                Departure time
              </label>
              <input
                type="datetime-local"
                required
                value={departureLocal}
                onChange={(e) => setDepartureLocal(e.target.value)}
                className="min-h-[46px] w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 text-base font-semibold text-[var(--text-ink)]"
              />
            </div>

            {/* Seats Selector */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-xs">
                <span className="font-bold text-[var(--text-ink)]">
                  Seats to share
                </span>
                <span className="text-[11px] text-[var(--text-muted)]">
                  {effectiveVehicle === "TWO_WHEELER" ? "Two-wheeler" : "Car"}
                </span>
              </div>
              <div className="grid grid-cols-4 gap-2">
                {[1, 2, 3, 4].map((count) => {
                  const disabled = count > maxSeats;
                  const active = activeSeats === count;
                  return (
                    <button
                      key={count}
                      type="button"
                      disabled={disabled}
                      onClick={() => {
                        void hapticImpact("light");
                        setSeatsTotal(count);
                        if (distanceKm > 0) {
                          const est = estimateFuelSplit(
                            distanceKm,
                            effectiveVehicle,
                            count
                          );
                          setCostPerSeatInr(est.perSeatCostInr);
                        }
                      }}
                      className={`btn-press min-h-[44px] rounded-xl font-mono text-sm font-extrabold disabled:opacity-30 ${
                        active
                          ? "bg-[var(--text-ink)] text-[var(--bg-surface)]"
                          : "border border-[var(--border-subtle)] bg-[var(--bg-canvas)] text-[var(--text-ink)]"
                      }`}
                    >
                      {count}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Fuel-Split Per Seat */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-xs">
                <label className="flex items-center gap-1.5 font-bold text-[var(--text-ink)]">
                  <Fuel className="h-3.5 w-3.5 text-[var(--accent-signal)]" />
                  Fuel split per seat (₹)
                </label>
                {fuelEstimate && (
                  <button
                    type="button"
                    onClick={() =>
                      setCostPerSeatInr(fuelEstimate.perSeatCostInr)
                    }
                    className="font-mono text-[11px] font-bold text-[var(--verified-green)]"
                  >
                    Suggested: {formatInr(fuelEstimate.perSeatCostInr)}
                  </button>
                )}
              </div>
              <input
                type="number"
                min={0}
                max={500}
                required
                value={costPerSeatInr}
                onChange={(e) => setCostPerSeatInr(Number(e.target.value))}
                className="min-h-[46px] w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 font-mono text-base font-extrabold tabular-nums text-[var(--text-ink)]"
              />
            </div>

            {/* Women-Only Toggle (server-enforced strictly for FEMALE drivers) */}
            {user?.gender === "FEMALE" && (
              <label className="flex min-h-[48px] cursor-pointer items-center justify-between gap-3 rounded-xl border border-fuchsia-500/25 bg-fuchsia-500/[0.06] px-3.5 py-2.5">
                <span className="flex items-center gap-2 text-xs font-bold text-fuchsia-800 dark:text-fuchsia-200">
                  <Shield className="h-4 w-4 text-fuchsia-600 dark:text-fuchsia-300" />
                  Women-Only Campus Ride
                </span>
                <input
                  type="checkbox"
                  checked={womenOnly}
                  onChange={(e) => setWomenOnly(e.target.checked)}
                  className="h-5 w-5 accent-fuchsia-600"
                />
              </label>
            )}

            {/* Optional Pickup Landmark Note */}
            <input
              type="text"
              maxLength={140}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Optional pickup note (e.g., Main Gate bus bay)"
              className="min-h-[44px] w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 text-base text-[var(--text-ink)] placeholder:text-[var(--text-muted)]/70"
            />

            <div className="flex items-center gap-2 pt-1">
              <button
                type="button"
                onClick={() => setStep(1)}
                className="btn-press flex min-h-[50px] w-12 shrink-0 items-center justify-center rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] text-[var(--text-ink)]"
                aria-label="Back to route step"
              >
                <ArrowLeft className="h-4 w-4" />
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="btn-press flex min-h-[50px] flex-1 items-center justify-center gap-2 rounded-2xl bg-[var(--accent-signal)] px-4 text-sm font-extrabold text-white active:bg-[var(--accent-signal-hover)] disabled:opacity-60"
              >
                {submitting ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <PlusCircle className="h-4 w-4" />
                )}
                {submitting ? "Publishing…" : "Publish Ride"}
              </button>
            </div>
          </form>
        )}
      </BottomSheet>
    </div>
  );
}
