"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState, type FormEvent } from "react";
import {
  ArrowRight,
  ArrowUpDown,
  Car,
  ChevronRight,
  Compass,
  MapPin,
  PlusCircle,
  Search,
} from "lucide-react";
import {
  LocationAutocomplete,
  type SelectedLocation,
} from "@/components/map/LocationAutocomplete";
import { CAMPUS_PRESETS } from "@/lib/presets";
import { getBengaluruGreeting } from "@/lib/format";

interface CorridorItem {
  id: string;
  fromName: string;
  toName: string;
  fromPresetId: string;
  toPresetId: string;
  distanceKm: string;
  fareInr: string;
}

interface HomeMeUser {
  id: string;
  fullName: string;
  username?: string | null;
  role: string;
}

const POPULAR_CORRIDORS: ReadonlyArray<CorridorItem> = [
  {
    id: "indiranagar-rvce",
    fromName: "Indiranagar Metro",
    toName: "RVCE Campus",
    fromPresetId: "indiranagar",
    toPresetId: "rvce",
    distanceKm: "18.5 km",
    fareInr: "₹35",
  },
  {
    id: "jayanagar-rvce",
    fromName: "Jayanagar 4th Block",
    toName: "RVCE Campus",
    fromPresetId: "jayanagar",
    toPresetId: "rvce",
    distanceKm: "12.4 km",
    fareInr: "₹15",
  },
  {
    id: "koramangala-pesu",
    fromName: "Koramangala",
    toName: "PES University",
    fromPresetId: "koramangala",
    toPresetId: "pesu",
    distanceKm: "12.8 km",
    fareInr: "₹25",
  },
  {
    id: "bmsce-ecity",
    fromName: "BMSCE",
    toName: "Electronic City",
    fromPresetId: "bmsce",
    toPresetId: "ecity",
    distanceKm: "17.2 km",
    fareInr: "₹20",
  },
];

