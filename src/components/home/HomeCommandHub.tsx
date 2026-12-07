"use client";

import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import {
  ArrowRight,
  ArrowUpDown,
  ChevronRight,
  Clock,
  LocateFixed,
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
import { useLiveLocation } from "@/lib/liveLocationStore";
import { CAMPUS_PRESETS } from "@/lib/presets";

type HubMode = "find" | "offer";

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
  const { location: liveLoc, status: gpsStatus, refresh: refreshGps } =
    useLiveLocation();

  const [mode, setMode] = useState<HubMode>("find");
  const [detent, setDetent] = useState<SheetDetent>("collapsed");
  const [searchOpen, setSearchOpen] = useState(false);
  const [manualOrigin, setManualOrigin] = useState<SelectedLocation | null>(
    null
  );
  const [dest, setDest] = useState<SelectedLocation | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  // Auto-use persistent live GPS location (zero fake RVCE default, survives tab switches)
  const effectiveOrigin: SelectedLocation | null =
    manualOrigin ??
    (liveLoc
      ? { label: liveLoc.label, lat: liveLoc.lat, lng: liveLoc.lng }
      : null);

  const collapsedHeightPx = 258;
  const bottomPaddingPx =
    detent === "collapsed" ? collapsedHeightPx + 68 : 440;

  function handleSwap(): void {
    void hapticImpact("light");
    const prevOrigin = effectiveOrigin;
    setManualOrigin(dest);
    setDest(prevOrigin);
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
    handleNavigate(mode, effectiveOrigin, dest);
  }

  async function handleRefreshLocation(): Promise<void> {
    if (refreshing) return;
    setRefreshing(true);
    setManualOrigin(null);
    void hapticImpact("light");
    try {
      await refreshGps();
    } finally {
      setRefreshing(false);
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
    handleNavigate(mode, effectiveOrigin, selected);
  }

  const locationLine = refreshing
    ? "Updating your live location…"
    : effectiveOrigin
    ? effectiveOrigin.label.split(",")[0]
    : gpsStatus === "denied"
    ? "Location blocked — tap to retry or type manually"
    : gpsStatus === "unavailable"
    ? "Location unavailable — tap to retry"
    : "Finding your live location…";

  return (
    <div className="relative h-[100dvh] w-full overflow-hidden bg-[var(--bg-surface)]">
      {/* Live Map — shows real live GPS blue dot only once locked (zero fake default pin) */}
      <RideMap
        gpsDot={effectiveOrigin}
        dest={dest}
        onGpsLocate={() => setManualOrigin(null)}
        bottomPaddingPx={bottomPaddingPx}
        topPaddingPx={72}
        frameClassName=""
        heightClassName="h-full"
      />

      {/* 2-Detent Draggable Bottom Sheet */}
      <BottomSheet
        detent={detent}
        onDetentChange={setDetent}
        collapsedHeightPx={collapsedHeightPx}
        expandedHeightVh={68}
        bottomOffsetPx={64}
      >
        <div className="space-y-3.5 pt-0.5">
          {/* Find Ride / Offer Ride Mode Toggle */}
          <div
            role="tablist"
            aria-label="Ride mode"
            className="grid grid-cols-2 rounded-full bg-[var(--bg-subtle)] p-1"
          >
            <button
              type="button"
              role="tab"
              aria-selected={mode === "find"}
              onClick={() => {
                void hapticImpact("light");
                setMode("find");
              }}
              className={`min-h-[40px] rounded-full text-[14px] font-semibold transition-colors ${
                mode === "find"
                  ? "bg-[var(--primary)] text-[var(--on-primary)]"
                  : "text-[var(--text-muted)] hover:text-[var(--text-ink)]"
              }`}
            >
              Find a Ride
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={mode === "offer"}
              onClick={() => {
                void hapticImpact("light");
                setMode("offer");
              }}
              className={`min-h-[40px] rounded-full text-[14px] font-semibold transition-colors ${
                mode === "offer"
                  ? "bg-[var(--primary)] text-[var(--on-primary)]"
                  : "text-[var(--text-muted)] hover:text-[var(--text-ink)]"
              }`}
            >
              Offer a Ride
            </button>
          </div>

          {/* Primary Destination Input Trigger */}
          <button
            type="button"
            onClick={() => {
              void hapticImpact("light");
              setSearchOpen(true);
            }}
            className="btn-press flex h-[54px] w-full items-center justify-between gap-3 rounded-[16px] bg-[var(--bg-subtle)] px-4 text-left"
          >
            <span className="flex min-w-0 items-center gap-3">
              <Search className="h-[20px] w-[20px] shrink-0 text-[var(--text-ink)]" />
              <span className="truncate text-[16px] font-medium text-[var(--text-ink)]">
                {dest
                  ? dest.label.split(",")[0]
                  : mode === "offer"
                  ? "Where are you driving to?"
                  : "Where are you going?"}
              </span>
            </span>
            <ArrowRight className="h-[18px] w-[18px] shrink-0 text-[var(--text-muted)]" />
          </button>

          {/* Auto-Updated Live Location Strip */}
          <button
            type="button"
            onClick={() => void handleRefreshLocation()}
            className="btn-press flex min-h-[38px] w-full items-center justify-between gap-2 rounded-[12px] px-1 text-left"
          >
            <span className="flex min-w-0 items-center gap-2">
              <span
                className={`h-2 w-2 shrink-0 rounded-full ${
                  effectiveOrigin
                    ? "bg-[var(--status-green)]"
                    : "animate-pulse bg-[var(--gps-blue)]"
                }`}
              />
              <span className="truncate text-[13px] font-medium text-[var(--text-muted)]">
                {locationLine}
              </span>
            </span>
            <LocateFixed className="h-4 w-4 shrink-0 text-[var(--text-muted)]" />
          </button>

          {/* Quick Campus Chips */}
          <div className="no-scrollbar flex gap-2 overflow-x-auto pb-0.5">
            {QUICK_CHIPS.map((chip) => (
              <button
                key={chip.id}
                type="button"
                onClick={() => handleChipSelect(chip.id)}
                className="btn-press inline-flex min-h-[36px] shrink-0 items-center gap-1.5 rounded-full border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3.5 text-[12px] font-medium text-[var(--text-ink)] hover:bg-[var(--bg-subtle)]"
              >
                {chip.icon === "train" && (
                  <TrainFront className="h-3.5 w-3.5 text-[var(--text-muted)]" />
                )}
                <span>{chip.label}</span>
              </button>
            ))}
          </div>

          {/* Expanded Popular Stops */}
          <div
            className={`space-y-1 pt-2 transition-opacity duration-200 ${
              detent === "expanded"
                ? "opacity-100"
                : "pointer-events-none opacity-0"
            }`}
          >
            <p className="px-1 text-[11px] font-semibold uppercase tracking-[0.04em] text-[var(--text-muted)]">
              Popular Destinations
            </p>
            <div className="divide-y divide-[var(--border-subtle)]">
              {POPULAR_STOPS.map((stop) => (
                <button
                  key={stop.id}
                  type="button"
                  onClick={() => handleChipSelect(stop.id)}
                  className="btn-press flex min-h-[52px] w-full items-center justify-between gap-3 py-2 text-left"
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

      {/* Route Picker Overlay */}
      {searchOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={mode === "offer" ? "Set drive route" : "Search rides"}
          className="fixed inset-0 z-50 mx-auto flex w-full min-[520px]:max-w-[440px] flex-col bg-[var(--bg-canvas)] pt-safe"
        >
          <div className="flex items-center justify-between border-b border-[var(--border-subtle)] bg-[var(--bg-surface)] px-5 py-3">
            <h2 className="text-[16px] font-bold text-[var(--text-ink)]">
              {mode === "offer" ? "Set your route" : "Where are you going?"}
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
            onSubmit={handleModalSubmit}
            className="flex flex-1 flex-col justify-between p-5 pb-[calc(1.5rem+env(safe-area-inset-bottom,0px))]"
          >
            <div className="space-y-3">
              <div className="flex items-center gap-2 rounded-[16px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3">
                <div className="min-w-0 flex-1 space-y-2.5">
                  <LocationAutocomplete
                    placeholder="Your current location"
                    value={effectiveOrigin}
                    onChange={setManualOrigin}
                    dotColor="green"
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
                  aria-label="Swap locations"
                  className="btn-press flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-[var(--border-subtle)] bg-[var(--bg-subtle)] text-[var(--text-ink)]"
                >
                  <ArrowUpDown className="h-4 w-4" />
                </button>
              </div>

              {mode === "find" && (
                <p className="px-1 text-[12px] text-[var(--text-muted)]">
                  We match drivers passing near your location. Once you request
                  a seat, the driver confirms your exact pickup point.
                </p>
              )}

              <div className="flex flex-wrap gap-2 pt-1">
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
                      setDest(loc);
                    }}
                    className="btn-press min-h-[38px] rounded-full border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3.5 text-xs font-medium text-[var(--text-ink)]"
                  >
                    {preset.shortLabel}
                  </button>
                ))}
              </div>
            </div>

            <button
              type="submit"
              className="btn-press flex min-h-[52px] w-full items-center justify-center gap-2 rounded-full bg-[var(--primary)] text-[14px] font-semibold text-[var(--on-primary)]"
            >
              {mode === "offer" ? "Continue to Offer Ride" : "Find Matching Rides"}
              <ArrowRight className="h-4 w-4" />
            </button>
          </form>
        </div>
      )}
    </div>
  );
}
