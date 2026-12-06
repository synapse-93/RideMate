"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import {
  ArrowUpDown,
  ChevronRight,
  Clock,
  LocateFixed,
  PlusCircle,
  Search,
  ShieldCheck,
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
import { useCurrentUser } from "@/lib/useCurrentUser";

const SAVED_CAMPUS_STOPS = [
  { id: "rvce", title: "RVCE Campus", sub: "Mysore Road · Major hub" },
  {
    id: "indiranagar",
    title: "Indiranagar Metro",
    sub: "100 Ft Rd · Purple Line",
  },
  { id: "pesu", title: "PES University", sub: "Outer Ring Rd · Banashankari" },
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
  const { user } = useCurrentUser();
  const [detent, setDetent] = useState<SheetDetent>("collapsed");
  const [searchSheetOpen, setSearchSheetOpen] = useState(false);
  const [origin, setOrigin] = useState<SelectedLocation | null>(null);
  const [dest, setDest] = useState<SelectedLocation | null>(null);
  const [locatingQuickGps, setLocatingQuickGps] = useState(false);

  const bottomPaddingPx = detent === "collapsed" ? 275 : 440;

  function handleSwap(): void {
    void hapticImpact("light");
    const prev = origin;
    setOrigin(dest);
    setDest(prev);
  }

  function handleSearch(e: FormEvent): void {
    e.preventDefault();
    void hapticImpact("medium");
    setSearchSheetOpen(false);
    router.push(buildFindUrl(origin, dest));
  }

  async function handleQuickGpsPickup(): Promise<void> {
    if (locatingQuickGps) return;
    setLocatingQuickGps(true);
    void hapticImpact("light");
    try {
      const resolved = await getCurrentLocationWithLabel({ timeoutMs: 6500 });
      if (resolved) {
        setOrigin({
          label: resolved.label,
          lat: resolved.lat,
          lng: resolved.lng,
        });
      }
      setSearchSheetOpen(true);
    } finally {
      setLocatingQuickGps(false);
    }
  }

  return (
    <div className="relative h-[100dvh] w-full overflow-hidden">
      {/* LAYER 0: Full-Bleed MapLibre GL Vector Map */}
      <RideMap
        origin={
          origin ?? {
            lat: BENGALURU_CENTER.lat,
            lng: BENGALURU_CENTER.lng,
            label: "Bengaluru Campus Corridor",
          }
        }
        dest={dest}
        onGpsLocate={(loc) =>
          setOrigin({ label: loc.label, lat: loc.lat, lng: loc.lng })
        }
        bottomPaddingPx={bottomPaddingPx}
        topPaddingPx={68}
        frameClassName=""
        heightClassName="h-full"
      />

      {/* LAYER 1: 2-Detent Draggable Uber/Rapido Thumb-Zone Sheet */}
      <BottomSheet
        detent={detent}
        onDetentChange={setDetent}
        collapsedHeightPx={210}
        expandedHeightVh={68}
        bottomOffsetPx={64}
        header={
          <div className="flex items-center justify-between gap-2 px-0.5">
            {user ? (
              <p className="truncate text-xs font-semibold text-[var(--text-muted)]">
                Hi,{" "}
                <strong className="text-[var(--text-ink)]">
                  {user.fullName.split(" ")[0]}
                </strong>
                {user.username ? ` · @${user.username}` : ""}
              </p>
            ) : (
              <Link
                href="/login"
                onPointerDown={(e) => e.stopPropagation()}
                className="text-xs font-bold text-[var(--accent-signal)]"
              >
                Sign in with college account →
              </Link>
            )}
            <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-[var(--verified-green)]/12 px-2 py-0.5 font-mono text-[10px] font-bold uppercase tracking-wider text-[var(--verified-green)]">
              <ShieldCheck className="h-3 w-3" />
              Fuel Split
            </span>
          </div>
        }
      >
        <div className="space-y-4 pt-1">
          {/* Signature "Where to?" Pill Search Trigger + Quick Offer Pill */}
          <div className="flex h-[54px] items-center justify-between gap-2 rounded-full bg-[var(--bg-subtle)] pl-4 pr-2">
            <button
              type="button"
              onClick={() => {
                void hapticImpact("light");
                setSearchSheetOpen(true);
              }}
              className="btn-press flex min-w-0 flex-1 items-center gap-3 text-left"
            >
              <Search className="h-5 w-5 shrink-0 stroke-[2.4] text-[var(--text-ink)]" />
              <span className="truncate text-base font-extrabold tracking-tight text-[var(--text-ink)]">
                {dest ? dest.label.split(",")[0] : "Where to?"}
              </span>
            </button>

            <Link
              href="/offer"
              onClick={() => void hapticImpact("light")}
              className="btn-press inline-flex h-10 shrink-0 items-center gap-1.5 rounded-full bg-[var(--bg-surface)] px-3.5 text-xs font-bold text-[var(--text-ink)] shadow-2xs"
            >
              <PlusCircle className="h-3.5 w-3.5 text-[var(--accent-signal)]" />
              Offer
            </Link>
          </div>

          {/* 1-Tap Live GPS Pickup Row */}
          <button
            type="button"
            onClick={() => void handleQuickGpsPickup()}
            className="btn-press flex min-h-[48px] w-full items-center justify-between gap-3 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)]/70 px-3.5 py-2.5 text-left"
          >
            <span className="flex min-w-0 items-center gap-2.5">
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[var(--accent-signal)]/12 text-[var(--accent-signal)]">
                <LocateFixed className="h-4 w-4" />
              </span>
              <span className="min-w-0">
                <span className="block truncate text-xs font-extrabold text-[var(--text-ink)]">
                  {locatingQuickGps
                    ? "Detecting your live GPS location…"
                    : origin
                    ? `Pickup: ${origin.label.split(",")[0]}`
                    : "Use my current location"}
                </span>
                <span className="block truncate text-[11px] text-[var(--text-muted)]">
                  {origin
                    ? "Tap to change pickup or destination"
                    : "Fastest way to match nearby student drivers"}
                </span>
              </span>
            </span>
            <ChevronRight className="h-4 w-4 shrink-0 text-[var(--text-muted)]" />
          </button>

          {/* Saved Campus & Metro Quick Stops (revealed cleanly when expanded) */}
          <div className={`space-y-1 pt-4 transition-opacity duration-200 ${detent === "expanded" ? "opacity-100" : "opacity-0 pointer-events-none"}`}>
            <p className="px-1 text-[11px] font-bold uppercase tracking-wider text-[var(--text-muted)]">
              Campus &amp; Metro Hubs
            </p>
            <div className="divide-y divide-[var(--border-subtle)]">
              {SAVED_CAMPUS_STOPS.map((stop) => {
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
                    className="btn-press flex min-h-[54px] w-full items-center justify-between gap-3 py-2.5 text-left"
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

      {/* Full-Height Route Picker Modal when "Where to?" is tapped */}
      {searchSheetOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Plan your campus ride"
          className="fixed inset-0 z-50 mx-auto flex max-w-[430px] flex-col bg-[var(--bg-canvas)] pt-safe"
        >
          <div className="flex items-center justify-between border-b border-[var(--border-subtle)] bg-[var(--bg-surface)] px-4 py-3">
            <h2 className="text-base font-extrabold tracking-tight text-[var(--text-ink)]">
              Plan your ride
            </h2>
            <button
              type="button"
              onClick={() => setSearchSheetOpen(false)}
              aria-label="Close route search"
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
                    placeholder="Pickup (GPS or Bengaluru stop)"
                    value={origin}
                    onChange={setOrigin}
                    dotColor="orange"
                    allowCurrentLocation
                    compact
                  />
                  <LocationAutocomplete
                    placeholder="Where to? (Campus, Metro, Hub)"
                    value={dest}
                    onChange={setDest}
                    dotColor="ink"
                    compact
                  />
                </div>
                <button
                  type="button"
                  onClick={handleSwap}
                  aria-label="Swap pickup and destination"
                  className="btn-press flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-[var(--border-subtle)] bg-[var(--bg-canvas)] text-[var(--text-ink)]"
                >
                  <ArrowUpDown className="h-4 w-4" />
                </button>
              </div>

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
              className="btn-press flex min-h-[52px] w-full items-center justify-center gap-2 rounded-2xl bg-[var(--accent-signal)] text-sm font-extrabold text-white shadow-[0_10px_24px_-8px_rgba(255,90,38,0.5)] active:bg-[var(--accent-signal-hover)]"
            >
              <Search className="h-4 w-4" />
              Find Matching Student Rides
            </button>
          </form>
        </div>
      )}
    </div>
  );
}
