"use client";

import Link from "next/link";
import { Shield } from "lucide-react";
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

function inferCampusLabel(originLabel: string, destLabel: string): string {
  const combined = `${originLabel} ${destLabel}`.toUpperCase();
  if (combined.includes("RVCE")) return "RVCE";
  if (combined.includes("PESU") || combined.includes("PES UNIVERSITY"))
    return "PESU";
  if (combined.includes("BMSCE") || combined.includes("BMS COLLEGE"))
    return "BMSCE";
  return "Campus";
}

export function RideMatchCard({ item }: { item: MatchedRideItem }) {
  const { ride } = item;
  const verified = ride.driver.idVerificationStatus === "APPROVED";
  const campus = inferCampusLabel(ride.originLabel, ride.destLabel);

  return (
    <Link
      href={`/rides/${ride.id}`}
      className="card-lift flex w-full flex-col gap-3 rounded-[16px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 text-left"
    >
      {/* Row 1: Avatar, Name, Verified College Badge, Solid Black Price Pill */}
      <div className="flex w-full items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-3">
          <span
            className={`inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-[14px] font-bold ${
              ride.womenOnly
                ? "bg-[var(--primary)] text-[var(--on-primary)]"
                : "border border-[var(--border-subtle)] bg-[var(--bg-subtle)] text-[var(--text-ink)]"
            }`}
          >
            {getInitials(ride.driver.fullName)}
          </span>
          <div className="min-w-0 flex flex-wrap items-center gap-2">
            <span className="truncate text-[15px] font-semibold tracking-[-0.005em] text-[var(--text-ink)]">
              {ride.driver.fullName}
            </span>
            {verified && (
              <span className="inline-flex items-center gap-1 whitespace-nowrap rounded-full border border-[var(--border-subtle)] bg-[var(--bg-subtle)] px-2 py-0.5 text-[11px] font-semibold tracking-[0.02em] text-[var(--text-ink)]">
                <span
                  className="h-1.5 w-1.5 shrink-0 rounded-full bg-[var(--status-green)]"
                  aria-hidden="true"
                />
                <span>{campus} · Verified</span>
              </span>
            )}
          </div>
        </div>

        <span className="shrink-0 rounded-full bg-[var(--primary)] px-3 py-1 font-mono text-[14px] font-semibold tabular-nums text-[var(--on-primary)]">
          {formatInr(ride.costPerSeatInr)} / seat
        </span>
      </div>

      {/* Row 2: Clean Route Timeline */}
      <div className="flex items-center gap-1.5 text-[var(--text-ink)]">
        <span className="shrink-0 font-mono text-[12px] font-medium tabular-nums text-[var(--text-ink)]">
          {formatShortTime(ride.departureTime)}
        </span>
        <span className="text-[var(--text-muted)]" aria-hidden="true">
          ·
        </span>
        <span className="truncate text-[13px] font-medium text-[var(--text-ink)]">
          {shortPlace(ride.originLabel)} → {shortPlace(ride.destLabel)}
        </span>
        <span className="text-[var(--text-muted)]" aria-hidden="true">
          ·
        </span>
        <span className="shrink-0 font-mono text-[12px] font-medium tabular-nums text-[var(--text-muted)]">
          {ride.distanceKm.toFixed(1)} km
        </span>
      </div>

      {/* Row 3: Subtle Metadata Chips */}
      <div className="flex flex-wrap items-center gap-2">
        <span className="rounded-[8px] bg-[var(--bg-subtle)] px-2 py-1 text-[11px] font-semibold tracking-[0.02em] text-[var(--text-muted)]">
          {ride.seatsAvailable} seat{ride.seatsAvailable === 1 ? "" : "s"} left
        </span>
        <span className="rounded-[8px] bg-[var(--bg-subtle)] px-2 py-1 text-[11px] font-semibold tracking-[0.02em] text-[var(--text-muted)]">
          {formatVehicleTag(ride.driver.vehicleModel, ride.driver.vehicleType)}
        </span>
        {ride.driver.totalRatings > 0 && (
          <span className="rounded-[8px] bg-[var(--bg-subtle)] px-2 py-1 font-mono text-[11px] font-medium tabular-nums text-[var(--text-muted)]">
            ★ {ride.driver.avgRating.toFixed(1)}
          </span>
        )}
        {ride.womenOnly && (
          <span className="inline-flex items-center gap-1 rounded-[8px] border border-[var(--primary)] bg-[var(--bg-surface)] px-2 py-1 text-[11px] font-semibold tracking-[0.02em] text-[var(--text-ink)]">
            <Shield className="h-3 w-3 text-[var(--primary)]" aria-hidden="true" />
            <span>Women-Only</span>
          </span>
        )}
      </div>
    </Link>
  );
}
