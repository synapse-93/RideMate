"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import {
  Suspense,
  useCallback,
  useEffect,
  useMemo,
  useState,
  type FormEvent,
} from "react";
import {
  ArrowRight,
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
import { shortPlace } from "@/lib/format";
import { hapticImpact } from "@/lib/hapticsClient";
import { useLiveLocation } from "@/lib/liveLocationStore";

type QuickFilter = "all" | "women-only" | "leaving-soon" | "under-50";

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
  const { location: liveLoc } = useLiveLocation();
  const [manualOrigin, setManualOrigin] = useState<SelectedLocation | null>(
    () => parseQueryLocation(searchParams, "from")
  );
  const origin: SelectedLocation | null =
    manualOrigin ??
    (liveLoc
      ? { label: liveLoc.label, lat: liveLoc.lat, lng: liveLoc.lng }
      : null);
  const setOrigin = setManualOrigin;
  const [dest, setDest] = useState<SelectedLocation | null>(() =>
    parseQueryLocation(searchParams, "to")
  );
  const [departureLocal, setDepartureLocal] = useState("");
  const [windowMinutes, setWindowMinutes] = useState(120);
  const [maxPickupRadiusKm, setMaxPickupRadiusKm] = useState(8);
  const [activePill, setActivePill] = useState<QuickFilter>("all");
  const [womenOnlyEligible, setWomenOnlyEligible] = useState(false);
  const [editorOpen, setEditorOpen] = useState(false);

  const [matches, setMatches] = useState<MatchedRideItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const womenOnly = activePill === "women-only";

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
    // Initial mount & explicit server-side womenOnly toggle
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [womenOnly]);

  function handleSubmit(e: FormEvent): void {
    e.preventDefault();
    void hapticImpact("light");
    setEditorOpen(false);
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
    const nextOrigin = dest;
    const nextDest = origin;
    setOrigin(nextOrigin);
    setDest(nextDest);
    void runSearch({
      origin: nextOrigin,
      dest: nextDest,
      departureLocal,
      windowMinutes,
      maxPickupRadiusKm,
      womenOnly,
    });
  }

  function handleClear(): void {
    setOrigin(null);
    setDest(null);
    setDepartureLocal("");
    setWindowMinutes(120);
    setMaxPickupRadiusKm(8);
    setActivePill("all");
    setEditorOpen(false);
    void runSearch({
      origin: null,
      dest: null,
      departureLocal: "",
      windowMinutes: 120,
      maxPickupRadiusKm: 8,
      womenOnly: false,
    });
  }

  const visibleMatches = useMemo(() => {
    if (activePill === "under-50") {
      return matches.filter((m) => m.ride.costPerSeatInr <= 50);
    }
    if (activePill === "leaving-soon") {
      return [...matches].sort(
        (a, b) =>
          new Date(a.ride.departureTime).getTime() -
          new Date(b.ride.departureTime).getTime()
      );
    }
    return matches;
  }, [matches, activePill]);

  const hasFilters = Boolean(
    origin || dest || departureLocal || activePill !== "all"
  );

  const originText = origin
    ? shortPlace(origin.label)
    : "Current Location (Live GPS)";
  const destText = dest ? shortPlace(dest.label) : "All Campuses";

  return (
    <div className="flex flex-col">
      {/* Sticky Top Route Bar & Horizontal Filter Pills */}
      <header className="sticky top-0 z-20 flex flex-col gap-3 border-b border-[var(--border-subtle)] bg-[var(--bg-surface)] px-5 pt-4 pb-3 pt-safe">
        {/* Compact Route Bar + Swap/Edit Button */}
        <div className="flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => {
              void hapticImpact("light");
              setEditorOpen((o) => !o);
            }}
            aria-expanded={editorOpen}
            className="btn-press flex min-h-[44px] min-w-0 flex-1 items-center gap-2 rounded-[16px] border border-[var(--border-subtle)] bg-[var(--bg-subtle)] px-3 py-2 text-left"
          >
            <span
              className="h-2 w-2 shrink-0 rounded-full bg-[var(--status-green)]"
              aria-hidden="true"
            />
            <span className="flex min-w-0 flex-1 items-center gap-1.5 overflow-hidden">
              <span className="truncate text-[12px] font-semibold text-[var(--text-ink)]">
                {originText}
              </span>
              <ArrowRight
                className="h-3.5 w-3.5 shrink-0 text-[var(--text-muted)]"
                aria-hidden="true"
              />
              <span className="truncate text-[12px] font-semibold text-[var(--text-ink)]">
                {destText}
              </span>
            </span>
          </button>

          <button
            type="button"
            onClick={handleSwap}
            aria-label="Swap pickup and drop-off"
            className="btn-press inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-ink)] hover:bg-[var(--bg-subtle)]"
          >
            <ArrowUpDown className="h-[18px] w-[18px]" />
          </button>
        </div>

        {/* Collapsible Route & Window Editor */}
        {editorOpen && (
          <form
            onSubmit={handleSubmit}
            className="animate-fade-up space-y-3 rounded-[16px] border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3.5"
          >
            <div className="space-y-2">
              <LocationAutocomplete
                placeholder="Pickup (Live GPS or stop)"
                value={origin}
                onChange={setOrigin}
                dotColor="circle"
                allowCurrentLocation
                compact
              />
              <LocationAutocomplete
                placeholder="Drop-off (RVCE, PESU, BMSCE…)"
                value={dest}
                onChange={setDest}
                dotColor="ink"
                compact
              />
            </div>

            <div className="space-y-2 pt-1">
              <div className="flex items-center justify-between">
                <span className="flex items-center gap-1.5 text-[12px] font-semibold text-[var(--text-ink)]">
                  <Clock className="h-3.5 w-3.5 text-[var(--text-muted)]" />
                  Departure Window
                </span>
                {hasFilters && (
                  <button
                    type="button"
                    onClick={handleClear}
                    className="inline-flex items-center gap-1 text-[12px] font-semibold text-[var(--text-ink)] underline"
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
                className="min-h-[44px] w-full rounded-[12px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 text-base font-medium text-[var(--text-ink)]"
              />

              <div className="grid grid-cols-4 gap-1.5">
                {WINDOW_OPTIONS.map((opt) => (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => setWindowMinutes(opt.value)}
                    className={`min-h-[38px] rounded-full text-[12px] font-semibold ${
                      windowMinutes === opt.value
                        ? "bg-[var(--primary)] text-[var(--on-primary)]"
                        : "border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-ink)]"
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>

              <div className="flex items-center justify-between text-[12px]">
                <span className="font-medium text-[var(--text-muted)]">
                  Max pickup detour
                </span>
                <span className="font-mono font-semibold tabular-nums text-[var(--text-ink)]">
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
                className="w-full accent-[var(--primary)]"
              />
            </div>

            <button
              type="submit"
              disabled={loading}
              className="btn-press flex min-h-[46px] w-full items-center justify-center gap-2 rounded-full bg-[var(--primary)] px-4 text-[14px] font-semibold text-[var(--on-primary)] hover:opacity-90 disabled:opacity-60"
            >
              <Search className="h-4 w-4" />
              {loading ? "Searching…" : "Update Results"}
            </button>
          </form>
        )}

        {/* Horizontal Scrollable Filter Pills */}
        <div
          className="no-scrollbar flex items-center gap-2 overflow-x-auto"
          role="group"
          aria-label="Ride filters"
        >
          <button
            type="button"
            aria-pressed={activePill === "all"}
            onClick={() => {
              void hapticImpact("light");
              setActivePill("all");
            }}
            className={`btn-press inline-flex min-h-[44px] shrink-0 items-center justify-center whitespace-nowrap rounded-full border px-4 py-2 text-[12px] font-semibold transition-colors ${
              activePill === "all"
                ? "border-[var(--primary)] bg-[var(--primary)] text-[var(--on-primary)]"
                : "border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-ink)] hover:bg-[var(--bg-subtle)]"
            }`}
          >
            All
          </button>

          {womenOnlyEligible && (
            <button
              type="button"
              aria-pressed={activePill === "women-only"}
              onClick={() => {
                void hapticImpact("light");
                setActivePill((p) =>
                  p === "women-only" ? "all" : "women-only"
                );
              }}
              className={`btn-press inline-flex min-h-[44px] shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border px-4 py-2 text-[12px] font-semibold transition-colors ${
                activePill === "women-only"
                  ? "border-[var(--primary)] bg-[var(--primary)] text-[var(--on-primary)]"
                  : "border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-ink)] hover:bg-[var(--bg-subtle)]"
              }`}
            >
              <Shield className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Women-Only</span>
            </button>
          )}

          <button
            type="button"
            aria-pressed={activePill === "leaving-soon"}
            onClick={() => {
              void hapticImpact("light");
              setActivePill((p) =>
                p === "leaving-soon" ? "all" : "leaving-soon"
              );
            }}
            className={`btn-press inline-flex min-h-[44px] shrink-0 items-center justify-center whitespace-nowrap rounded-full border px-4 py-2 text-[12px] font-semibold transition-colors ${
              activePill === "leaving-soon"
                ? "border-[var(--primary)] bg-[var(--primary)] text-[var(--on-primary)]"
                : "border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-ink)] hover:bg-[var(--bg-subtle)]"
            }`}
          >
            Leaving Soon
          </button>

          <button
            type="button"
            aria-pressed={activePill === "under-50"}
            onClick={() => {
              void hapticImpact("light");
              setActivePill((p) => (p === "under-50" ? "all" : "under-50"));
            }}
            className={`btn-press inline-flex min-h-[44px] shrink-0 items-center justify-center whitespace-nowrap rounded-full border px-4 py-2 text-[12px] font-semibold transition-colors ${
              activePill === "under-50"
                ? "border-[var(--primary)] bg-[var(--primary)] text-[var(--on-primary)]"
                : "border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-ink)] hover:bg-[var(--bg-subtle)]"
            }`}
          >
            Under ₹50
          </button>

          <button
            type="button"
            aria-pressed={editorOpen}
            onClick={() => {
              void hapticImpact("light");
              setEditorOpen((o) => !o);
            }}
            className={`btn-press inline-flex min-h-[44px] shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border px-3.5 py-2 text-[12px] font-semibold transition-colors ${
              editorOpen
                ? "border-[var(--primary)] bg-[var(--primary)] text-[var(--on-primary)]"
                : "border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-ink)] hover:bg-[var(--bg-subtle)]"
            }`}
          >
            <SlidersHorizontal className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Route</span>
          </button>
        </div>
      </header>

      {/* Main Ride Results List */}
      <div className="flex flex-1 flex-col gap-3 px-5 py-4">
        <div className="flex items-center justify-between gap-2">
          <span className="text-[12px] font-semibold tracking-[0.01em] text-[var(--text-muted)]">
            {loading
              ? "Searching verified rides…"
              : `${visibleMatches.length} verified ride${
                  visibleMatches.length === 1 ? "" : "s"
                }${dest ? ` heading to ${shortPlace(dest.label)}` : ""}`}
          </span>

          <Link
            href="/offer"
            className="inline-flex min-h-[36px] items-center gap-1 text-[12px] font-semibold text-[var(--text-ink)] hover:opacity-75"
          >
            <PlusCircle className="h-3.5 w-3.5" />
            Offer
          </Link>
        </div>

        {error && (
          <div className="rounded-[16px] border border-[var(--sos-red)]/30 bg-[var(--sos-red-soft)] p-3.5 text-xs font-semibold text-[var(--sos-red-text)]">
            {error}
          </div>
        )}

        {loading ? (
          <div className="flex flex-col gap-3">
            {[1, 2, 3].map((n) => (
              <div
                key={n}
                className="h-[118px] animate-pulse rounded-[16px] border border-[var(--border-subtle)] bg-[var(--bg-surface)]"
              />
            ))}
          </div>
        ) : visibleMatches.length === 0 ? (
          <div className="space-y-3 rounded-[16px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-5 py-10 text-center">
            <p className="text-[15px] font-semibold text-[var(--text-ink)]">
              No verified rides match this route yet
            </p>
            <p className="text-[13px] text-[var(--text-muted)]">
              Reset your filters or publish your own student fuel-split ride.
            </p>
            <div className="flex justify-center gap-2 pt-1">
              {hasFilters && (
                <button
                  type="button"
                  onClick={handleClear}
                  className="btn-press min-h-[44px] rounded-full border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-4 text-xs font-semibold text-[var(--text-ink)]"
                >
                  Show all rides
                </button>
              )}
              <Link
                href="/offer"
                className="btn-press inline-flex min-h-[44px] items-center gap-1.5 rounded-full bg-[var(--primary)] px-5 text-xs font-semibold text-[var(--on-primary)]"
              >
                <PlusCircle className="h-4 w-4" />
                Offer a Ride
              </Link>
            </div>
          </div>
        ) : (
          <div className="flex flex-col gap-3">
            {visibleMatches.map((item) => (
              <RideMatchCard key={item.ride.id} item={item} />
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

export default function FindRidesPage() {
  return (
    <Suspense
      fallback={
        <div className="space-y-3 px-5 py-4">
          <div className="h-24 animate-pulse rounded-[16px] bg-[var(--bg-surface)]" />
          <div className="h-28 animate-pulse rounded-[16px] bg-[var(--bg-surface)]" />
        </div>
      }
    >
      <FindRidesContent />
    </Suspense>
  );
}
