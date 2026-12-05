"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import {
  Suspense,
  useCallback,
  useEffect,
  useState,
  type FormEvent,
} from "react";
import {
  ArrowUpDown,
  BadgeCheck,
  Car,
  Clock,
  Search,
  Shield,
  SlidersHorizontal,
  Sparkles,
  Star,
  X,
} from "lucide-react";
import {
  LocationAutocomplete,
  type SelectedLocation,
} from "@/components/map/LocationAutocomplete";
import { formatInr } from "@/lib/cost";
import { getInitials, shortPlace } from "@/lib/format";

interface MatchedRideItem {
  matchScore: number;
  pickupDistKm: number | null;
  destDistKm: number | null;
  timeDeltaMin: number | null;
  ride: {
    id: string;
    originLabel: string;
    destLabel: string;
    distanceKm: number;
    estimatedDurationMin: number;
    departureTime: string;
    seatsTotal: number;
    seatsAvailable: number;
    costPerSeatInr: number;
    womenOnly: boolean;
    status: string;
    notes: string | null;
    driver: {
      id: string;
      fullName: string;
      idVerificationStatus: "NONE" | "PENDING" | "APPROVED" | "REJECTED";
      vehicleType: "TWO_WHEELER" | "CAR" | "NONE";
      vehicleModel: string | null;
      avgRating: number;
      totalRatings: number;
    };
  };
}

const WINDOW_OPTIONS = [
  { value: 30, label: "±30m" },
  { value: 60, label: "±1h" },
  { value: 120, label: "±2h" },
  { value: 360, label: "±6h" },
] as const;

function formatVehicleTag(
  model: string | null,
  vehicleType: "TWO_WHEELER" | "CAR" | "NONE"
): string {
  if (!model || !model.trim()) {
    return vehicleType === "TWO_WHEELER" ? "Two-wheeler" : "Car";
  }
  const colorMatch = /\(([^)]+)\)/.exec(model);
  const baseRaw = model
    .replace(/\([^)]*\)/g, "")
    .replace(
      /^(Maruti Suzuki|Maruti|Honda|Hyundai|Tata|Mahindra|Toyota|Kia|Bajaj|TVS|Suzuki|Royal Enfield)\s+/i,
      ""
    )
    .trim();
  const base = baseRaw || model.trim();
  const color = colorMatch?.[1]?.trim();

  if (color && `${base} · ${color}`.length <= 16) {
    return `${base} · ${color}`;
  }
  return base.length > 16 ? base.slice(0, 16).trim() : base;
}

function parseLocParam(
  label: string | null,
  latStr: string | null,
  lngStr: string | null
): SelectedLocation | null {
  if (!label || !latStr || !lngStr) return null;
  const lat = Number(latStr);
  const lng = Number(lngStr);
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
  return { label, lat, lng };
}

interface MatchSearchParams {
  origin: SelectedLocation | null;
  dest: SelectedLocation | null;
  departureLocal: string;
  windowMinutes: number;
  maxPickupRadiusKm: number;
  womenOnly: boolean;
}

interface MatchSearchResponse {
  matches?: MatchedRideItem[];
  womenOnlyEligible?: boolean;
  error?: string;
}

async function fetchMatchesPayload(
  params: MatchSearchParams,
  signal?: AbortSignal
): Promise<{ ok: boolean; data: MatchSearchResponse }> {
  const res = await fetch("/api/rides/match", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    signal,
    body: JSON.stringify({
      origin: params.origin
        ? { lat: params.origin.lat, lng: params.origin.lng }
        : undefined,
      dest: params.dest
        ? { lat: params.dest.lat, lng: params.dest.lng }
        : undefined,
      departureTime: params.departureLocal
        ? new Date(params.departureLocal).toISOString()
        : undefined,
      windowMinutes: params.windowMinutes,
      maxPickupRadiusKm: params.maxPickupRadiusKm,
      womenOnly: params.womenOnly,
    }),
  });
  const data = (await res.json()) as MatchSearchResponse;
  return { ok: res.ok, data };
}

