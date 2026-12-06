"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import {
  ArrowRight,
  BadgeCheck,
  Clock,
  Route,
  Shield,
  Sparkles,
  Ticket,
  Users,
} from "lucide-react";
import { formatInr } from "@/lib/cost";
import { deriveBoardingPin, shortPlace } from "@/lib/format";
import { HoldSosButton } from "@/components/sos/HoldSosButton";

interface OfferedRide {
  id: string;
  originLabel: string;
  originLat: number;
  originLng: number;
  destLabel: string;
  distanceKm: number;
  estimatedDurationMin: number;
  departureTime: string;
  seatsTotal: number;
  seatsAvailable: number;
  costPerSeatInr: number;
  womenOnly: boolean;
  status: string;
  requests: Array<{
    id: string;
    status: string;
    paymentStatus: string;
    passenger: { id: string; fullName: string };
  }>;
}

interface RequestedRide {
  id: string;
  pickupLabel: string;
  status: string;
  paymentStatus: string;
  ride: {
    id: string;
    originLabel: string;
    originLat: number;
    originLng: number;
    destLabel: string;
    distanceKm: number;
    estimatedDurationMin: number;
    departureTime: string;
    costPerSeatInr: number;
    womenOnly: boolean;
    status: string;
    driver: {
      id: string;
      fullName: string;
      idVerificationStatus: string;
      vehicleModel: string | null;
      vehicleType: string;
    };
  };
}

function statusBadgeClass(status: string): string {
  switch (status) {
    case "OPEN":
    case "ACCEPTED":
      return "bg-[var(--verified-green)]/12 text-[var(--verified-green)]";
    case "CONFIRMED":
    case "IN_PROGRESS":
      return "bg-[var(--accent-signal)]/12 text-[var(--accent-signal)]";
    case "PENDING":
      return "bg-amber-500/15 text-amber-700 dark:text-amber-300";
    case "COMPLETED":
      return "bg-[var(--bg-subtle)] text-[var(--text-muted)]";
    default:
      return "bg-rose-500/12 text-rose-600 dark:text-rose-300";
  }
}

