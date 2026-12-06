"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import {
  ArrowUpDown,
  ChevronRight,
  Clock,
  Compass,
  LocateFixed,
  Plus,
  Search,
  X,
} from "lucide-react";
import {
  LocationAutocomplete,
  type SelectedLocation,
} from "@/components/map/LocationAutocomplete";
import { RideMap } from "@/components/map/RideMap";
import { BottomSheet, type SheetDetent } from "@/components/ui/BottomSheet";
import { hapticImpact } from "@/lib/hapticsClient";
import { getCurrentLocationWithLabel } from "@/lib/locationClient";
import { BENGALURU_CENTER, CAMPUS_PRESETS } from "@/lib/presets";

const QUICK_STOPS = [
  { id: "rvce", title: "RVCE Campus", sub: "Mysore Road" },
  { id: "indiranagar", title: "Indiranagar Metro", sub: "100 Ft Road" },
  { id: "pesu", title: "PES University", sub: "Outer Ring Road" },
] as const;

function buildFindUrl(
  origin: SelectedLocation | null,
  dest: SelectedLocation | null
): string {
  const params = new URLSearchParams();
  if (origin) {
    params.set("fromLabel", origin.label);
    params.set("fromLat", String(origin.lat));
    params.set("fromLng", String(origin.lng));
  }
  if (dest) {
    params.set("toLabel", dest.label);
    params.set("toLat", String(dest.lat));
    params.set("toLng", String(dest.lng));
  }
  const qs = params.toString();
  return qs ? `/find?${qs}` : "/find";
}

