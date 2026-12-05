"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState, type FormEvent } from "react";
import {
  ArrowUpDown,
  Car,
  ChevronRight,
  Clock,
  Compass,
  MapPin,
  PlusCircle,
  Search,
  X,
} from "lucide-react";
import { RideMap } from "@/components/map/RideMap";
import {
  LocationAutocomplete,
  type SelectedLocation,
} from "@/components/map/LocationAutocomplete";
import { BENGALURU_CENTER, CAMPUS_PRESETS } from "@/lib/presets";

interface HomeMeUser {
  id: string;
  fullName: string;
  username?: string | null;
}

const SAVED_CAMPUS_STOPS = [
  { id: "rvce", title: "RVCE Campus", sub: "Mysore Road · Major hub" },
  { id: "indiranagar", title: "Indiranagar Metro", sub: "100 Ft Rd · Purple Line" },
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
  const [me, setMe] = useState<HomeMeUser | null>(null);
  const [searchSheetOpen, setSearchSheetOpen] = useState(false);
  const [origin, setOrigin] = useState<SelectedLocation | null>(null);
  const [dest, setDest] = useState<SelectedLocation | null>(null);
  const [swappedCount, setSwappedCount] = useState(0);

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
    const prev = origin;
    setOrigin(dest);
    setDest(prev);
    setSwappedCount((c) => c + 1);
  }

  function handleSearch(e: FormEvent): void {
    e.preventDefault();
    setSearchSheetOpen(false);
    router.push(buildFindUrl(origin, dest));
  }

  return (
    <div className="relative flex flex-col min-h-[calc(100dvh-5rem)]">
      {/* LAYER 0: Full-Bleed Map Canvas (52% of screen, exact Uber/Rapido Home ratio) */}
      <div className="relative w-full">
        <RideMap
          origin={
            origin ?? {
              lat: BENGALURU_CENTER.lat,
              lng: BENGALURU_CENTER.lng,
              label: "Bengaluru Campus Corridor",
            }
          }
          dest={dest}
          frameClassName="border-b border-[var(--border-subtle)]"
          heightClassName="h-[48dvh] min-h-[290px]"
        />
      </div>

      {/* LAYER 2: Uber/Rapido Thumb-Zone Bottom Sheet */}
      <div className="relative z-20 -mt-6 flex-1 rounded-t-[28px] border-t border-[var(--border-subtle)] bg-[var(--bg-surface)] px-4 pt-2.5 pb-6 space-y-4 shadow-[0_-10px_28px_-14px_rgba(20,21,23,0.18)]">
        {/* Centered Grabber Handle */}
        <div className="flex justify-center">
          <span className="h-1 w-9 rounded-full bg-[var(--border-subtle)]" />
        </div>

        {/* Crisp Identity Strip (Tester clarity: who is signed in) */}
        <div className="flex items-center justify-between gap-2 px-0.5">
          {me ? (
            <p className="text-xs font-semibold text-[var(--text-muted)]">
              Hi,{" "}
              <strong className="text-[var(--text-ink)]">
                {me.fullName.split(" ")[0]}
              </strong>
              {me.username ? ` (@${me.username})` : ""}
            </p>
          ) : (
            <Link
              href="/login"
              className="text-xs font-bold text-[var(--accent-signal)]"
            >
              Tap to sign in as student or tester →
            </Link>
          )}
          <span className="font-mono text-[10px] font-bold uppercase tracking-wider text-[var(--verified-green)]">
            Zero Surge
          </span>
        </div>

        {/* Signature Uber "Where to?" Pill Search Trigger in Thumb Zone */}
        <div className="flex h-[54px] items-center justify-between gap-2 rounded-full bg-[var(--bg-subtle)] pl-4 pr-2">
          <button
            type="button"
            onClick={() => setSearchSheetOpen(true)}
            className="btn-press flex flex-1 min-w-0 items-center gap-3 text-left"
          >
            <Search className="h-5 w-5 shrink-0 text-[var(--text-ink)] stroke-[2.4]" />
            <span className="text-base font-extrabold tracking-tight text-[var(--text-ink)] truncate">
              Where to?
            </span>
          </button>

          <Link
            href="/offer"
            className="btn-press inline-flex h-9 shrink-0 items-center gap-1 rounded-full bg-[var(--bg-surface)] px-3.5 text-xs font-bold text-[var(--text-ink)] shadow-2xs"
          >
            <PlusCircle className="h-3.5 w-3.5 text-[var(--accent-signal)]" />
            Offer
          </Link>
        </div>

        {/* Minimal 2-Tile Mode Strip (Uber/Rapido Service Cards) */}
        <div className="grid grid-cols-2 gap-3">
          <Link
            href="/find"
            className="btn-press flex items-center gap-3 rounded-2xl bg-[var(--bg-subtle)]/75 p-3.5"
          >
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[var(--bg-surface)] text-[var(--accent-signal)] shadow-2xs">
              <Compass className="h-5 w-5" />
            </span>
            <div className="min-w-0">
              <p className="text-sm font-extrabold text-[var(--text-ink)]">
                Catch Ride
              </p>
              <p className="text-[11px] text-[var(--text-muted)] truncate">
                Split fuel cost
              </p>
            </div>
          </Link>

          <Link
            href="/offer"
            className="btn-press flex items-center gap-3 rounded-2xl bg-[var(--bg-subtle)]/75 p-3.5"
          >
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[var(--bg-surface)] text-[var(--text-ink)] shadow-2xs">
              <Car className="h-5 w-5" />
            </span>
            <div className="min-w-0">
              <p className="text-sm font-extrabold text-[var(--text-ink)]">
                Offer Seats
              </p>
              <p className="text-[11px] text-[var(--text-muted)] truncate">
                Share drive
              </p>
            </div>
          </Link>
        </div>

        {/* Clean Saved / Frequent Stops List (Zero nested boxes) */}
        <div className="divide-y divide-[var(--border-subtle)] pt-1">
          {SAVED_CAMPUS_STOPS.map((stop) => {
            const preset = CAMPUS_PRESETS.find((p) => p.id === stop.id);
            const href = preset
              ? buildFindUrl(null, {
                  label: preset.label,
                  lat: preset.lat,
                  lng: preset.lng,
                })
              : "/find";
            return (
              <Link
                key={stop.id}
                href={href}
                className="btn-press flex min-h-[54px] items-center justify-between gap-3 py-2.5"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[var(--bg-subtle)] text-[var(--text-ink)]">
                    <Clock className="h-4 w-4" />
                  </span>
                  <div className="min-w-0">
                    <p className="text-xs font-bold text-[var(--text-ink)] truncate">
                      {stop.title}
                    </p>
                    <p className="text-[11px] text-[var(--text-muted)] truncate">
                      {stop.sub}
                    </p>
                  </div>
                </div>
                <ChevronRight className="h-4 w-4 shrink-0 text-[var(--text-muted)]" />
              </Link>
            );
          })}
        </div>
      </div>

      {/* EXPANDED "WHERE TO?" DESTINATION SHEET (Uber Phase 2 Pattern) */}
      {searchSheetOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Plan your campus ride"
          className="fixed inset-0 z-50 mx-auto max-w-[430px] flex flex-col justify-end bg-black/45 backdrop-blur-[2px]"
        >
          <button
            type="button"
            aria-label="Close destination search"
            onClick={() => setSearchSheetOpen(false)}
            className="flex-1 w-full cursor-default"
          />
          <form
            onSubmit={handleSearch}
            className="sheet-enter rounded-t-[28px] border-t border-[var(--border-subtle)] bg-[var(--bg-surface)] px-4 pt-3 pb-[calc(1.5rem+env(safe-area-inset-bottom,0px))] shadow-2xl space-y-4 min-h-[72dvh] flex flex-col justify-between"
          >
            <div className="space-y-4">
              <div className="flex justify-center">
                <span className="h-1 w-9 rounded-full bg-[var(--border-subtle)]" />
              </div>

              <div className="flex items-center justify-between">
                <h2 className="text-lg font-extrabold tracking-tight">
                  Plan your ride
                </h2>
                <button
                  type="button"
                  onClick={() => setSearchSheetOpen(false)}
                  aria-label="Close"
                  className="flex h-9 w-9 items-center justify-center rounded-full bg-[var(--bg-subtle)] text-[var(--text-ink)]"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              {/* Connected Timeline Inputs */}
              <div className="relative pr-11 space-y-2.5">
                <div className="relative focus-within:z-30">
                  <LocationAutocomplete
                    placeholder="Pickup stop (or leave blank for all)"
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

              {/* One-Tap Campus Stops */}
              <div className="space-y-1.5">
                <p className="text-[11px] font-bold uppercase tracking-wider text-[var(--text-muted)]">
                  Quick Campus Picks
                </p>
                <div className="divide-y divide-[var(--border-subtle)]">
                  {CAMPUS_PRESETS.slice(0, 5).map((preset) => (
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
                      className="btn-press flex w-full min-h-[46px] items-center gap-3 py-2 text-left"
                    >
                      <MapPin className="h-4 w-4 shrink-0 text-[var(--accent-signal)]" />
                      <div className="min-w-0">
                        <p className="text-xs font-bold text-[var(--text-ink)] truncate">
                          {preset.shortLabel}
                        </p>
                        <p className="text-[11px] text-[var(--text-muted)] truncate">
                          {preset.label}
                        </p>
                      </div>
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <button
              type="submit"
              className="btn-press flex w-full min-h-[50px] items-center justify-center gap-2 rounded-2xl bg-[var(--accent-signal)] px-4 text-sm font-bold text-white shadow-sm"
            >
              <Search className="h-4 w-4" />
              Find Matching Rides
            </button>
          </form>
        </div>
      )}
    </div>
  );
}
