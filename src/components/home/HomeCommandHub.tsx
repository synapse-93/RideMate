"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import {
  ArrowRight,
  ArrowUpDown,
  Car,
  CheckCircle2,
  Compass,
  Search,
  ShieldCheck,
  Ticket,
} from "lucide-react";
import {
  LocationAutocomplete,
  type SelectedLocation,
} from "@/components/map/LocationAutocomplete";
import { CAMPUS_PRESETS } from "@/lib/presets";

interface CorridorCard {
  id: string;
  fromName: string;
  toName: string;
  fromPresetId: string;
  toPresetId: string;
  distanceKm: string;
  durationMin: string;
  fareInr: string;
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
    tag: "Evening return",
  },
];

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
  const [origin, setOrigin] = useState<SelectedLocation | null>(null);
  const [dest, setDest] = useState<SelectedLocation | null>(null);
  const [swappedCount, setSwappedCount] = useState(0);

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
    <div className="space-y-6 pt-1">
      {/* Compact Mobile Hero + Quick Route Card */}
      <section className="animate-fade-up space-y-4">
        <div className="space-y-2">
          <h1 className="text-[28px] font-extrabold tracking-[-0.035em] leading-[1.08] text-[var(--text-ink)]">
            Catch a ride to campus.
          </h1>
          <p className="text-sm leading-relaxed text-[var(--text-muted)]">
            Split daily Bengaluru commutes with verified college students heading
            your way.
          </p>
          <div className="inline-flex items-center gap-1.5 rounded-full border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 py-1 text-[11px] font-semibold text-[var(--text-muted)]">
            <CheckCircle2 className="h-3.5 w-3.5 text-[var(--verified-green)]" />
            Verified campus rides · Fair fuel split
          </div>
        </div>

        {/* Connected Origin / Destination Card with Integrated Right Swap */}
        <form
          onSubmit={handleSearch}
          className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3 space-y-3 shadow-xs"
        >
          <div className="relative space-y-2 pr-11">
            <LocationAutocomplete
              placeholder="Leaving from…"
              value={origin}
              onChange={setOrigin}
              compact
              dotColor="orange"
            />
            <LocationAutocomplete
              placeholder="Going to campus…"
              value={dest}
              onChange={setDest}
              compact
              dotColor="ink"
            />

            <button
              type="button"
              onClick={handleSwap}
              aria-label="Swap start and destination"
              title="Swap stops"
              className="btn-press absolute right-0 top-1/2 -translate-y-1/2 flex h-9 w-9 items-center justify-center rounded-full border border-[var(--border-subtle)] bg-[var(--bg-subtle)] text-[var(--text-ink)] active:border-[var(--accent-signal)]"
            >
              <ArrowUpDown
                className="h-4 w-4 transition-transform duration-300 ease-out"
                style={{ transform: `rotate(${swappedCount * 180}deg)` }}
              />
            </button>
          </div>

          <button
            type="submit"
            className="btn-press flex w-full min-h-[48px] items-center justify-center gap-2 rounded-xl bg-[var(--accent-signal)] px-4 text-sm font-bold text-white active:bg-[var(--accent-signal-hover)] shadow-xs"
          >
            <Search className="h-4 w-4" />
            Find Open Rides
          </button>
        </form>

        {/* Thumb-Friendly Quick Shortcut Strip */}
        <div className="grid grid-cols-3 gap-2">
          <Link
            href="/find"
            className="btn-press flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 text-xs font-bold text-[var(--text-ink)]"
          >
            <Compass className="h-3.5 w-3.5 text-[var(--accent-signal)] shrink-0" />
            Browse
          </Link>
          <Link
            href="/offer"
            className="btn-press flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 text-xs font-bold text-[var(--text-ink)]"
          >
            <Car className="h-3.5 w-3.5 text-[var(--accent-signal)] shrink-0" />
            Offer Seat
          </Link>
          <Link
            href="/trips"
            className="btn-press flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 text-xs font-bold text-[var(--text-ink)]"
          >
            <Ticket className="h-3.5 w-3.5 text-[var(--verified-green)] shrink-0" />
            My Trips
          </Link>
        </div>
      </section>

      {/* Horizontal Snap Carousel of Live Campus Corridors */}
      <section className="space-y-3">
        <div className="flex items-end justify-between">
          <div>
            <h2 className="text-base font-extrabold tracking-[-0.02em]">
              Live Campus Corridors
            </h2>
            <p className="text-xs text-[var(--text-muted)]">
              Swipe corridors and tap to view open seats.
            </p>
          </div>
          <Link
            href="/find"
            className="text-xs font-bold text-[var(--accent-signal)] inline-flex items-center gap-1 min-h-[32px]"
          >
            All rides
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
                className="animate-fade-up card-lift snap-start shrink-0 w-[276px] rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 flex flex-col justify-between gap-3"
              >
                <div className="flex items-start justify-between gap-2">
                  <span className="rounded-full bg-[var(--bg-subtle)] px-2.5 py-0.5 text-[10px] font-bold text-[var(--text-muted)]">
                    {corridor.tag}
                  </span>
                  <div className="text-right">
                    <span className="font-mono text-lg font-extrabold text-[var(--text-ink)]">
                      {corridor.fareInr}
                    </span>
                    <span className="block text-[10px] text-[var(--text-muted)]">
                      est. split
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
                    Open <ArrowRight className="h-3 w-3" />
                  </span>
                </div>
              </Link>
            );
          })}
        </div>
      </section>

      {/* Compact Driver CTA & Safety Assurance Strip */}
      <section className="space-y-3">
        <Link
          href="/offer"
          className="card-lift flex items-center justify-between gap-3 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-subtle)] p-4"
        >
          <div className="flex items-center gap-3 min-w-0">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] text-[var(--accent-signal)]">
              <Car className="h-5 w-5" />
            </span>
            <div className="min-w-0">
              <p className="text-sm font-bold text-[var(--text-ink)]">
                Driving to college today?
              </p>
              <p className="text-xs text-[var(--text-muted)] line-clamp-2">
                Post empty seats in 20 seconds and split fuel fairly.
              </p>
            </div>
          </div>
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[var(--accent-signal)] text-white">
            <ArrowRight className="h-4 w-4" />
          </span>
        </Link>

        <div className="flex items-center justify-between gap-2 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3.5 py-2.5 text-[11px] font-medium text-[var(--text-muted)]">
          <span className="inline-flex items-center gap-1.5">
            <ShieldCheck className="h-3.5 w-3.5 text-[var(--verified-green)] shrink-0" />
            College ID &amp; Women-Only filters
          </span>
          <span className="font-mono font-bold text-[var(--text-ink)]">
            2s Hold SOS
          </span>
        </div>
      </section>
    </div>
  );
}
