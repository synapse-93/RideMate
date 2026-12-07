"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import {
  ArrowRight,
  Clock,
  Route,
  Shield,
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
      rvceVerified?: boolean;
      idVerificationStatus: string;
      vehicleModel: string | null;
      vehicleType: string;
    };
  };
}

function statusPillClass(status: string): { dot: string; text: string } {
  switch (status) {
    case "OPEN":
    case "ACCEPTED":
    case "CONFIRMED":
    case "IN_PROGRESS":
      return {
        dot: "bg-[var(--status-green)]",
        text: "border border-[var(--border-subtle)] bg-[var(--bg-subtle)] text-[var(--text-ink)]",
      };
    case "PENDING":
      return {
        dot: "bg-[var(--primary)]",
        text: "border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-ink)]",
      };
    case "COMPLETED":
      return {
        dot: "bg-[var(--text-muted)]",
        text: "bg-[var(--bg-subtle)] text-[var(--text-muted)]",
      };
    default:
      return {
        dot: "bg-[var(--sos-red)]",
        text: "bg-[var(--sos-red-soft)] text-[var(--sos-red-text)]",
      };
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
          setError("Sign in to view your campus trips.");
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
      <div className="space-y-3">
        <div className="h-12 animate-pulse rounded-full bg-[var(--bg-surface)]" />
        <div className="h-36 animate-pulse rounded-[16px] bg-[var(--bg-surface)]" />
      </div>
    );
  }

  if (error) {
    return (
      <div className="space-y-3 rounded-[16px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-8 text-center">
        <p className="text-sm font-semibold text-[var(--text-ink)]">{error}</p>
        <Link
          href="/login?next=/trips"
          className="btn-press inline-flex min-h-[44px] items-center justify-center rounded-full bg-[var(--primary)] px-6 text-xs font-semibold text-[var(--on-primary)]"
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
        sum +
        Math.max(0, Math.round(r.ride.distanceKm * 15) - r.ride.costPerSeatInr),
      0
    );

  return (
    <div className="space-y-4">
      <div className="flex items-end justify-between gap-2">
        <div>
          <h1 className="text-[24px] font-bold leading-[30px] tracking-[-0.02em] text-[var(--text-ink)]">
            Trips
          </h1>
          <p className="text-[13px] text-[var(--text-muted)]">
            Boarding PINs, pickups, and student fuel splits.
          </p>
        </div>

        {totalSavedInr > 0 && (
          <span className="shrink-0 rounded-full border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-1 font-mono text-[12px] font-semibold tabular-nums text-[var(--text-ink)]">
            Saved ₹{totalSavedInr}
          </span>
        )}
      </div>

      {activeInProgressRide && (
        <div className="space-y-2 rounded-[16px] border border-[var(--sos-red)]/35 bg-[var(--bg-surface)] p-4">
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 text-[12px] font-semibold text-[var(--text-ink)]">
              <span className="h-2 w-2 rounded-full bg-[var(--status-green)]" />
              Active · {shortPlace(activeInProgressRide.originLabel)} →{" "}
              {shortPlace(activeInProgressRide.destLabel)}
            </span>
            <Link
              href={`/rides/${activeInProgressRide.id}`}
              className="text-[12px] font-semibold text-[var(--text-ink)] underline"
            >
              Open
            </Link>
          </div>
          <HoldSosButton
            compact
            rideId={activeInProgressRide.id}
            fallbackLat={activeInProgressRide.originLat}
            fallbackLng={activeInProgressRide.originLng}
          />
        </div>
      )}

      {/* Monochrome Pill Segmented Control */}
      <div
        role="tablist"
        aria-label="Trip categories"
        className="grid grid-cols-2 gap-1 rounded-full border border-[var(--border-subtle)] bg-[var(--bg-subtle)] p-1"
      >
        <button
          role="tab"
          type="button"
          aria-selected={tab === "REQUESTED"}
          onClick={() => setTab("REQUESTED")}
          className={`btn-press min-h-[44px] rounded-full text-[13px] font-semibold transition-colors ${
            tab === "REQUESTED"
              ? "bg-[var(--primary)] text-[var(--on-primary)]"
              : "text-[var(--text-muted)] hover:text-[var(--text-ink)]"
          }`}
        >
          Booked ({requested.length})
        </button>
        <button
          role="tab"
          type="button"
          aria-selected={tab === "OFFERED"}
          onClick={() => setTab("OFFERED")}
          className={`btn-press min-h-[44px] rounded-full text-[13px] font-semibold transition-colors ${
            tab === "OFFERED"
              ? "bg-[var(--primary)] text-[var(--on-primary)]"
              : "text-[var(--text-muted)] hover:text-[var(--text-ink)]"
          }`}
        >
          Driving ({offered.length})
        </button>
      </div>

      {tab === "REQUESTED" ? (
        requested.length === 0 ? (
          <div className="space-y-3 rounded-[16px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-8 text-center">
            <p className="text-[15px] font-semibold text-[var(--text-ink)]">
              No booked rides yet
            </p>
            <p className="text-[13px] text-[var(--text-muted)]">
              Find verified student commuters heading toward your campus.
            </p>
            <Link
              href="/find"
              className="btn-press inline-flex min-h-[44px] items-center justify-center rounded-full bg-[var(--primary)] px-5 text-xs font-semibold text-[var(--on-primary)]"
            >
              Find a Ride
            </Link>
          </div>
        ) : (
          <div className="space-y-3">
            {requested.map((req) => {
              const seatBadge = statusPillClass(req.status);
              return (
                <Link
                  key={req.id}
                  href={`/rides/${req.ride.id}`}
                  className="card-lift block overflow-hidden rounded-[16px] border border-[var(--border-subtle)] bg-[var(--bg-surface)]"
                >
                  <div className="space-y-3 p-4">
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span
                          className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${seatBadge.text}`}
                        >
                          <span
                            className={`h-1.5 w-1.5 rounded-full ${seatBadge.dot}`}
                          />
                          {req.status}
                        </span>
                        {req.status === "ACCEPTED" && (
                          <span className="rounded-full bg-[var(--primary)] px-2.5 py-0.5 font-mono text-[11px] font-semibold tabular-nums text-[var(--on-primary)]">
                            PIN {deriveBoardingPin(req.ride.id)}
                          </span>
                        )}
                        {req.paymentStatus === "SIMULATED_PAID" && (
                          <span className="rounded-full border border-[var(--border-subtle)] bg-[var(--bg-subtle)] px-2 py-0.5 text-[10px] font-semibold text-[var(--text-muted)]">
                            Paid (Demo)
                          </span>
                        )}
                      </div>
                      <span className="shrink-0 rounded-full bg-[var(--primary)] px-3 py-1 font-mono text-[13px] font-semibold tabular-nums text-[var(--on-primary)]">
                        {formatInr(req.ride.costPerSeatInr)}
                      </span>
                    </div>

                    {/* Clean Monochrome Route Timeline */}
                    <div className="relative space-y-1.5 pl-4">
                      <span className="absolute bottom-2 left-[4px] top-2 border-l border-dashed border-[var(--border-subtle)]" />
                      <div className="relative">
                        <span className="absolute -left-4 top-1.5 h-2.5 w-2.5 rounded-full bg-[var(--primary)]" />
                        <p className="truncate text-[14px] font-semibold text-[var(--text-ink)]">
                          {shortPlace(req.ride.originLabel)}
                        </p>
                      </div>
                      <p className="truncate text-[12px] text-[var(--text-muted)]">
                        Pickup: {shortPlace(req.pickupLabel)} ·{" "}
                        <span className="font-mono tabular-nums">
                          {req.ride.distanceKm.toFixed(1)} km
                        </span>
                      </p>
                      <div className="relative">
                        <span className="absolute -left-4 top-1.5 h-2.5 w-2.5 rounded-[2px] bg-[var(--primary)]" />
                        <p className="truncate text-[14px] font-semibold text-[var(--text-ink)]">
                          {shortPlace(req.ride.destLabel)}
                        </p>
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center justify-between border-t border-[var(--border-subtle)] bg-[var(--bg-subtle)] px-4 py-2.5 text-[12px] text-[var(--text-muted)]">
                    <span className="inline-flex min-w-0 items-center gap-1.5 truncate">
                      {(req.ride.driver.rvceVerified ||
                        req.ride.driver.idVerificationStatus === "APPROVED") && (
                        <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-[var(--status-green)]" />
                      )}
                      <strong className="truncate font-semibold text-[var(--text-ink)]">
                        {req.ride.driver.fullName}
                      </strong>
                      {req.ride.driver.rvceVerified && (
                        <span className="shrink-0 rounded-full border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-1.5 py-0.5 text-[10px] font-semibold text-[var(--text-ink)]">
                          RVCE Verified
                        </span>
                      )}
                    </span>
                    <span className="inline-flex shrink-0 items-center gap-1 font-semibold text-[var(--text-ink)]">
                      Active Hub <ArrowRight className="h-3.5 w-3.5" />
                    </span>
                  </div>
                </Link>
              );
            })}
          </div>
        )
      ) : offered.length === 0 ? (
        <div className="space-y-3 rounded-[16px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-8 text-center">
          <p className="text-[15px] font-semibold text-[var(--text-ink)]">
            No offered rides yet
          </p>
          <p className="text-[13px] text-[var(--text-muted)]">
            Have spare seats on your campus commute? Split fuel fairly.
          </p>
          <Link
            href="/offer"
            className="btn-press inline-flex min-h-[44px] items-center justify-center rounded-full bg-[var(--primary)] px-5 text-xs font-semibold text-[var(--on-primary)]"
          >
            Offer a Ride
          </Link>
        </div>
      ) : (
        <div className="space-y-3">
          {offered.map((ride) => {
            const pendingCount = ride.requests.filter(
              (r) => r.status === "PENDING"
            ).length;
            const acceptedCount = ride.requests.filter(
              (r) => r.status === "ACCEPTED"
            ).length;
            const rideBadge = statusPillClass(ride.status);

            return (
              <Link
                key={ride.id}
                href={`/rides/${ride.id}`}
                className="card-lift block overflow-hidden rounded-[16px] border border-[var(--border-subtle)] bg-[var(--bg-surface)]"
              >
                <div className="space-y-3 p-4">
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span
                        className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${rideBadge.text}`}
                      >
                        <span
                          className={`h-1.5 w-1.5 rounded-full ${rideBadge.dot}`}
                        />
                        {ride.status.replace("_", " ")}
                      </span>
                      {ride.womenOnly && (
                        <span className="inline-flex items-center gap-1 rounded-[8px] border border-[var(--primary)] bg-[var(--bg-surface)] px-2 py-0.5 text-[11px] font-semibold text-[var(--text-ink)]">
                          <Shield className="h-3 w-3" />
                          Women-Only
                        </span>
                      )}
                      {pendingCount > 0 && (
                        <span className="rounded-full bg-[var(--primary)] px-2.5 py-0.5 text-[11px] font-semibold text-[var(--on-primary)]">
                          {pendingCount} pending
                        </span>
                      )}
                    </div>
                    <span className="shrink-0 rounded-full bg-[var(--primary)] px-3 py-1 font-mono text-[13px] font-semibold tabular-nums text-[var(--on-primary)]">
                      {formatInr(ride.costPerSeatInr)} / seat
                    </span>
                  </div>

                  <div className="relative space-y-1.5 pl-4">
                    <span className="absolute bottom-2 left-[4px] top-2 border-l border-dashed border-[var(--border-subtle)]" />
                    <div className="relative">
                      <span className="absolute -left-4 top-1.5 h-2.5 w-2.5 rounded-full bg-[var(--primary)]" />
                      <p className="truncate text-[14px] font-semibold text-[var(--text-ink)]">
                        {shortPlace(ride.originLabel)}
                      </p>
                    </div>
                    <p className="font-mono text-[11px] tabular-nums text-[var(--text-muted)]">
                      {ride.distanceKm.toFixed(1)} km ·{" "}
                      {ride.estimatedDurationMin} min
                    </p>
                    <div className="relative">
                      <span className="absolute -left-4 top-1.5 h-2.5 w-2.5 rounded-[2px] bg-[var(--primary)]" />
                      <p className="truncate text-[14px] font-semibold text-[var(--text-ink)]">
                        {shortPlace(ride.destLabel)}
                      </p>
                    </div>
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border-subtle)] bg-[var(--bg-subtle)] px-4 py-2.5 text-[11px] text-[var(--text-muted)]">
                  <span className="inline-flex items-center gap-1 font-mono tabular-nums">
                    <Clock className="h-3 w-3" />
                    {new Date(ride.departureTime).toLocaleString("en-IN", {
                      day: "numeric",
                      month: "short",
                      hour: "2-digit",
                      minute: "2-digit",
                    })}
                  </span>
                  <span className="inline-flex items-center gap-1 font-mono tabular-nums">
                    <Route className="h-3 w-3" />
                    {ride.distanceKm.toFixed(1)} km
                  </span>
                  <span className="inline-flex items-center gap-1 font-semibold text-[var(--text-ink)]">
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