export default function TripsPage() {
  const [tab, setTab] = useState<"REQUESTED" | "OFFERED">("REQUESTED");
  const [offered, setOffered] = useState<OfferedRide[]>([]);
  const [requested, setRequested] = useState<RequestedRide[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    async function load(): Promise<void> {
      try {
        const res = await fetch("/api/rides?mine=true", { cache: "no-store" });
        if (cancelled) return;
        if (!res.ok) {
          setError("Please sign in to view your trips.");
          return;
        }
        const data = (await res.json()) as {
          offered: OfferedRide[];
          requested: RequestedRide[];
        };
        setOffered(data.offered ?? []);
        setRequested(data.requested ?? []);
        if (
          (data.requested?.length ?? 0) === 0 &&
          (data.offered?.length ?? 0) > 0
        ) {
          setTab("OFFERED");
        }
      } catch {
        if (!cancelled) setError("Failed to load trips.");
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    void load();
    return () => {
      cancelled = true;
    };
  }, []);

  if (loading) {
    return (
      <div className="py-12 text-center text-sm text-[var(--text-muted)]">
        Loading your trips…
      </div>
    );
  }

  if (error) {
    return (
      <div className="py-12 text-center space-y-3">
        <p className="text-sm text-rose-500">{error}</p>
        <Link
          href="/login?next=/trips"
          className="btn-press inline-flex min-h-[44px] items-center justify-center rounded-full bg-[var(--accent-signal)] px-5 text-xs font-bold text-white"
        >
          Sign in to continue
        </Link>
      </div>
    );
  }

  const activeInProgressRide =
    offered.find((r) => r.status === "IN_PROGRESS") ??
    requested.find(
      (r) =>
        (r.status === "ACCEPTED" || r.status === "PENDING") &&
        r.ride.status === "IN_PROGRESS"
    )?.ride ??
    null;

  const totalSavedInr = requested
    .filter((r) => r.status === "ACCEPTED" || r.ride.status === "COMPLETED")
    .reduce(
      (sum, r) =>
        sum + Math.max(0, Math.round(r.ride.distanceKm * 15) - r.ride.costPerSeatInr),
      0
    );

  return (
    <div className="space-y-4">
      <div className="flex items-end justify-between gap-2">
        <div>
          <h1 className="text-2xl font-extrabold tracking-[-0.03em] flex items-center gap-2">
            <Ticket className="h-5 w-5 text-[var(--accent-signal)]" />
            My Trips
          </h1>
          <p className="text-xs text-[var(--text-muted)]">
            Track boarding PINs, pickups, and fair fuel splits.
          </p>
        </div>

        {totalSavedInr > 0 && (
          <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/15 px-2.5 py-1 font-mono text-[11px] font-bold text-amber-800 dark:text-amber-300 shrink-0">
            <Sparkles className="h-3 w-3" />
            Saved ₹{totalSavedInr}
          </span>
        )}
      </div>

      {activeInProgressRide && (
        <div className="space-y-1.5">
          <p className="text-[11px] font-bold uppercase tracking-wider text-rose-600 dark:text-rose-400">
            Active Trip · {shortPlace(activeInProgressRide.originLabel)} →{" "}
            {shortPlace(activeInProgressRide.destLabel)}
          </p>
          <HoldSosButton
            compact
            rideId={activeInProgressRide.id}
            fallbackLat={activeInProgressRide.originLat}
            fallbackLng={activeInProgressRide.originLng}
          />
        </div>
      )}

      {/* Full-Width Mobile Segmented Tabs */}
      <div className="grid grid-cols-2 gap-1 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-1">
        <button
          type="button"
          onClick={() => setTab("REQUESTED")}
          className={`btn-press min-h-[42px] rounded-xl text-xs font-bold ${
            tab === "REQUESTED"
              ? "pill-settle bg-[var(--text-ink)] text-[var(--bg-surface)]"
              : "text-[var(--text-muted)]"
          }`}
        >
          Booked ({requested.length})
        </button>
        <button
          type="button"
          onClick={() => setTab("OFFERED")}
          className={`btn-press min-h-[42px] rounded-xl text-xs font-bold ${
            tab === "OFFERED"
              ? "pill-settle bg-[var(--text-ink)] text-[var(--bg-surface)]"
              : "text-[var(--text-muted)]"
          }`}
        >
          Driving ({offered.length})
        </button>
      </div>

      {tab === "REQUESTED" ? (
        requested.length === 0 ? (
          <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-8 text-center space-y-2">
            <p className="font-bold">No booked rides yet</p>
            <p className="text-xs text-[var(--text-muted)]">
              Explore open campus commutes in{" "}
              <Link
                href="/find"
                className="font-bold text-[var(--accent-signal)] underline"
              >
                Find Ride
              </Link>
              .
            </p>
          </div>
        ) : (
          <div className="space-y-3.5">
            {requested.map((req, idx) => {
              const autoSavings = Math.max(
                0,
                Math.round(req.ride.distanceKm * 15) - req.ride.costPerSeatInr
              );
              return (
                <Link
                  key={req.id}
                  href={`/rides/${req.ride.id}`}
                  style={{ animationDelay: `${idx * 40}ms` }}
                  className="card-enter card-lift group block rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] overflow-hidden"
                >
                  <div className="p-4 space-y-3">
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex flex-wrap gap-1.5">
                        <span
                          className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold uppercase ${statusBadgeClass(
                            req.status
                          )}`}
                        >
                          Seat: {req.status}
                        </span>
                        <span
                          className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold uppercase ${statusBadgeClass(
                            req.ride.status
                          )}`}
                        >
                          {req.ride.status.replace("_", " ")}
                        </span>
                        {req.status === "ACCEPTED" && (
                          <span className="rounded-full bg-[var(--text-ink)] px-2.5 py-0.5 font-mono text-[10px] font-extrabold text-[var(--bg-surface)]">
                            PIN · {deriveBoardingPin(req.id)}
                          </span>
                        )}
                        {autoSavings > 20 && (
                          <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/12 px-2 py-0.5 text-[10px] font-bold text-amber-800 dark:text-amber-300">
                            <Sparkles className="h-3 w-3" />
                            Save ~₹{autoSavings}
                          </span>
                        )}
                        {req.paymentStatus === "SIMULATED_PAID" && (
                          <span className="rounded-full bg-[var(--verified-green)]/12 px-2 py-0.5 text-[10px] font-bold text-[var(--verified-green)]">
                            Paid (Demo)
                          </span>
                        )}
                      </div>
                      <span className="font-mono text-lg font-extrabold shrink-0">
                        {formatInr(req.ride.costPerSeatInr)}
                      </span>
                    </div>

                    <div className="relative pl-4 space-y-1.5">
                      <span className="absolute left-[4px] top-2 bottom-2 border-l-2 border-dotted border-[var(--border-subtle)]" />
                      <span
                        aria-hidden="true"
                        className="route-glide-dot pointer-events-none absolute left-[1px] top-1.5 h-2 w-2 rounded-full bg-[var(--accent-signal)] shadow-[0_0_8px_#2563EB]"
                      />
                      <div className="relative">
                        <span className="absolute -left-4 top-1.5 h-2.5 w-2.5 rounded-full bg-[var(--accent-signal)] ring-4 ring-[var(--bg-surface)]" />
                        <p className="text-sm font-bold truncate">
                          {shortPlace(req.ride.originLabel)}
                        </p>
                      </div>
                      <p className="text-[11px] text-[var(--text-muted)] truncate">
                        Pickup: {shortPlace(req.pickupLabel)} ·{" "}
                        <span className="font-mono">{req.ride.distanceKm} km</span>
                      </p>
                      <div className="relative">
                        <span className="absolute -left-4 top-1.5 h-2.5 w-2.5 rounded-full bg-[var(--text-ink)] ring-4 ring-[var(--bg-surface)]" />
                        <p className="text-sm font-bold truncate">
                          {shortPlace(req.ride.destLabel)}
                        </p>
                      </div>
                    </div>
                  </div>

                  {/* Ticket Tear-Line */}
                  <div className="relative flex items-center">
                    <span
                      aria-hidden="true"
                      className="absolute -left-3 h-6 w-6 rounded-full border border-[var(--border-subtle)] bg-[var(--bg-canvas)] z-10"
                    />
                    <div className="w-full border-t border-dashed border-[var(--border-subtle)]" />
                    <span
                      aria-hidden="true"
                      className="absolute -right-3 h-6 w-6 rounded-full border border-[var(--border-subtle)] bg-[var(--bg-canvas)] z-10"
                    />
                  </div>

                  <div className="flex items-center justify-between bg-[var(--bg-subtle)]/55 px-4 py-2.5 text-xs text-[var(--text-muted)]">
                    <span className="inline-flex items-center gap-1 min-w-0 truncate">
                      Driver:{" "}
                      <strong className="text-[var(--text-ink)] truncate">
                        {req.ride.driver.fullName}
                      </strong>
                      {req.ride.driver.idVerificationStatus === "APPROVED" && (
                        <BadgeCheck className="h-3.5 w-3.5 shrink-0 text-[var(--verified-green)]" />
                      )}
                    </span>
                    <span className="inline-flex items-center gap-1 font-bold text-[var(--accent-signal)] shrink-0">
                      Open pass <ArrowRight className="h-3.5 w-3.5" />
                    </span>
                  </div>
                </Link>
              );
            })}
          </div>
        )
      ) : offered.length === 0 ? (
        <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-8 text-center space-y-2">
          <p className="font-bold">No offered rides yet</p>
          <p className="text-xs text-[var(--text-muted)]">
            Have spare seats on your drive?{" "}
            <Link
              href="/offer"
              className="font-bold text-[var(--accent-signal)] underline"
            >
              Offer a ride
            </Link>{" "}
            and share fuel costs.
          </p>
        </div>
      ) : (
        <div className="space-y-3.5">
          {offered.map((ride, idx) => {
            const pendingCount = ride.requests.filter(
              (r) => r.status === "PENDING"
            ).length;
            const acceptedCount = ride.requests.filter(
              (r) => r.status === "ACCEPTED"
            ).length;
            return (
              <Link
                key={ride.id}
                href={`/rides/${ride.id}`}
                style={{ animationDelay: `${idx * 40}ms` }}
                className="card-enter card-lift group block rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] overflow-hidden"
              >
                <div className="p-4 space-y-3">
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span
                        className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold uppercase ${statusBadgeClass(
                          ride.status
                        )}`}
                      >
                        {ride.status.replace("_", " ")}
                      </span>
                      {ride.womenOnly && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-rose-500/12 px-2 py-0.5 text-[10px] font-bold text-rose-600 dark:text-rose-300">
                          <Shield className="h-3 w-3" />
                          Women-Only
                        </span>
                      )}
                      {pendingCount > 0 && (
                        <span className="rounded-full bg-[var(--accent-signal)]/12 px-2 py-0.5 text-[10px] font-bold text-[var(--accent-signal)]">
                          {pendingCount} pending
                        </span>
                      )}
                    </div>
                    <span className="font-mono text-lg font-extrabold shrink-0">
                      {formatInr(ride.costPerSeatInr)}
                      <span className="font-sans text-[10px] font-normal text-[var(--text-muted)]">
                        /seat
                      </span>
                    </span>
                  </div>

                  <div className="relative pl-4 space-y-1.5">
                    <span className="absolute left-[4px] top-2 bottom-2 border-l-2 border-dotted border-[var(--border-subtle)]" />
                    <span
                      aria-hidden="true"
                      className="route-glide-dot pointer-events-none absolute left-[1px] top-1.5 h-2 w-2 rounded-full bg-[var(--accent-signal)] shadow-[0_0_8px_#2563EB]"
                    />
                    <div className="relative">
                      <span className="absolute -left-4 top-1.5 h-2.5 w-2.5 rounded-full bg-[var(--accent-signal)] ring-4 ring-[var(--bg-surface)]" />
                      <p className="text-sm font-bold truncate">
                        {shortPlace(ride.originLabel)}
                      </p>
                    </div>
                    <p className="font-mono text-[11px] text-[var(--text-muted)]">
                      {ride.distanceKm} km · {ride.estimatedDurationMin} min
                    </p>
                    <div className="relative">
                      <span className="absolute -left-4 top-1.5 h-2.5 w-2.5 rounded-full bg-[var(--text-ink)] ring-4 ring-[var(--bg-surface)]" />
                      <p className="text-sm font-bold truncate">
                        {shortPlace(ride.destLabel)}
                      </p>
                    </div>
                  </div>
                </div>

                {/* Ticket Tear-Line */}
                <div className="relative flex items-center">
                  <span
                    aria-hidden="true"
                    className="absolute -left-3 h-6 w-6 rounded-full border border-[var(--border-subtle)] bg-[var(--bg-canvas)] z-10"
                  />
                  <div className="w-full border-t border-dashed border-[var(--border-subtle)]" />
                  <span
                    aria-hidden="true"
                    className="absolute -right-3 h-6 w-6 rounded-full border border-[var(--border-subtle)] bg-[var(--bg-canvas)] z-10"
                  />
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 bg-[var(--bg-subtle)]/55 px-4 py-2.5 text-[11px] text-[var(--text-muted)]">
                  <span className="inline-flex items-center gap-1 font-mono">
                    <Clock className="h-3 w-3" />
                    {new Date(ride.departureTime).toLocaleString("en-IN", {
                      day: "numeric",
                      month: "short",
                      hour: "2-digit",
                      minute: "2-digit",
                    })}
                  </span>
                  <span className="inline-flex items-center gap-1 font-mono">
                    <Route className="h-3 w-3" />
                    {ride.distanceKm} km
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <Users className="h-3 w-3" />
                    {acceptedCount} confirmed · {ride.seatsAvailable} open
                  </span>
                </div>
              </Link>
            );
          })}
        </div>
      )}
    </div>
  );
}