function FindRideContent() {
  const searchParams = useSearchParams();
  const [origin, setOrigin] = useState<SelectedLocation | null>(() =>
    parseLocParam(
      searchParams.get("fromLabel"),
      searchParams.get("fromLat"),
      searchParams.get("fromLng")
    )
  );
  const [dest, setDest] = useState<SelectedLocation | null>(() =>
    parseLocParam(
      searchParams.get("toLabel"),
      searchParams.get("toLat"),
      searchParams.get("toLng")
    )
  );
  const [departureLocal, setDepartureLocal] = useState("");
  const [windowMinutes, setWindowMinutes] = useState(60);
  const [maxPickupRadiusKm, setMaxPickupRadiusKm] = useState(5);
  const [womenOnly, setWomenOnly] = useState(false);

  const [swappedCount, setSwappedCount] = useState(0);
  const [filtersOpen, setFiltersOpen] = useState(false);

  const [womenOnlyEligible, setWomenOnlyEligible] = useState(false);
  const [matches, setMatches] = useState<MatchedRideItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const hasRouteFilter = Boolean(origin || dest || departureLocal);
  const activeFilterCount =
    (windowMinutes !== 60 ? 1 : 0) +
    (maxPickupRadiusKm !== 5 ? 1 : 0) +
    (womenOnly ? 1 : 0);

  const applyManualSearch = useCallback(async () => {
    setLoading(true);
    try {
      const { ok, data } = await fetchMatchesPayload({
        origin,
        dest,
        departureLocal,
        windowMinutes,
        maxPickupRadiusKm,
        womenOnly,
      });
      if (!ok) {
        setError(data.error ?? "Search failed");
        return;
      }
      setError(null);
      setMatches(data.matches ?? []);
      setWomenOnlyEligible(Boolean(data.womenOnlyEligible));
    } catch {
      setError("Network error while searching rides.");
    } finally {
      setLoading(false);
    }
  }, [origin, dest, departureLocal, windowMinutes, maxPickupRadiusKm, womenOnly]);

  useEffect(() => {
    const controller = new AbortController();
    async function loadInitialMatches(): Promise<void> {
      try {
        const { ok, data } = await fetchMatchesPayload(
          {
            origin,
            dest,
            departureLocal,
            windowMinutes,
            maxPickupRadiusKm,
            womenOnly,
          },
          controller.signal
        );
        if (controller.signal.aborted) return;
        if (!ok) {
          setError(data.error ?? "Search failed");
          return;
        }
        setError(null);
        setMatches(data.matches ?? []);
        setWomenOnlyEligible(Boolean(data.womenOnlyEligible));
      } catch (err: unknown) {
        if (err instanceof DOMException && err.name === "AbortError") return;
        setError("Network error while searching rides.");
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    }
    void loadInitialMatches();
    return () => controller.abort();
  }, [origin, dest, departureLocal, windowMinutes, maxPickupRadiusKm, womenOnly]);

  function handleSwap(): void {
    const prev = origin;
    setOrigin(dest);
    setDest(prev);
    setSwappedCount((c) => c + 1);
  }

  function handleSubmit(e: FormEvent): void {
    e.preventDefault();
    void applyManualSearch();
  }

  return (
    <div className="space-y-4">
      <div className="flex items-end justify-between gap-2">
        <div>
          <h1 className="text-2xl font-extrabold tracking-[-0.03em]">
            Find a Ride
          </h1>
          <p className="text-xs text-[var(--text-muted)]">
            Peer student rides ranked by route &amp; pickup proximity.
          </p>
        </div>
        {hasRouteFilter && (
          <button
            type="button"
            onClick={() => {
              setOrigin(null);
              setDest(null);
              setDepartureLocal("");
              setWomenOnly(false);
            }}
            className="btn-press inline-flex min-h-[34px] items-center gap-1 rounded-full border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 text-[11px] font-bold text-[var(--text-muted)] shrink-0"
          >
            <X className="h-3.5 w-3.5" />
            Clear
          </button>
        )}
      </div>

      {/* Connected Mobile Search Bar */}
      <form
        onSubmit={handleSubmit}
        className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3 space-y-2.5 shadow-xs"
      >
        <div className="relative space-y-2 pr-11">
          <div className="relative focus-within:z-30">
            <LocationAutocomplete
              placeholder="Pickup stop…"
              value={origin}
              onChange={setOrigin}
              compact
              dotColor="orange"
            />
          </div>
          <div className="relative focus-within:z-30">
            <LocationAutocomplete
              placeholder="Drop-off stop…"
              value={dest}
              onChange={setDest}
              compact
              dotColor="ink"
            />
          </div>

          <button
            type="button"
            onClick={handleSwap}
            aria-label="Swap pickup and destination"
            className="btn-press absolute right-0 top-1/2 -translate-y-1/2 flex h-9 w-9 items-center justify-center rounded-full border border-[var(--border-subtle)] bg-[var(--bg-subtle)] text-[var(--text-ink)]"
          >
            <ArrowUpDown
              className="h-4 w-4 transition-transform duration-300 ease-out"
              style={{ transform: `rotate(${swappedCount * 180}deg)` }}
            />
          </button>
        </div>

        <div className="flex items-center gap-2">
          <input
            type="datetime-local"
            aria-label="Preferred departure time"
            value={departureLocal}
            onChange={(e) => setDepartureLocal(e.target.value)}
            className="min-w-0 flex-1 min-h-[44px] rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-subtle)]/55 px-3 py-2 font-mono text-base font-medium text-[var(--text-ink)] outline-none focus:border-[var(--accent-signal)]"
          />

          <button
            type="button"
            onClick={() => setFiltersOpen(true)}
            aria-label="Open ride filters"
            className={`btn-press relative inline-flex h-[44px] shrink-0 items-center justify-center gap-1.5 rounded-xl border px-3 text-xs font-bold ${
              activeFilterCount > 0
                ? "border-[var(--accent-signal)] bg-[var(--accent-signal)]/10 text-[var(--accent-signal)]"
                : "border-[var(--border-subtle)] bg-[var(--bg-subtle)] text-[var(--text-ink)]"
            }`}
          >
            <SlidersHorizontal className="h-4 w-4" />
            Filters
            {activeFilterCount > 0 && (
              <span className="flex h-4 min-w-4 items-center justify-center rounded-full bg-[var(--accent-signal)] px-1 text-[10px] font-bold text-white">
                {activeFilterCount}
              </span>
            )}
          </button>

          <button
            type="submit"
            aria-label="Search rides"
            className="btn-press inline-flex h-[44px] shrink-0 items-center justify-center gap-1.5 rounded-xl bg-[var(--accent-signal)] px-3.5 text-xs font-bold text-white active:bg-[var(--accent-signal-hover)]"
          >
            <Search className="h-4 w-4" />
            Go
          </button>
        </div>
      </form>

      {/* Slide-Up Mobile Filter Sheet */}
      {filtersOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Ride filter preferences"
          className="fixed inset-0 z-50 mx-auto max-w-[430px] flex flex-col justify-end bg-black/45 backdrop-blur-[2px]"
        >
          <button
            type="button"
            aria-label="Dismiss filters"
            onClick={() => setFiltersOpen(false)}
            className="flex-1 w-full cursor-default"
          />
          <div className="sheet-enter rounded-t-[24px] border-t border-[var(--border-subtle)] bg-[var(--bg-surface)] px-4 pt-2.5 pb-[calc(1.25rem+env(safe-area-inset-bottom,0px))] shadow-2xl space-y-5">
            <div className="flex justify-center">
              <span className="h-1 w-10 rounded-full bg-[var(--border-subtle)]" />
            </div>

            <div className="flex items-center justify-between">
              <h2 className="text-base font-extrabold tracking-tight">
                Ride Preferences
              </h2>
              <div className="flex items-center gap-3">
                {activeFilterCount > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      setWindowMinutes(60);
                      setMaxPickupRadiusKm(5);
                      setWomenOnly(false);
                    }}
                    className="text-xs font-bold text-[var(--accent-signal)]"
                  >
                    Reset
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setFiltersOpen(false)}
                  aria-label="Close filters"
                  className="flex h-8 w-8 items-center justify-center rounded-full bg-[var(--bg-subtle)] text-[var(--text-ink)]"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>

            <div className="space-y-2">
              <p className="text-xs font-bold uppercase tracking-wider text-[var(--text-muted)]">
                Departure Flexibility
              </p>
              <div className="grid grid-cols-4 gap-2">
                {WINDOW_OPTIONS.map((opt) => {
                  const selected = windowMinutes === opt.value;
                  return (
                    <button
                      key={opt.value}
                      type="button"
                      onClick={() => setWindowMinutes(opt.value)}
                      className={`btn-press min-h-[44px] rounded-xl border font-mono text-xs font-bold ${
                        selected
                          ? "pill-settle border-[var(--accent-signal)] bg-[var(--accent-signal)] text-white"
                          : "border-[var(--border-subtle)] bg-[var(--bg-subtle)] text-[var(--text-ink)]"
                      }`}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between text-xs">
                <span className="font-bold uppercase tracking-wider text-[var(--text-muted)]">
                  Max Pickup Radius
                </span>
                <span className="font-mono text-sm font-extrabold text-[var(--accent-signal)]">
                  {maxPickupRadiusKm} km
                </span>
              </div>
              <input
                type="range"
                min={1}
                max={15}
                step={0.5}
                value={maxPickupRadiusKm}
                onChange={(e) => setMaxPickupRadiusKm(Number(e.target.value))}
                className="w-full h-8 accent-[#FF5A26]"
              />
            </div>

            {womenOnlyEligible && (
              <label className="flex min-h-[52px] items-center justify-between rounded-2xl border border-rose-500/25 bg-rose-500/[0.06] px-4 py-3 cursor-pointer">
                <span className="flex items-center gap-2 text-sm font-bold text-rose-700 dark:text-rose-300">
                  <Shield className="h-4 w-4" />
                  Women-Only rides only
                </span>
                <input
                  type="checkbox"
                  checked={womenOnly}
                  onChange={(e) => setWomenOnly(e.target.checked)}
                  className="h-5 w-5 accent-rose-600"
                />
              </label>
            )}

            <button
              type="button"
              onClick={() => {
                setFiltersOpen(false);
                void applyManualSearch();
              }}
              className="btn-press flex w-full min-h-[48px] items-center justify-center rounded-xl bg-[var(--text-ink)] text-sm font-bold text-[var(--bg-surface)]"
            >
              Show {matches.length} Matching{" "}
              {matches.length === 1 ? "Ride" : "Rides"}
            </button>
          </div>
        </div>
      )}

      {error && (
        <div className="rounded-2xl border border-rose-500/30 bg-rose-500/10 p-3.5 text-xs font-medium text-rose-700 dark:text-rose-300">
          {error}
        </div>
      )}

      {loading ? (
        <div className="space-y-3.5">
          {[0, 1, 2].map((i) => (
            <div
              key={i}
              className="h-48 animate-pulse rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)]"
            />
          ))}
        </div>
      ) : matches.length === 0 ? (
        <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-8 text-center space-y-2.5">
          <p className="text-base font-bold">No open seats match this route</p>
          <p className="text-xs leading-relaxed text-[var(--text-muted)]">
            Try widening pickup distance in Filters, clearing departure time, or{" "}
            <Link
              href="/offer"
              className="font-bold text-[var(--accent-signal)] underline"
            >
              offering your own ride
            </Link>
            .
          </p>
        </div>
      ) : (
        <div className="space-y-3.5">
          {matches.map(({ ride, pickupDistKm, timeDeltaMin }, idx) => {
            const seatsTaken = Math.max(0, ride.seatsTotal - ride.seatsAvailable);
            const autoSavings = Math.max(
              0,
              Math.round(ride.distanceKm * 15) - ride.costPerSeatInr
            );
            const proximityBadge = hasRouteFilter
              ? pickupDistKm !== null && pickupDistKm <= 0.6
                ? "Direct route"
                : pickupDistKm !== null
                ? `${pickupDistKm} km pickup`
                : timeDeltaMin !== null
                ? `${timeDeltaMin}m flex`
                : "Route match"
              : `${ride.seatsAvailable} ${
                  ride.seatsAvailable === 1 ? "seat" : "seats"
                } left`;

            return (
              <Link
                key={ride.id}
                href={`/rides/${ride.id}`}
                style={{ animationDelay: `${idx * 40}ms` }}
                className="card-enter card-lift group block rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] overflow-hidden"
              >
                <div className="p-4 flex items-start justify-between gap-3">
                  <div className="min-w-0 flex-1 space-y-2.5">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span
                        className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                          hasRouteFilter
                            ? "bg-[var(--accent-signal)]/12 text-[var(--accent-signal)]"
                            : "bg-[var(--verified-green)]/12 text-[var(--verified-green)]"
                        }`}
                      >
                        {proximityBadge}
                      </span>
                      {autoSavings > 20 && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/12 px-2 py-0.5 text-[11px] font-bold text-amber-800 dark:text-amber-300">
                          <Sparkles className="h-3 w-3" />
                          Save ~₹{autoSavings}
                        </span>
                      )}
                      {ride.womenOnly && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-rose-500/12 px-2 py-0.5 text-[11px] font-bold text-rose-600 dark:text-rose-300">
                          <Shield className="h-3 w-3" />
                          Women-Only
                        </span>
                      )}
                    </div>

                    <div className="relative pl-4 space-y-1.5">
                      <span className="absolute left-[4px] top-2.5 bottom-2.5 border-l-2 border-dotted border-[var(--border-subtle)]" />
                      <span
                        aria-hidden="true"
                        className="route-glide-dot pointer-events-none absolute left-[1px] top-2 h-2 w-2 rounded-full bg-[var(--accent-signal)] shadow-[0_0_8px_#FF5A26]"
                      />

                      <div className="relative">
                        <span className="absolute -left-4 top-1.5 h-2.5 w-2.5 rounded-full bg-[var(--accent-signal)] ring-4 ring-[var(--bg-surface)]" />
                        <p className="text-sm font-bold text-[var(--text-ink)] truncate">
                          {shortPlace(ride.originLabel)}
                        </p>
                      </div>

                      <p className="font-mono text-[11px] font-medium text-[var(--text-muted)]">
                        {ride.distanceKm} km · {ride.estimatedDurationMin} min
                      </p>

                      <div className="relative">
                        <span className="absolute -left-4 top-1.5 h-2.5 w-2.5 rounded-full bg-[var(--text-ink)] ring-4 ring-[var(--bg-surface)]" />
                        <p className="text-sm font-bold text-[var(--text-ink)] truncate">
                          {shortPlace(ride.destLabel)}
                        </p>
                      </div>
                    </div>
                  </div>

                  <div className="shrink-0 text-right space-y-2">
                    <div>
                      <p className="font-mono text-xl font-extrabold tracking-tight text-[var(--text-ink)]">
                        {formatInr(ride.costPerSeatInr)}
                      </p>
                      <p className="text-[10px] text-[var(--text-muted)]">
                        per seat
                      </p>
                    </div>

                    <div
                      className="flex items-center justify-end gap-1"
                      title={`${ride.seatsAvailable} of ${ride.seatsTotal} seats available`}
                    >
                      {Array.from({ length: ride.seatsTotal }).map((_, i) => {
                        const isOpen = i < ride.seatsAvailable;
                        return (
                          <span
                            key={i}
                            className={`h-2.5 w-2.5 rounded-full ${
                              isOpen
                                ? "bg-[var(--accent-signal)]"
                                : "border border-[var(--border-subtle)] bg-[var(--bg-subtle)]"
                            }`}
                          />
                        );
                      })}
                      <span className="sr-only">
                        {ride.seatsAvailable} open, {seatsTaken} taken
                      </span>
                    </div>

                    <p className="inline-flex items-center gap-1 font-mono text-[11px] font-medium text-[var(--text-muted)]">
                      <Clock className="h-3 w-3" />
                      {new Date(ride.departureTime).toLocaleString("en-IN", {
                        day: "numeric",
                        month: "short",
                        hour: "2-digit",
                        minute: "2-digit",
                      })}
                    </p>
                  </div>
                </div>

                {/* Ticket Tear-Line */}
                <div className="relative flex items-center">
                  <span
                    aria-hidden="true"
                    className="absolute -left-3 h-6 w-6 rounded-full border border-[var(--border-subtle)] bg-[var(--bg-canvas)] z-10"
                  />
                  <div className="w-full border-t border-dashed border-[var(--border-subtle)]" />
                  <span
                    aria-hidden="true"
                    className="absolute -right-3 h-6 w-6 rounded-full border border-[var(--border-subtle)] bg-[var(--bg-canvas)] z-10"
                  />
                </div>

                <div className="flex items-center justify-between gap-2 bg-[var(--bg-subtle)]/55 px-4 py-2.5 text-xs">
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[var(--text-ink)] text-[10px] font-bold text-[var(--bg-surface)]">
                      {getInitials(ride.driver.fullName, "DR")}
                    </span>
                    <div className="min-w-0">
                      <p className="font-bold text-[var(--text-ink)] flex items-center gap-1 truncate">
                        <span className="truncate">{ride.driver.fullName}</span>
                        {ride.driver.idVerificationStatus === "APPROVED" && (
                          <BadgeCheck className="h-3.5 w-3.5 shrink-0 text-[var(--verified-green)]" />
                        )}
                      </p>
                      <p className="flex items-center gap-1 text-[11px] text-[var(--text-muted)]">
                        <Star className="h-3 w-3 fill-amber-400 text-amber-400" />
                        <span className="font-mono">
                          {ride.driver.totalRatings > 0
                            ? ride.driver.avgRating.toFixed(1)
                            : "New"}
                        </span>
                      </p>
                    </div>
                  </div>

                  <span className="inline-flex items-center gap-1 rounded-full border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 py-1 text-[11px] font-semibold text-[var(--text-ink)] shrink-0 whitespace-nowrap">
                    <Car className="h-3 w-3 shrink-0 text-[var(--accent-signal)]" />
                    {formatVehicleTag(
                      ride.driver.vehicleModel,
                      ride.driver.vehicleType
                    )}
                  </span>
                </div>
              </Link>
            );
          })}
        </div>
      )}
    </div>
  );
}

export default function FindRidePage() {
  return (
    <Suspense
      fallback={
        <div className="py-12 text-center text-sm text-[var(--text-muted)]">
          Loading campus rides…
        </div>
      }
    >
      <FindRideContent />
    </Suspense>
  );
}
