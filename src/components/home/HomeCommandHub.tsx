"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState, type FormEvent } from "react";
import {
  ArrowRight,
  ArrowUpDown,
  Car,
  Compass,
  Fuel,
  PlusCircle,
  Search,
  ShieldAlert,
  Sparkles,
} from "lucide-react";
import {
  LocationAutocomplete,
  type SelectedLocation,
} from "@/components/map/LocationAutocomplete";
import { CAMPUS_PRESETS } from "@/lib/presets";
import { getBengaluruGreeting } from "@/lib/format";

interface CorridorCard {
  id: string;
  fromName: string;
  toName: string;
  fromPresetId: string;
  toPresetId: string;
  distanceKm: string;
  durationMin: string;
  fareInr: string;
  autoCompare: string;
  tag: string;
}

const LIVE_CORRIDORS: ReadonlyArray<CorridorCard> = [
  {
    id: "indiranagar-rvce",
    fromName: "Indiranagar Metro",
    toName: "RVCE Campus",
    fromPresetId: "indiranagar",
    toPresetId: "rvce",
    distanceKm: "18.5 km",
    durationMin: "46 min",
    fareInr: "₹35",
    autoCompare: "~₹275 Auto",
    tag: "Direct route",
  },
  {
    id: "jayanagar-rvce",
    fromName: "Jayanagar 4th Block",
    toName: "RVCE Campus",
    fromPresetId: "jayanagar",
    toPresetId: "rvce",
    distanceKm: "12.4 km",
    durationMin: "31 min",
    fareInr: "₹15",
    autoCompare: "~₹185 Auto",
    tag: "Morning hub",
  },
  {
    id: "koramangala-pesu",
    fromName: "Koramangala Sony World",
    toName: "PES University",
    fromPresetId: "koramangala",
    toPresetId: "pesu",
    distanceKm: "12.8 km",
    durationMin: "32 min",
    fareInr: "₹25",
    autoCompare: "~₹190 Auto",
    tag: "Outer Ring Rd",
  },
  {
    id: "bmsce-ecity",
    fromName: "BMSCE Basavanagudi",
    toName: "Electronic City Ph 1",
    fromPresetId: "bmsce",
    toPresetId: "ecity",
    distanceKm: "17.2 km",
    durationMin: "43 min",
    fareInr: "₹20",
    autoCompare: "~₹260 Auto",
    tag: "Evening return",
  },
];

const QUICK_DROP_PRESETS = ["rvce", "pesu", "bmsce", "indiranagar", "silkboard", "ecity"] as const;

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

function getPresetById(id: string): SelectedLocation | null {
  const found = CAMPUS_PRESETS.find((p) => p.id === id);
  if (!found) return null;
  return { label: found.label, lat: found.lat, lng: found.lng };
}

