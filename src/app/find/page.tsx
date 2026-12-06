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
  Clock,
  PlusCircle,
  Search,
  Shield,
  SlidersHorizontal,
  X,
} from "lucide-react";
import {
  RideMatchCard,
  type MatchedRideItem,
} from "@/components/find/RideMatchCard";
import {
  LocationAutocomplete,
  type SelectedLocation,
} from "@/components/map/LocationAutocomplete";
import { hapticImpact } from "@/lib/hapticsClient";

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

const WINDOW_OPTIONS = [
  { value: 30, label: "±30m" },
  { value: 60, label: "±1h" },
  { value: 120, label: "±2h" },
  { value: 360, label: "±6h" },
] as const;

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

function parseQueryLocation(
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

function FindRidesContent() {
  const searchParams = useSearchParams();
  const [origin, setOrigin] = useState<SelectedLocation | null>(() =>
    parseQueryLocation(searchParams, "from")
  );
  const [dest, setDest] = useState<SelectedLocation | null>(() =>
    parseQueryLocation(searchParams, "to")
  );
  const [departureLocal, setDepartureLocal] = useState("");
  const [windowMinutes, setWindowMinutes] = useState(120);
  const [maxPickupRadiusKm, setMaxPickupRadiusKm] = useState(8);
  const [womenOnly, setWomenOnly] = useState(false);
  const [womenOnlyEligible, setWomenOnlyEligible] = useState(false);
  const [filtersOpen, setFiltersOpen] = useState(false);

  const [matches, setMatches] = useState<MatchedRideItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const runSearch = useCallback(async (params: MatchSearchParams) => {
    setLoading(true);
    setError(null);
    try {
      const { ok, data } = await fetchMatchesPayload(params);
      if (!ok) {
        setError(data.error ?? "Unable to search rides right now.");
        setMatches([]);
      } else {
        setMatches(data.matches ?? []);
        setWomenOnlyEligible(Boolean(data.womenOnlyEligible));
      }
    } catch {
      setError("Network error while matching campus rides.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    let cancelled = false;
    async function initialFetch(): Promise<void> {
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
        if (cancelled) return;
        if (!ok) {
          setError(data.error ?? "Unable to load rides.");
        } else {
          setMatches(data.matches ?? []);
          setWomenOnlyEligible(Boolean(data.womenOnlyEligible));
        }
      } catch {
        if (!cancelled) setError("Network error while loading rides.");
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    void initialFetch();
    return () => {
      cancelled = true;
      controller.abort();
    };
    // Initial mount & explicit filter toggles
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [womenOnly]);

  function handleSubmit(e: FormEvent): void {
    e.preventDefault();
    void hapticImpact("light");
    void runSearch({
      origin,
      dest,
      departureLocal,
      windowMinutes,
      maxPickupRadiusKm,
      womenOnly,
    });
  }

  function handleSwap(): void {
    void hapticImpact("light");
    const prev = origin;
    setOrigin(dest);
    setDest(prev);
  }

  function handleClear(): void {
    setOrigin(null);
    setDest(null);
    setDepartureLocal("");
    setWindowMinutes(120);
    setMaxPickupRadiusKm(8);
    setWomenOnly(false);
    void runSearch({
      origin: null,
      dest: null,
      departureLocal: "",
      windowMinutes: 120,
      maxPickupRadiusKm: 8,
      womenOnly: false,
    });
  }

  const hasFilters = Boolean(origin || dest || departureLocal || womenOnly);

  return (
    <div className="space-y-4">
      {/* Compact Route Search Panel */}
      <form onSubmit={handleSubmit} className="space-y-2.5">
        <div className="flex items-center gap-2 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3">
          <div className="min-w-0 flex-1 space-y-2">
            <LocationAutocomplete
              placeholder="Pickup (GPS or stop)"
              value={origin}
              onChange={setOrigin}
              dotColor="orange"
              allowCurrentLocation
              compact
            />
            <LocationAutocomplete
              placeholder="Drop-off (Campus or hub)"
              value={dest}
              onChange={setDest}
              dotColor="ink"
              compact
            />
          </div>
          <button
            type="button"
            onClick={handleSwap}
            aria-label="Swap pickup and drop-off"
            className="btn-press flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-[var(--border-subtle)] bg-[var(--bg-canvas)] text-[var(--text-ink)]"
          >
            <ArrowUpDown className="h-4 w-4" />
          </button>
        </div>

        {/* Single-Row Quick Controls */}
        <div className="flex items-center gap-2">
          <button
            type="submit"
            disabled={loading}
            className="btn-press flex min-h-[44px] flex-1 items-center justify-center gap-2 rounded-xl bg-[var(--accent-signal)] px-4 text-sm font-extrabold text-white active:bg-[var(--accent-signal-hover)] disabled:opacity-60"
          >
            <Search className="h-4 w-4" />
            {loading ? "Matching…" : "Match Rides"}
          </button>

          {womenOnlyEligible && (
            <button
              type="button"
              onClick={() => {
                void hapticImpact("light");
                setWomenOnly((w) => !w);
              }}
              className={`btn-press inline-flex min-h-[44px] shrink-0 items-center gap-1.5 rounded-xl border px-3 text-xs font-bold ${
                womenOnly
                  ? "border-fuchsia-500 bg-fuchsia-500/12 text-fuchsia-700 dark:text-fuchsia-300"
                  : "border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-ink)]"
              }`}
            >
              <Shield className="h-3.5 w-3.5" />
              Women
            </button>
          )}

          <button
            type="button"
            onClick={() => setFiltersOpen((o) => !o)}
            aria-label="Toggle time and radius filters"
            className={`btn-press flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border ${
              filtersOpen
                ? "border-[var(--accent-signal)] bg-[var(--accent-signal)]/10 text-[var(--accent-signal)]"
                : "border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-ink)]"
            }`}
          >
            <SlidersHorizontal className="h-4 w-4" />
          </button>
        </div>

        {/* Collapsible Time & Radius Drawer */}
        {filtersOpen && (
          <div className="animate-fade-up space-y-3 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3.5">
            <div className="flex items-center justify-between">
              <span className="flex items-center gap-1.5 text-xs font-bold text-[var(--text-ink)]">
                <Clock className="h-3.5 w-3.5 text-[var(--accent-signal)]" />
                Departure Window
              </span>
              {hasFilters && (
                <button
                  type="button"
                  onClick={handleClear}
                  className="inline-flex items-center gap-1 text-xs font-bold text-[var(--accent-signal)]"
                >
                  <X className="h-3 w-3" />
                  Reset
                </button>
              )}
            </div>

            <input
              type="datetime-local"
              value={departureLocal}
              onChange={(e) => setDepartureLocal(e.target.value)}
              className="min-h-[44px] w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 text-base font-medium text-[var(--text-ink)]"
            />

            <div className="grid grid-cols-4 gap-1.5">
              {WINDOW_OPTIONS.map((opt) => (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => setWindowMinutes(opt.value)}
                  className={`min-h-[38px] rounded-xl text-xs font-bold ${
                    windowMinutes === opt.value
                      ? "bg-[var(--text-ink)] text-[var(--bg-surface)]"
                      : "bg-[var(--bg-subtle)] text-[var(--text-ink)]"
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            <div className="flex items-center justify-between text-xs">
              <span className="font-semibold text-[var(--text-muted)]">
                Max pickup detour
              </span>
              <span className="font-mono font-bold tabular-nums text-[var(--text-ink)]">
                {maxPickupRadiusKm} km
              </span>
            </div>
            <input
              type="range"
              min={2}
              max={15}
              step={1}
              value={maxPickupRadiusKm}
              onChange={(e) => setMaxPickupRadiusKm(Number(e.target.value))}
              className="w-full accent-[var(--accent-signal)]"
            />
          </div>
        )}
      </form>

      {/* Results Header */}
      <div className="flex items-center justify-between px-0.5">
        <h1 className="text-sm font-extrabold tracking-tight text-[var(--text-ink)]">
          {loading
            ? "Finding student rides…"
            : `${matches.length} ride${matches.length === 1 ? "" : "s"} available`}
        </h1>
        <Link
          href="/offer"
          className="inline-flex min-h-[36px] items-center gap-1 text-xs font-bold text-[var(--accent-signal)]"
        >
          <PlusCircle className="h-3.5 w-3.5" />
          Offer seats
        </Link>
      </div>

      {error && (
        <div className="rounded-2xl border border-rose-500/30 bg-rose-500/10 p-3.5 text-xs font-semibold text-rose-700 dark:text-rose-300">
          {error}
        </div>
      )}

      {/* Results Feed (Max 3-line scannable cards) */}
      {loading ? (
        <div className="space-y-3">
          {[1, 2, 3].map((n) => (
            <div
              key={n}
              className="h-[106px] animate-pulse rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)]"
            />
          ))}
        </div>
      ) : matches.length === 0 ? (
        <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-5 py-10 text-center space-y-3">
          <p className="text-sm font-extrabold text-[var(--text-ink)]">
            No rides match this corridor yet
          </p>
          <p className="text-xs text-[var(--text-muted)]">
            Widen the pickup radius or publish your own student fuel-split ride.
          </p>
          <div className="flex justify-center gap-2 pt-1">
            {hasFilters && (
              <button
                type="button"
                onClick={handleClear}
                className="btn-press min-h-[44px] rounded-xl border border-[var(--border-subtle)] px-4 text-xs font-bold text-[var(--text-ink)]"
              >
                Show all rides
              </button>
            )}
            <Link
              href="/offer"
              className="btn-press inline-flex min-h-[44px] items-center gap-1.5 rounded-xl bg-[var(--accent-signal)] px-4 text-xs font-bold text-white"
            >
              <PlusCircle className="h-4 w-4" />
              Offer a ride
            </Link>
          </div>
        </div>
      ) : (
        <div className="space-y-2.5">
          {matches.map((item) => (
            <RideMatchCard key={item.ride.id} item={item} />
          ))}
        </div>
      )}
    </div>
  );
}

export default function FindRidesPage() {
  return (
    <Suspense
      fallback={
        <div className="space-y-3">
          <div className="h-32 animate-pulse rounded-2xl bg-[var(--bg-surface)]" />
          <div className="h-28 animate-pulse rounded-2xl bg-[var(--bg-surface)]" />
        </div>
      }
    >
      <FindRidesContent />
    </Suspense>
  );
}
