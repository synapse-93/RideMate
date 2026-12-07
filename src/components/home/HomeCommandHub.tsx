"use client";

import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import {
  ArrowRight,
  ArrowUpDown,
  ChevronRight,
  Clock,
  Search,
  TrainFront,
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
import { CAMPUS_PRESETS } from "@/lib/presets";

type HubMode = "find" | "offer";

const RVCE_PRESET = CAMPUS_PRESETS[0];

const QUICK_CHIPS = [
  { id: "rvce", label: "RVCE", icon: null },
  { id: "pesu", label: "PESU Ring Rd", icon: null },
  { id: "majestic", label: "Majestic Metro", icon: "train" },
] as const;

const POPULAR_STOPS = [
  { id: "rvce", title: "RVCE Main Gate", sub: "Mysore Road" },
  { id: "pesu", title: "PESU Ring Rd", sub: "Banashankari 3rd Stage" },
  { id: "bmsce", title: "BMSCE Campus", sub: "Basavanagudi" },
  { id: "indiranagar", title: "Indiranagar Metro", sub: "100 Feet Road" },
  { id: "majestic", title: "Majestic Metro", sub: "Kempegowda Interchange" },
] as const;

function buildTargetUrl(
  mode: HubMode,
  origin: SelectedLocation | null,
  dest: SelectedLocation | null
): string {
  const base = mode === "offer" ? "/offer" : "/find";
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
  return qs ? `${base}?${qs}` : base;
}

export function HomeCommandHub() {
  const router = useRouter();
  const [mode, setMode] = useState<HubMode>("find");
  const [detent, setDetent] = useState<SheetDetent>("collapsed");
  const [searchOpen, setSearchOpen] = useState(false);
  const [origin, setOrigin] = useState<SelectedLocation | null>(null);
  const [dest, setDest] = useState<SelectedLocation | null>(null);
  const [locating, setLocating] = useState(false);
  const [gpsError, setGpsError] = useState<string | null>(null);

  // Sheet sits above the 64px bottom nav bar
  const collapsedHeightPx = 266;
  const bottomPaddingPx =
    detent === "collapsed" ? collapsedHeightPx + 68 : 460;

  function handleSwap(): void {
    void hapticImpact("light");
    const prev = origin;
    setOrigin(dest);
    setDest(prev);
  }

  function handleNavigate(
    nextMode: HubMode,
    nextOrigin: SelectedLocation | null,
    nextDest: SelectedLocation | null
  ): void {
    void hapticImpact("medium");
    setSearchOpen(false);
    router.push(buildTargetUrl(nextMode, nextOrigin, nextDest));
  }

  function handleModalSubmit(e: FormEvent): void {
    e.preventDefault();
    handleNavigate(mode, origin, dest);
  }

  async function handleRefreshGps(): Promise<void> {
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
      } else {
        setGpsError("Enable location permission or pick a stop below.");
      }
    } finally {
      setLocating(false);
    }
  }

  function handleChipSelect(presetId: string): void {
    const preset = CAMPUS_PRESETS.find((p) => p.id === presetId);
    if (!preset) return;
    const selected: SelectedLocation = {
      label: preset.label,
      lat: preset.lat,
      lng: preset.lng,
    };
    setDest(selected);
    handleNavigate(mode, origin, selected);
  }

  const pickupLabel = locating
    ? "Locating your pickup · Live GPS"
    : origin
    ? `Pickup: ${origin.label.split(",")[0]} · Live GPS`
    : "Pickup: Near RVCE Gate · Live GPS";

  const gpsCenter = origin ?? {
    lat: RVCE_PRESET.lat,
    lng: RVCE_PRESET.lng,
    label: "Near RVCE Gate",
  };

  return (
    <div className="relative h-[100dvh] w-full overflow-hidden bg-[var(--bg-surface)]">
      {/* Top ~65% Monochrome Bengaluru Map Canvas */}
      <RideMap
        gpsDot={gpsCenter}
        dest={dest}
        onGpsLocate={(loc) => {
          setGpsError(null);
          setOrigin({ label: loc.label, lat: loc.lat, lng: loc.lng });
        }}
        bottomPaddingPx={bottomPaddingPx}
        topPaddingPx={72}
        frameClassName=""
        heightClassName="h-full"
      />

      {/* Overlapping 2-Detent Bottom Sheet */}
      <BottomSheet
        detent={detent}
        onDetentChange={setDetent}
        collapsedHeightPx={collapsedHeightPx}
        expandedHeightVh={68}
        bottomOffsetPx={64}
      >
        <div className="flex flex-col gap-3">
          {/* Live GPS Status Tag */}
          <button
            type="button"
            onClick={() => void handleRefreshGps()}
            className="flex min-h-[24px] items-center gap-1.5 text-left"
          >
            <span
              className="h-2 w-2 shrink-0 rounded-full bg-[var(--status-green)]"
              aria-hidden="true"
            />
            <span className="truncate text-[12px] font-semibold tracking-[0.01em] text-[var(--text-ink)]">
              {pickupLabel}
            </span>
          </button>

          {gpsError && (
            <p className="text-[11px] font-medium text-[var(--sos-red-text)]">
              {gpsError}
            </p>
          )}

          {/* Bold Uber-Style "Where to?" Search Bar Pill */}
          <div className="flex min-h-[52px] w-full items-center gap-3 rounded-full border border-[var(--border-subtle)] bg-[var(--bg-subtle)] px-4 py-2">
            <Search
              className="h-[20px] w-[20px] shrink-0 text-[var(--text-ink)]"
              aria-hidden="true"
            />
            <button
              type="button"
              onClick={() => {
                void hapticImpact("light");
                setSearchOpen(true);
              }}
              className="min-w-0 flex-1 truncate text-left text-[16px] font-bold tracking-[-0.01em] text-[var(--text-ink)]"
            >
              {dest
                ? dest.label.split(",")[0]
                : mode === "offer"
                ? "Where are you driving?"
                : "Where to?"}
            </button>
            <button
              type="button"
              onClick={() => handleNavigate(mode, origin, dest)}
              aria-label={mode === "offer" ? "Continue to offer ride" : "Search rides"}
              className="btn-press inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-ink)] hover:bg-[var(--bg-canvas)]"
            >
              <ArrowRight className="h-[18px] w-[18px]" />
            </button>
          </div>

          {/* Compact Horizontal Row of 3 Quick Campus / Landmark Chips */}
          <div className="no-scrollbar flex items-center gap-2 overflow-x-auto">
            {QUICK_CHIPS.map((chip) => (
              <button
                key={chip.id}
                type="button"
                onClick={() => handleChipSelect(chip.id)}
                className="btn-press inline-flex min-h-[44px] shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-full border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-1 text-[12px] font-semibold tracking-[0.01em] text-[var(--text-ink)] hover:bg-[var(--bg-subtle)]"
              >
                {chip.icon === "train" && (
                  <TrainFront
                    className="h-4 w-4 text-[var(--text-muted)]"
                    aria-hidden="true"
                  />
                )}
                <span>{chip.label}</span>
              </button>
            ))}
          </div>

          {/* 2-Pill Segmented Mode Switch: Find a Ride / Offer a Ride */}
          <div
            role="tablist"
            aria-label="Ride mode"
            className="grid grid-cols-2 gap-1 rounded-full border border-[var(--border-subtle)] bg-[var(--bg-subtle)] p-1"
          >
            <button
              role="tab"
              type="button"
              aria-selected={mode === "find"}
              onClick={() => {
                void hapticImpact("light");
                if (mode === "find") {
                  handleNavigate("find", origin, dest);
                } else {
                  setMode("find");
                }
              }}
              className={`btn-press inline-flex min-h-[44px] items-center justify-center rounded-full text-[14px] font-semibold transition-colors ${
                mode === "find"
                  ? "bg-[var(--primary)] text-[var(--on-primary)]"
                  : "bg-transparent text-[var(--text-muted)] hover:text-[var(--text-ink)]"
              }`}
            >
              Find a Ride
            </button>
            <button
              role="tab"
              type="button"
              aria-selected={mode === "offer"}
              onClick={() => {
                void hapticImpact("light");
                if (mode === "offer") {
                  handleNavigate("offer", origin, dest);
                } else {
                  setMode("offer");
                }
              }}
              className={`btn-press inline-flex min-h-[44px] items-center justify-center rounded-full text-[14px] font-semibold transition-colors ${
                mode === "offer"
                  ? "bg-[var(--primary)] text-[var(--on-primary)]"
                  : "bg-transparent text-[var(--text-muted)] hover:text-[var(--text-ink)]"
              }`}
            >
              Offer a Ride
            </button>
          </div>

          {/* Expanded Detent: Popular Bengaluru Stops + Direct Mode CTA */}
          <div
            className={`space-y-3 pt-2 transition-opacity duration-150 ${
              detent === "expanded"
                ? "opacity-100"
                : "pointer-events-none opacity-0"
            }`}
          >
            <div className="flex items-center justify-between">
              <p className="text-[12px] font-semibold text-[var(--text-muted)]">
                Popular Bengaluru Stops
              </p>
              <button
                type="button"
                onClick={() => handleNavigate(mode, origin, dest)}
                className="text-[12px] font-semibold text-[var(--text-ink)] underline"
              >
                {mode === "offer" ? "Open Offer Form" : "Browse all rides"}
              </button>
            </div>

            <div className="divide-y divide-[var(--border-subtle)] rounded-[16px] border border-[var(--border-subtle)] bg-[var(--bg-surface)]">
              {POPULAR_STOPS.map((stop) => (
                <button
                  key={stop.id}
                  type="button"
                  onClick={() => handleChipSelect(stop.id)}
                  className="btn-press flex min-h-[52px] w-full items-center justify-between gap-3 px-3.5 py-2.5 text-left hover:bg-[var(--bg-subtle)]"
                >
                  <span className="flex min-w-0 items-center gap-3">
                    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[var(--bg-subtle)] text-[var(--text-ink)]">
                      <Clock className="h-4 w-4" />
                    </span>
                    <span className="min-w-0">
                      <span className="block truncate text-[14px] font-semibold text-[var(--text-ink)]">
                        {stop.title}
                      </span>
                      <span className="block truncate text-[12px] text-[var(--text-muted)]">
                        {stop.sub}
                      </span>
                    </span>
                  </span>
                  <ChevronRight className="h-4 w-4 shrink-0 text-[var(--text-muted)]" />
                </button>
              ))}
            </div>
          </div>
        </div>
      </BottomSheet>

      {/* Monochrome Route Picker Overlay */}
      {searchOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Choose route"
          className="fixed inset-0 z-50 mx-auto flex max-w-[430px] flex-col bg-[var(--bg-canvas)] pt-safe"
        >
          <div className="flex items-center justify-between border-b border-[var(--border-subtle)] bg-[var(--bg-surface)] px-5 py-3.5">
            <h2 className="text-[16px] font-bold tracking-[-0.01em] text-[var(--text-ink)]">
              {mode === "offer" ? "Plan your drive" : "Where to?"}
            </h2>
            <button
              type="button"
              onClick={() => setSearchOpen(false)}
              aria-label="Close"
              className="btn-press flex h-10 w-10 items-center justify-center rounded-full border border-[var(--border-subtle)] bg-[var(--bg-subtle)] text-[var(--text-ink)]"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <form
            onSubmit={handleModalSubmit}
            className="flex flex-1 flex-col justify-between p-5 pb-[calc(1.5rem+env(safe-area-inset-bottom,0px))]"
          >
            <div className="space-y-4">
              <div className="flex items-center gap-2 rounded-[16px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3">
                <div className="min-w-0 flex-1 space-y-2.5">
                  <LocationAutocomplete
                    placeholder="Pickup location (Live GPS)"
                    value={origin}
                    onChange={setOrigin}
                    dotColor="circle"
                    allowCurrentLocation
                    compact
                  />
                  <LocationAutocomplete
                    placeholder={
                      mode === "offer"
                        ? "Where are you driving?"
                        : "Destination campus or metro"
                    }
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
                  className="btn-press flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-ink)] hover:bg-[var(--bg-subtle)]"
                >
                  <ArrowUpDown className="h-4 w-4" />
                </button>
              </div>

              <div className="flex flex-wrap gap-2">
                {CAMPUS_PRESETS.slice(0, 6).map((preset) => (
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
                    className="btn-press min-h-[40px] rounded-full border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3.5 text-[12px] font-semibold text-[var(--text-ink)] hover:bg-[var(--bg-subtle)]"
                  >
                    {preset.shortLabel}
                  </button>
                ))}
              </div>
            </div>

            <button
              type="submit"
              className="btn-press flex min-h-[48px] w-full items-center justify-center gap-2 rounded-full bg-[var(--primary)] text-[14px] font-semibold text-[var(--on-primary)] hover:opacity-90"
            >
              <Search className="h-4 w-4" />
              {mode === "offer" ? "Continue to Offer Ride" : "Find Rides"}
            </button>
          </form>
        </div>
      )}
    </div>
  );
}