export function HomeCommandHub() {
  const router = useRouter();
  const [mode, setMode] = useState<"RIDER" | "DRIVER">("RIDER");
  const [origin, setOrigin] = useState<SelectedLocation | null>(null);
  const [dest, setDest] = useState<SelectedLocation | null>(null);
  const [swappedCount, setSwappedCount] = useState(0);

  const greeting = useMemo(() => getBengaluruGreeting(), []);

  function handleSwap(): void {
    const prevOrigin = origin;
    setOrigin(dest);
    setDest(prevOrigin);
    setSwappedCount((c) => c + 1);
  }

  function handleSearch(e: FormEvent): void {
    e.preventDefault();
    router.push(buildFindUrl(origin, dest));
  }

  return (
    <div className="space-y-5 pt-1">
      {/* Rapido / Uber P2P Greeting */}
      <section className="animate-fade-up space-y-3">
        <div className="space-y-1">
          <h1 className="text-[28px] font-extrabold tracking-[-0.035em] leading-[1.08] text-[var(--text-ink)]">
            {greeting.headline}
          </h1>
          <p className="text-xs leading-relaxed text-[var(--text-muted)]">
            {greeting.subline}
          </p>
        </div>

        {/* Peer-to-Peer Role Switcher (Rider vs Driver — eliminates duplicate CTAs) */}
        <div className="grid grid-cols-2 gap-1 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-1 shadow-2xs">
          <button
            type="button"
            onClick={() => setMode("RIDER")}
            className={`btn-press min-h-[42px] inline-flex items-center justify-center gap-1.5 rounded-xl text-xs font-bold ${
              mode === "RIDER"
                ? "pill-settle bg-[var(--text-ink)] text-[var(--bg-surface)]"
                : "text-[var(--text-muted)]"
            }`}
          >
            <Compass className="h-3.5 w-3.5" />
            Catch a Ride
          </button>
          <button
            type="button"
            onClick={() => setMode("DRIVER")}
            className={`btn-press min-h-[42px] inline-flex items-center justify-center gap-1.5 rounded-xl text-xs font-bold ${
              mode === "DRIVER"
                ? "pill-settle bg-[var(--text-ink)] text-[var(--bg-surface)]"
                : "text-[var(--text-muted)]"
            }`}
          >
            <Car className="h-3.5 w-3.5" />
            Offer Seats
          </button>
        </div>

        {mode === "RIDER" ? (
          <form
            onSubmit={handleSearch}
            className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3.5 space-y-3 shadow-xs"
          >
            <div className="relative space-y-2 pr-11">
              <div className="relative focus-within:z-30">
                <LocationAutocomplete
                  placeholder="Pickup gate or metro…"
                  value={origin}
                  onChange={setOrigin}
                  compact
                  dotColor="orange"
                />
              </div>
              <div className="relative focus-within:z-30">
                <LocationAutocomplete
                  placeholder="Where to? (RVCE, PESU, Silk Board…)"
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
                title="Swap stops"
                className="btn-press absolute right-0 top-1/2 -translate-y-1/2 flex h-9 w-9 items-center justify-center rounded-full border border-[var(--border-subtle)] bg-[var(--bg-subtle)] text-[var(--text-ink)]"
              >
                <ArrowUpDown
                  className="h-4 w-4 transition-transform duration-300 ease-out"
                  style={{ transform: `rotate(${swappedCount * 180}deg)` }}
                />
              </button>
            </div>

            {/* One-Tap Destination Chips (Rapido-style quick picks) */}
            <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar touch-pan-x pb-0.5">
              {QUICK_DROP_PRESETS.map((id) => {
                const preset = CAMPUS_PRESETS.find((p) => p.id === id);
                if (!preset) return null;
                const active = dest?.label === preset.label;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() =>
                      setDest({
                        label: preset.label,
                        lat: preset.lat,
                        lng: preset.lng,
                      })
                    }
                    className={`btn-press shrink-0 min-h-[32px] rounded-full border px-3 text-[11px] font-bold ${
                      active
                        ? "border-[var(--accent-signal)] bg-[var(--accent-signal)]/12 text-[var(--accent-signal)]"
                        : "border-[var(--border-subtle)] bg-[var(--bg-subtle)]/65 text-[var(--text-muted)]"
                    }`}
                  >
                    {preset.shortLabel}
                  </button>
                );
              })}
            </div>

            <button
              type="submit"
              className="btn-press flex w-full min-h-[48px] items-center justify-center gap-2 rounded-xl bg-[var(--accent-signal)] px-4 text-sm font-bold text-white active:bg-[var(--accent-signal-hover)] shadow-xs"
            >
              <Search className="h-4 w-4" />
              Find Student Rides
            </button>
          </form>
        ) : (
          <div className="card-enter rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 space-y-3.5 shadow-xs">
            <div className="flex items-start justify-between gap-3">
              <div className="space-y-1">
                <p className="text-sm font-extrabold text-[var(--text-ink)]">
                  Empty seats on your commute?
                </p>
                <p className="text-xs leading-relaxed text-[var(--text-muted)]">
                  Tap A &amp; B on the Bengaluru map, pick open seats, and
                  automatically split fuel costs fairly with classmates.
                </p>
              </div>
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[var(--accent-signal)]/12 text-[var(--accent-signal)]">
                <Fuel className="h-5 w-5" />
              </span>
            </div>

            <div className="grid grid-cols-2 gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-subtle)]/60 p-3 text-xs">
              <div>
                <p className="text-[10px] font-bold uppercase tracking-wider text-[var(--text-muted)]">
                  Fuel Split Formula
                </p>
                <p className="font-mono font-bold text-[var(--text-ink)] mt-0.5">
                  Car ₹8/km · Bike ₹3.5/km
                </p>
              </div>
              <div className="text-right">
                <p className="text-[10px] font-bold uppercase tracking-wider text-[var(--text-muted)]">
                  Verification
                </p>
                <p className="font-bold text-[var(--verified-green)] mt-0.5">
                  College ID Peers
                </p>
              </div>
            </div>

            <Link
              href="/offer"
              className="btn-press flex w-full min-h-[48px] items-center justify-center gap-2 rounded-xl bg-[var(--accent-signal)] px-4 text-sm font-bold text-white active:bg-[var(--accent-signal-hover)] shadow-xs"
            >
              <PlusCircle className="h-4 w-4" />
              Pin Route &amp; Offer Seats
            </Link>
          </div>
        )}
      </section>

      {/* Horizontal Snap Carousel — Live Campus Corridors */}
      <section className="space-y-2.5">
        <div className="flex items-end justify-between">
          <div>
            <h2 className="text-base font-extrabold tracking-[-0.02em]">
              Popular Campus Corridors
            </h2>
            <p className="text-xs text-[var(--text-muted)]">
              Swipe and tap any route to view live peer rides.
            </p>
          </div>
          <Link
            href="/find"
            className="text-xs font-bold text-[var(--accent-signal)] inline-flex items-center gap-1 min-h-[32px]"
          >
            See all
            <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        </div>

        <div className="-mx-4 px-4 flex gap-3 overflow-x-auto snap-x snap-mandatory touch-pan-x no-scrollbar pb-1">
          {LIVE_CORRIDORS.map((corridor, idx) => {
            const href = buildFindUrl(
              getPresetById(corridor.fromPresetId),
              getPresetById(corridor.toPresetId)
            );
            return (
              <Link
                key={corridor.id}
                href={href}
                style={{ animationDelay: `${idx * 40}ms` }}
                className="animate-fade-up card-lift snap-start shrink-0 w-[272px] rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 flex flex-col justify-between gap-3"
              >
                <div className="flex items-start justify-between gap-2">
                  <span className="rounded-full bg-[var(--bg-subtle)] px-2.5 py-0.5 text-[10px] font-bold text-[var(--text-muted)]">
                    {corridor.tag}
                  </span>
                  <div className="text-right">
                    <span className="font-mono text-lg font-extrabold text-[var(--text-ink)]">
                      {corridor.fareInr}
                    </span>
                    <span className="inline-flex items-center gap-0.5 ml-1 rounded-full bg-amber-500/12 px-1.5 py-0.5 font-mono text-[10px] font-bold text-amber-800 dark:text-amber-300">
                      <Sparkles className="h-2.5 w-2.5" />
                      {corridor.autoCompare}
                    </span>
                  </div>
                </div>

                <div className="relative pl-4 space-y-1.5">
                  <span className="absolute left-[4px] top-2 bottom-2 border-l-2 border-dotted border-[var(--border-subtle)]" />
                  <div className="relative">
                    <span className="absolute -left-4 top-1.5 h-2 w-2 rounded-full bg-[var(--accent-signal)]" />
                    <p className="text-xs font-bold text-[var(--text-ink)] truncate">
                      {corridor.fromName}
                    </p>
                  </div>
                  <div className="relative">
                    <span className="absolute -left-4 top-1.5 h-2 w-2 rounded-full bg-[var(--text-ink)]" />
                    <p className="text-xs font-bold text-[var(--text-ink)] truncate">
                      {corridor.toName}
                    </p>
                  </div>
                </div>

                <div className="flex items-center justify-between border-t border-dashed border-[var(--border-subtle)] pt-2.5 text-[11px] font-mono text-[var(--text-muted)]">
                  <span>
                    {corridor.distanceKm} · {corridor.durationMin}
                  </span>
                  <span className="inline-flex items-center gap-1 font-sans font-bold text-[var(--accent-signal)]">
                    Check seats <ArrowRight className="h-3 w-3" />
                  </span>
                </div>
              </Link>
            );
          })}
        </div>
      </section>

      {/* @username Emergency Safety Circle Quick Link */}
      <section>
        <Link
          href="/profile#sos-circle"
          className="card-lift flex items-center justify-between gap-3 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-4 py-3.5"
        >
          <div className="flex items-center gap-3 min-w-0">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-rose-500/12 text-rose-600 dark:text-rose-400">
              <ShieldAlert className="h-4 w-4" />
            </span>
            <div className="min-w-0">
              <p className="text-xs font-bold text-[var(--text-ink)]">
                @username SOS Safety Circle
              </p>
              <p className="text-[11px] text-[var(--text-muted)] truncate">
                Add classmates by @username to receive live SOS alerts &amp;
                rings in-app.
              </p>
            </div>
          </div>
          <ArrowRight className="h-4 w-4 shrink-0 text-[var(--text-muted)]" />
        </Link>
      </section>
    </div>
  );
}
