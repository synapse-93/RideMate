"use client";

import Link from "next/link";
import { BadgeCheck, Car, ChevronRight, Shield, Star } from "lucide-react";
import { formatInr } from "@/lib/cost";
import { getInitials, shortPlace } from "@/lib/format";

export interface MatchedRideItem {
  matchScore: number;
  pickupDistKm: number | null;
  destDistKm: number | null;
  timeDeltaMin: number | null;
  ride: {
    id: string;
    originLabel: string;
    destLabel: string;
    distanceKm: number;
    estimatedDurationMin: number;
    departureTime: string;
    seatsTotal: number;
    seatsAvailable: number;
    costPerSeatInr: number;
    womenOnly: boolean;
    status: string;
    notes: string | null;
    driver: {
      id: string;
      fullName: string;
      idVerificationStatus: "NONE" | "PENDING" | "APPROVED" | "REJECTED";
      vehicleType: "TWO_WHEELER" | "CAR" | "NONE";
      vehicleModel: string | null;
      avgRating: number;
      totalRatings: number;
    };
  };
}

function formatVehicleTag(
  model: string | null,
  vehicleType: "TWO_WHEELER" | "CAR" | "NONE"
): string {
  if (!model || !model.trim()) {
    return vehicleType === "TWO_WHEELER" ? "Two-wheeler" : "Car";
  }
  const cleaned = model
    .replace(/\([^)]*\)/g, "")
    .replace(
      /^(Maruti Suzuki|Maruti|Honda|Hyundai|Tata|Mahindra|Toyota|Kia|Bajaj|TVS|Suzuki|Royal Enfield)\s+/i,
      ""
    )
    .trim();
  return cleaned || (vehicleType === "TWO_WHEELER" ? "Two-wheeler" : "Car");
}

function formatShortTime(iso: string): string {
  const d = new Date(iso);
  return d.toLocaleTimeString("en-IN", {
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
  });
}

/**
 * Strictly max-3-line scannable peer carpool card:
 * Line 1: Student Avatar + Driver Name + Verified College Badge + Rating | Fuel-Split ₹/seat pill
 * Line 2: Origin -> Destination corridor + Departure time & km
 * Line 3: Seats left + Vehicle + Women-Only trust signal + Match %
 */
export function RideMatchCard({ item }: { item: MatchedRideItem }) {
  const { ride } = item;
  const verified = ride.driver.idVerificationStatus === "APPROVED";
  const ratingText =
    ride.driver.totalRatings > 0
      ? ride.driver.avgRating.toFixed(1)
      : "New";

  return (
    <Link
      href={`/rides/${ride.id}`}
      className="card-lift block rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3.5 py-3.5"
    >
      {/* LINE 1: Student Identity & Trust + Fuel-Split ₹/seat Pill */}
      <div className="flex items-center justify-between gap-2.5">
        <div className="flex min-w-0 items-center gap-2.5">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[var(--bg-subtle)] text-xs font-extrabold text-[var(--text-ink)]">
            {getInitials(ride.driver.fullName)}
          </span>
          <div className="flex min-w-0 items-center gap-1.5">
            <span className="truncate text-sm font-extrabold tracking-tight text-[var(--text-ink)]">
              {ride.driver.fullName}
            </span>
            {verified && (
              <span
                title="Verified College Student"
                className="inline-flex shrink-0 items-center gap-0.5 rounded-full bg-[var(--verified-green)]/12 px-1.5 py-0.5 text-[10px] font-bold text-[var(--verified-green)]"
              >
                <BadgeCheck className="h-3 w-3" />
                ID
              </span>
            )}
            <span className="inline-flex shrink-0 items-center gap-0.5 text-[11px] font-semibold text-[var(--text-muted)]">
              <Star className="h-3 w-3 fill-amber-400 text-amber-400" />
              {ratingText}
            </span>
          </div>
        </div>

        <span className="shrink-0 rounded-full bg-[var(--accent-signal)]/12 px-2.5 py-1 font-mono text-xs font-extrabold tabular-nums text-[var(--accent-signal)]">
          {formatInr(ride.costPerSeatInr)}/seat
        </span>
      </div>

      {/* LINE 2: Corridor + Departure Time & Distance */}
      <div className="mt-2 flex items-center justify-between gap-2 text-xs">
        <p className="truncate font-semibold text-[var(--text-ink)]">
          {shortPlace(ride.originLabel)} → {shortPlace(ride.destLabel)}
        </p>
        <span className="shrink-0 font-mono text-[11px] font-semibold tabular-nums text-[var(--text-muted)]">
          {formatShortTime(ride.departureTime)} · {ride.distanceKm.toFixed(1)} km
        </span>
      </div>

      {/* LINE 3: Seats + Vehicle + Women-Only + Match Score */}
      <div className="mt-2 flex items-center justify-between gap-2 text-[11px] text-[var(--text-muted)]">
        <div className="flex min-w-0 flex-wrap items-center gap-1.5">
          <span className="font-bold text-[var(--text-ink)]">
            {ride.seatsAvailable} seat{ride.seatsAvailable === 1 ? "" : "s"} left
          </span>
          <span>·</span>
          <span className="inline-flex items-center gap-1 truncate">
            <Car className="h-3 w-3 shrink-0" />
            {formatVehicleTag(ride.driver.vehicleModel, ride.driver.vehicleType)}
          </span>
          {ride.womenOnly && (
            <span className="inline-flex items-center gap-0.5 rounded-full bg-fuchsia-500/12 px-2 py-0.5 text-[10px] font-bold text-fuchsia-700 dark:text-fuchsia-300">
              <Shield className="h-2.5 w-2.5" />
              Women-Only
            </span>
          )}
        </div>

        <span className="inline-flex shrink-0 items-center gap-0.5 font-mono text-[11px] font-bold tabular-nums text-[var(--verified-green)]">
          {Math.round(item.matchScore)}%
          <ChevronRight className="h-3.5 w-3.5 text-[var(--text-muted)]" />
        </span>
      </div>
    </Link>
  );
}