const QUICK_DEST_IDS = ["rvce", "pesu", "bmsce", "indiranagar", "ecity"] as const;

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
  const [me, setMe] = useState<HomeMeUser | null>(null);
  const [mode, setMode] = useState<"RIDER" | "DRIVER">("RIDER");
  const [origin, setOrigin] = useState<SelectedLocation | null>(null);
  const [dest, setDest] = useState<SelectedLocation | null>(null);
  const [swappedCount, setSwappedCount] = useState(0);

  const greeting = useMemo(() => getBengaluruGreeting(), []);

  useEffect(() => {
    let cancelled = false;
    async function loadMe(): Promise<void> {
      try {
        const res = await fetch("/api/auth/me", { cache: "no-store" });
        if (!cancelled && res.ok) {
          const data = (await res.json()) as { user: HomeMeUser | null };
          setMe(data.user ?? null);
        }
      } catch {
        // Ignore
      }
    }
    void loadMe();
    return () => {
      cancelled = true;
    };
  }, []);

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
    <div className="space-y-7 pt-1">
      {/* 1. Open, Uncluttered Greeting + Clear Signed-In Indicator */}
      <section className="animate-fade-up space-y-2">
        <div className="flex items-center justify-between gap-2">
          {me ? (
            <Link
              href="/profile"
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--text-muted)]"
            >
              <span className="h-2 w-2 rounded-full bg-[var(--verified-green)]" />
              <span>
                Signed in as{" "}
                <strong className="text-[var(--text-ink)]">
                  {me.fullName.split(" ")[0]}
                </strong>
                {me.username ? ` (@${me.username})` : ""}
              </span>
            </Link>
          ) : (
            <Link
              href="/login"
              className="inline-flex items-center gap-1 text-xs font-bold text-[var(--accent-signal)]"
            >
              Sign in as student or tester →
            </Link>
          )}
        </div>

        <h1 className="text-[28px] font-extrabold tracking-[-0.035em] leading-[1.08] text-[var(--text-ink)]">
          {greeting.headline}
        </h1>
        <p className="text-xs leading-relaxed text-[var(--text-muted)]">
          {greeting.subline}
        </p>
      </section>

      {/* 2. Single Primary Launcher Card */}
      <section className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 space-y-4 shadow-xs">
        <div className="grid grid-cols-2 gap-1 rounded-xl bg-[var(--bg-subtle)] p-1">
          <button
            type="button"
            onClick={() => setMode("RIDER")}
            className={`btn-press min-h-[40px] inline-flex items-center justify-center gap-1.5 rounded-lg text-xs font-bold ${
              mode === "RIDER"
                ? "pill-settle bg-[var(--bg-surface)] text-[var(--text-ink)] shadow-2xs"
                : "text-[var(--text-muted)]"
            }`}
          >
            <Compass className="h-3.5 w-3.5 text-[var(--accent-signal)]" />
            Find a Ride
          </button>
          <button
            type="button"
            onClick={() => setMode("DRIVER")}
            className={`btn-press min-h-[40px] inline-flex items-center justify-center gap-1.5 rounded-lg text-xs font-bold ${
              mode === "DRIVER"
                ? "pill-settle bg-[var(--bg-surface)] text-[var(--text-ink)] shadow-2xs"
                : "text-[var(--text-muted)]"
            }`}
          >
            <Car className="h-3.5 w-3.5 text-[var(--accent-signal)]" />
            Offer Seats
          </button>
        </div>

        {mode === "RIDER" ? (
          <form onSubmit={handleSearch} className="space-y-3">
            <div className="relative space-y-2 pr-11">
              <div className="relative focus-within:z-30">
                <LocationAutocomplete
                  placeholder="Pickup stop or metro…"
                  value={origin}
                  onChange={setOrigin}
                  compact
                  dotColor="orange"
                />
              </div>
              <div className="relative focus-within:z-30">
                <LocationAutocomplete
                  placeholder="Where to? (Campus or area)"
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

            <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar touch-pan-x">
              {QUICK_DEST_IDS.map((id) => {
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
                        ? "border-[var(--accent-signal)] bg-[var(--accent-signal)]/10 text-[var(--accent-signal)]"
                        : "border-[var(--border-subtle)] bg-[var(--bg-subtle)]/60 text-[var(--text-muted)]"
                    }`}
                  >
                    {preset.shortLabel}
                  </button>
                );
              })}
            </div>

            <button
              type="submit"
              className="btn-press flex w-full min-h-[48px] items-center justify-center gap-2 rounded-xl bg-[var(--accent-signal)] px-4 text-sm font-bold text-white active:bg-[var(--accent-signal-hover)]"
            >
              <Search className="h-4 w-4" />
              Find Rides
            </button>
          </form>
        ) : (
          <div className="space-y-3 pt-1">
            <p className="text-xs leading-relaxed text-[var(--text-muted)]">
              Driving to college today? Pin your route on the map and split
              fuel fairly with verified students along the way.
            </p>
            <Link
              href="/offer"
              className="btn-press flex w-full min-h-[48px] items-center justify-center gap-2 rounded-xl bg-[var(--accent-signal)] px-4 text-sm font-bold text-white active:bg-[var(--accent-signal-hover)]"
            >
              <PlusCircle className="h-4 w-4" />
              Pin Route &amp; Offer Seats
            </Link>
          </div>
        )}
      </section>

      {/* 3. Flat, Airy Corridor Shortcuts (Rapido/Uber Saved Places Style) */}
      <section className="space-y-2">
        <div className="flex items-center justify-between px-0.5">
          <h2 className="text-xs font-bold uppercase tracking-wider text-[var(--text-muted)]">
            Popular Campus Routes
          </h2>
          <Link
            href="/find"
            className="text-xs font-bold text-[var(--accent-signal)] inline-flex items-center gap-0.5"
          >
            All rides
            <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        </div>

        <div className="divide-y divide-[var(--border-subtle)] rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)]">
          {POPULAR_CORRIDORS.map((corridor) => {
            const href = buildFindUrl(
              getPresetById(corridor.fromPresetId),
              getPresetById(corridor.toPresetId)
            );
            return (
              <Link
                key={corridor.id}
                href={href}
                className="btn-press flex min-h-[58px] items-center justify-between gap-3 px-4 py-3 active:bg-[var(--bg-subtle)]"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[var(--bg-subtle)] text-[var(--accent-signal)]">
                    <MapPin className="h-4 w-4" />
                  </span>
                  <div className="min-w-0">
                    <p className="text-xs font-bold text-[var(--text-ink)] truncate">
                      {corridor.fromName} → {corridor.toName}
                    </p>
                    <p className="font-mono text-[11px] text-[var(--text-muted)]">
                      {corridor.distanceKm} · est. {corridor.fareInr}/seat
                    </p>
                  </div>
                </div>
                <ChevronRight className="h-4 w-4 shrink-0 text-[var(--text-muted)]" />
              </Link>
            );
          })}
        </div>
      </section>
    </div>
  );
}