export function HomeCommandHub() {
  const router = useRouter();
  const [detent, setDetent] = useState<SheetDetent>("collapsed");
  const [searchOpen, setSearchOpen] = useState(false);
  const [origin, setOrigin] = useState<SelectedLocation | null>(null);
  const [dest, setDest] = useState<SelectedLocation | null>(null);
  const [locating, setLocating] = useState(false);
  const [gpsError, setGpsError] = useState<string | null>(null);

  const bottomPaddingPx = detent === "collapsed" ? 285 : 440;

  function handleSwap(): void {
    void hapticImpact("light");
    const prev = origin;
    setOrigin(dest);
    setDest(prev);
  }

  function handleSearch(e: FormEvent): void {
    e.preventDefault();
    void hapticImpact("medium");
    setSearchOpen(false);
    router.push(buildFindUrl(origin, dest));
  }

  async function handleUseMyLocation(): Promise<void> {
    if (locating) return;
    setLocating(true);
    setGpsError(null);
    void hapticImpact("light");
    try {
      const resolved = await getCurrentLocationWithLabel({ timeoutMs: 7000 });
      if (resolved) {
        setOrigin({
          label: resolved.label,
          lat: resolved.lat,
          lng: resolved.lng,
        });
        setSearchOpen(true);
      } else {
        setGpsError("Couldn't read GPS. Check location permission or pick a stop.");
      }
    } finally {
      setLocating(false);
    }
  }

  return (
    <div className="relative h-[100dvh] w-full overflow-hidden">
      {/* Live Full-Bleed Bengaluru Map */}
      <RideMap
        origin={
          origin ?? {
            lat: BENGALURU_CENTER.lat,
            lng: BENGALURU_CENTER.lng,
            label: "Bengaluru",
          }
        }
        dest={dest}
        onGpsLocate={(loc) => {
          setGpsError(null);
          setOrigin({ label: loc.label, lat: loc.lat, lng: loc.lng });
        }}
        bottomPaddingPx={bottomPaddingPx}
        topPaddingPx={68}
        frameClassName=""
        heightClassName="h-full"
      />

      {/* Clean 2-Detent Action Sheet */}
      <BottomSheet
        detent={detent}
        onDetentChange={setDetent}
        collapsedHeightPx={222}
        expandedHeightVh={66}
        bottomOffsetPx={64}
      >
        <div className="space-y-3">
          {/* Primary Destination Bar */}
          <button
            type="button"
            onClick={() => {
              void hapticImpact("light");
              setSearchOpen(true);
            }}
            className="btn-press flex h-[52px] w-full items-center gap-3 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-subtle)] px-4 text-left"
          >
            <Search className="h-5 w-5 shrink-0 stroke-[2.4] text-[var(--accent-signal)]" />
            <span className="truncate text-base font-bold text-[var(--text-ink)]">
              {dest ? dest.label.split(",")[0] : "Where are you going?"}
            </span>
          </button>

          {/* Two Unmistakable Core Actions */}
          <div className="grid grid-cols-2 gap-2.5">
            <Link
              href={buildFindUrl(origin, dest)}
              onClick={() => void hapticImpact("light")}
              className="btn-press flex min-h-[48px] items-center justify-center gap-2 rounded-2xl bg-[var(--accent-signal)] px-3 text-sm font-extrabold text-white active:bg-[var(--accent-signal-hover)]"
            >
              <Compass className="h-4 w-4" />
              Find Ride
            </Link>
            <Link
              href="/offer"
              onClick={() => void hapticImpact("light")}
              className="btn-press flex min-h-[48px] items-center justify-center gap-2 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 text-sm font-extrabold text-[var(--text-ink)]"
            >
              <Plus className="h-4 w-4 text-[var(--accent-signal)]" />
              Offer Ride
            </Link>
          </div>

          {/* Quiet 1-Tap Current Location Button */}
          <button
            type="button"
            onClick={() => void handleUseMyLocation()}
            className="btn-press flex min-h-[44px] w-full items-center justify-between gap-2 rounded-xl px-2 text-left text-xs font-semibold text-[var(--text-muted)] active:bg-[var(--bg-subtle)]"
          >
            <span className="flex min-w-0 items-center gap-2">
              <LocateFixed className="h-4 w-4 shrink-0 text-[var(--verified-green)]" />
              <span className="truncate text-[var(--text-ink)]">
                {locating
                  ? "Finding your location…"
                  : origin
                  ? `From: ${origin.label.split(",")[0]}`
                  : "Use my current location"}
              </span>
            </span>
            <ChevronRight className="h-4 w-4 shrink-0 text-[var(--text-muted)]" />
          </button>

          {gpsError && (
            <p className="px-2 text-xs font-medium text-amber-600 dark:text-amber-300">
              {gpsError}
            </p>
          )}

          {/* Quick Campus Stops (visible cleanly when dragged up) */}
          <div
            className={`space-y-1 pt-3 transition-opacity duration-200 ${
              detent === "expanded"
                ? "opacity-100"
                : "pointer-events-none opacity-0"
            }`}
          >
            <p className="px-1 text-xs font-bold text-[var(--text-muted)]">
              Popular stops
            </p>
            <div className="divide-y divide-[var(--border-subtle)]">
              {QUICK_STOPS.map((stop) => {
                const preset = CAMPUS_PRESETS.find((p) => p.id === stop.id);
                return (
                  <button
                    key={stop.id}
                    type="button"
                    onClick={() => {
                      if (!preset) return;
                      void hapticImpact("light");
                      const selected: SelectedLocation = {
                        label: preset.label,
                        lat: preset.lat,
                        lng: preset.lng,
                      };
                      setDest(selected);
                      router.push(buildFindUrl(origin, selected));
                    }}
                    className="btn-press flex min-h-[52px] w-full items-center justify-between gap-3 py-2 text-left"
                  >
                    <span className="flex min-w-0 items-center gap-3">
                      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[var(--bg-subtle)] text-[var(--text-ink)]">
                        <Clock className="h-4 w-4" />
                      </span>
                      <span className="min-w-0">
                        <span className="block truncate text-sm font-bold text-[var(--text-ink)]">
                          {stop.title}
                        </span>
                        <span className="block truncate text-xs text-[var(--text-muted)]">
                          {stop.sub}
                        </span>
                      </span>
                    </span>
                    <ChevronRight className="h-4 w-4 shrink-0 text-[var(--text-muted)]" />
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </BottomSheet>

      {/* Clean Route Picker Overlay */}
      {searchOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Choose route"
          className="fixed inset-0 z-50 mx-auto flex max-w-[430px] flex-col bg-[var(--bg-canvas)] pt-safe"
        >
          <div className="flex items-center justify-between border-b border-[var(--border-subtle)] bg-[var(--bg-surface)] px-4 py-3">
            <h2 className="text-base font-extrabold text-[var(--text-ink)]">
              Choose route
            </h2>
            <button
              type="button"
              onClick={() => setSearchOpen(false)}
              aria-label="Close"
              className="btn-press flex h-10 w-10 items-center justify-center rounded-full bg-[var(--bg-subtle)] text-[var(--text-ink)]"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <form
            onSubmit={handleSearch}
            className="flex flex-1 flex-col justify-between p-4 pb-[calc(1.5rem+env(safe-area-inset-bottom,0px))]"
          >
            <div className="space-y-3">
              <div className="flex items-center gap-2 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3">
                <div className="min-w-0 flex-1 space-y-2.5">
                  <LocationAutocomplete
                    placeholder="Pickup location"
                    value={origin}
                    onChange={setOrigin}
                    dotColor="green"
                    allowCurrentLocation
                    compact
                  />
                  <LocationAutocomplete
                    placeholder="Destination"
                    value={dest}
                    onChange={setDest}
                    dotColor="ink"
                    compact
                  />
                </div>
                <button
                  type="button"
                  onClick={handleSwap}
                  aria-label="Swap locations"
                  className="btn-press flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-[var(--border-subtle)] bg-[var(--bg-canvas)] text-[var(--text-ink)]"
                >
                  <ArrowUpDown className="h-4 w-4" />
                </button>
              </div>

              <div className="flex flex-wrap gap-2">
                {CAMPUS_PRESETS.slice(0, 5).map((preset) => (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => {
                      void hapticImpact("light");
                      const loc: SelectedLocation = {
                        label: preset.label,
                        lat: preset.lat,
                        lng: preset.lng,
                      };
                      if (!dest) setDest(loc);
                      else setOrigin(loc);
                    }}
                    className="btn-press min-h-[38px] rounded-full border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 text-xs font-semibold text-[var(--text-ink)]"
                  >
                    {preset.shortLabel}
                  </button>
                ))}
              </div>
            </div>

            <button
              type="submit"
              className="btn-press flex min-h-[52px] w-full items-center justify-center gap-2 rounded-2xl bg-[var(--accent-signal)] text-sm font-extrabold text-white active:bg-[var(--accent-signal-hover)]"
            >
              <Search className="h-4 w-4" />
              Find Rides
            </button>
          </form>
        </div>
      )}
    </div>
  );
}
