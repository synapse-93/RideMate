"use client";

import Link from "next/link";
import { useState, type FormEvent } from "react";
import {
  BadgeCheck,
  Car,
  Check,
  CheckCircle2,
  Navigation,
  Phone,
  Play,
  Shield,
  Star,
  X,
} from "lucide-react";
import {
  LocationAutocomplete,
  type SelectedLocation,
} from "@/components/map/LocationAutocomplete";
import type { RideDetail } from "@/components/ride/types";
import { formatInr } from "@/lib/cost";
import { deriveBoardingPin, getInitials, shortPlace } from "@/lib/format";
import { hapticImpact, hapticNotify } from "@/lib/hapticsClient";
import type { CurrentUser } from "@/lib/useCurrentUser";

interface RideOverviewTabProps {
  ride: RideDetail;
  me: CurrentUser | null;
  pickup: SelectedLocation | null;
  onPickupChange: (loc: SelectedLocation | null) => void;
  simPlaying: boolean;
  simProgress: number;
  onToggleSim: () => void;
  onResetSim: () => void;
  onReload: () => Promise<void>;
  onNotice: (text: string) => void;
  onCelebrate: () => void;
}

export function RideOverviewTab({
  ride,
  me,
  pickup,
  onPickupChange,
  simPlaying,
  simProgress,
  onToggleSim,
  onResetSim,
  onReload,
  onNotice,
  onCelebrate,
}: RideOverviewTabProps) {
  const [requesting, setRequesting] = useState(false);
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [reviewRating, setReviewRating] = useState(5);
  const [reviewComment, setReviewComment] = useState("");
  const [submittingReview, setSubmittingReview] = useState(false);

  const isDriver = me?.id === ride.driverId;
  const myRequest = me
    ? ride.requests.find((r) => r.passengerId === me.id) ?? null
    : null;
  const acceptedRequests = ride.requests.filter((r) => r.status === "ACCEPTED");
  const pendingRequests = ride.requests.filter((r) => r.status === "PENDING");
  const boardingPin = deriveBoardingPin(ride.id);

  const canReview =
    Boolean(me) &&
    (ride.status === "COMPLETED" ||
      myRequest?.status === "ACCEPTED" ||
      (isDriver && acceptedRequests.length > 0));
  const reviewTargetId = isDriver
    ? acceptedRequests[0]?.passengerId ?? null
    : ride.driverId;
  const alreadyReviewed = Boolean(
    me &&
      reviewTargetId &&
      ride.reviews.some(
        (r) => r.author.id === me.id && r.target.id === reviewTargetId
      )
  );

  async function handleStatusTransition(
    nextStatus: RideDetail["status"]
  ): Promise<void> {
    setBusyAction(nextStatus);
    void hapticImpact("medium");
    try {
      const res = await fetch(`/api/rides/${ride.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: nextStatus }),
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) {
        onNotice(data.error ?? "Status update failed.");
        return;
      }
      onNotice(`Trip updated to ${nextStatus.replace("_", " ")}.`);
      await onReload();
    } finally {
      setBusyAction(null);
    }
  }

  async function handleRequestSeat(e: FormEvent): Promise<void> {
    e.preventDefault();
    if (!pickup) return;
    setRequesting(true);
    void hapticImpact("medium");
    try {
      const res = await fetch("/api/requests", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          rideId: ride.id,
          pickupLabel: pickup.label,
          pickupLat: pickup.lat,
          pickupLng: pickup.lng,
        }),
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) {
        onNotice(data.error ?? "Could not request seat.");
        void hapticNotify("error");
        return;
      }
      void hapticNotify("success");
      onCelebrate();
      onNotice("Seat request sent to the student driver!");
      await onReload();
    } finally {
      setRequesting(false);
    }
  }

  async function handleRequestAction(
    requestId: string,
    action: "ACCEPT" | "REJECT" | "CANCEL" | "TOGGLE_PAYMENT"
  ): Promise<void> {
    setBusyAction(`${requestId}:${action}`);
    void hapticImpact("light");
    try {
      const res = await fetch(`/api/requests/${requestId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action }),
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) {
        onNotice(data.error ?? "Action failed.");
        return;
      }
      if (action === "ACCEPT") onCelebrate();
      await onReload();
    } finally {
      setBusyAction(null);
    }
  }

  async function handleSubmitReview(e: FormEvent): Promise<void> {
    e.preventDefault();
    if (!reviewTargetId) return;
    setSubmittingReview(true);
    try {
      const res = await fetch("/api/reviews", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          rideId: ride.id,
          targetId: reviewTargetId,
          rating: reviewRating,
          comment: reviewComment.trim() || undefined,
        }),
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) {
        onNotice(data.error ?? "Review failed.");
        return;
      }
      setReviewComment("");
      onNotice("Thanks! Your peer rating has been saved.");
      await onReload();
    } finally {
      setSubmittingReview(false);
    }
  }

  return (
    <div className="space-y-4">
      {/* Driver Trust Row */}
      <div className="flex items-center justify-between gap-3 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3">
        <div className="flex min-w-0 items-center gap-2.5">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[var(--text-ink)] text-xs font-extrabold text-[var(--bg-surface)]">
            {getInitials(ride.driver.fullName)}
          </span>
          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <p className="truncate text-sm font-extrabold text-[var(--text-ink)]">
                {ride.driver.fullName}
              </p>
              {ride.driver.idVerificationStatus === "APPROVED" && (
                <BadgeCheck className="h-4 w-4 shrink-0 text-[var(--verified-green)]" />
              )}
            </div>
            <p className="flex items-center gap-1.5 truncate text-[11px] text-[var(--text-muted)]">
              <Star className="h-3 w-3 fill-amber-400 text-amber-400" />
              <span>
                {ride.driver.totalRatings > 0
                  ? `${ride.driver.avgRating.toFixed(1)} (${ride.driver.totalRatings})`
                  : "New driver"}
              </span>
              {ride.driver.vehicleModel && (
                <>
                  <span>·</span>
                  <Car className="h-3 w-3 shrink-0" />
                  <span className="truncate">{ride.driver.vehicleModel}</span>
                </>
              )}
            </p>
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-2">
          {ride.driver.phone && (
            <a
              href={`tel:${ride.driver.phone}`}
              aria-label="Call student driver"
              className="btn-press flex h-10 w-10 items-center justify-center rounded-full bg-[var(--verified-green)]/12 text-[var(--verified-green)]"
            >
              <Phone className="h-4 w-4" />
            </a>
          )}
          <span className="rounded-full bg-[var(--accent-signal)]/12 px-2.5 py-1 font-mono text-xs font-extrabold tabular-nums text-[var(--accent-signal)]">
            {formatInr(ride.costPerSeatInr)}/seat
          </span>
        </div>
      </div>

      {/* Compact Corridor + Meta Row */}
      <div className="space-y-1.5 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)]/60 p-3 text-xs">
        <div className="flex items-center justify-between gap-2">
          <span className="font-bold text-[var(--text-ink)]">
            {shortPlace(ride.originLabel)} → {shortPlace(ride.destLabel)}
          </span>
          {ride.womenOnly && (
            <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-fuchsia-500/12 px-2 py-0.5 text-[10px] font-bold text-fuchsia-700 dark:text-fuchsia-300">
              <Shield className="h-3 w-3" />
              Women-Only
            </span>
          )}
        </div>
        <div className="flex items-center justify-between font-mono text-[11px] tabular-nums text-[var(--text-muted)]">
          <span>
            {new Date(ride.departureTime).toLocaleString("en-IN", {
              day: "numeric",
              month: "short",
              hour: "numeric",
              minute: "2-digit",
            })}
          </span>
          <span>
            {ride.distanceKm.toFixed(1)} km · {ride.seatsAvailable}/
            {ride.seatsTotal} seats
          </span>
        </div>
        {ride.notes && (
          <p className="pt-1 text-[11px] text-[var(--text-muted)]">
            Note: {ride.notes}
          </p>
        )}
      </div>

      {/* Boarding PIN (visible to driver & accepted riders) */}
      {(isDriver || myRequest?.status === "ACCEPTED") && (
        <div className="flex items-center justify-between rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-subtle)]/70 px-3.5 py-2.5">
          <div>
            <p className="text-[11px] font-bold text-[var(--text-muted)]">
              Boarding verification PIN
            </p>
            <p className="text-[11px] text-[var(--text-muted)]">
              Match at pickup before starting
            </p>
          </div>
          <span className="rounded-xl bg-[var(--text-ink)] px-3 py-1.5 font-mono text-base font-extrabold tracking-[0.2em] text-[var(--bg-surface)]">
            {boardingPin}
          </span>
        </div>
      )}

      {/* Simulated Live Route Tracker (Explicit Demo Simulation disclosure) */}
      <div className="flex items-center justify-between gap-3 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3">
        <div className="min-w-0">
          <div className="flex items-center gap-1.5">
            <Navigation className="h-3.5 w-3.5 text-[var(--accent-signal)]" />
            <span className="text-xs font-extrabold text-[var(--text-ink)]">
              Live GPS Preview
            </span>
            <span className="rounded-full bg-amber-500/15 px-2 py-0.5 text-[10px] font-bold text-amber-800 dark:text-amber-300">
              Demo Simulation
            </span>
          </div>
          <p className="mt-0.5 font-mono text-[11px] tabular-nums text-[var(--text-muted)]">
            {Math.round(simProgress * 100)}% along Bengaluru corridor
          </p>
        </div>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={onToggleSim}
            className="btn-press inline-flex min-h-[38px] items-center gap-1 rounded-xl bg-[var(--text-ink)] px-3 text-xs font-bold text-[var(--bg-surface)]"
          >
            <Play className="h-3 w-3" />
            {simPlaying ? "Pause" : "Track"}
          </button>
          {simProgress > 0 && (
            <button
              type="button"
              onClick={onResetSim}
              className="btn-press min-h-[38px] rounded-xl border border-[var(--border-subtle)] px-2.5 text-xs font-bold text-[var(--text-muted)]"
            >
              Reset
            </button>
          )}
        </div>
      </div>

      {/* DRIVER CONTROLS */}
      {isDriver && (
        <div className="space-y-3">
          {ride.status !== "COMPLETED" && ride.status !== "CANCELLED" && (
            <div className="grid grid-cols-2 gap-2">
              {ride.status === "OPEN" && (
                <button
                  type="button"
                  disabled={busyAction !== null}
                  onClick={() => void handleStatusTransition("IN_PROGRESS")}
                  className="btn-press min-h-[46px] rounded-xl bg-[var(--accent-signal)] text-xs font-extrabold text-white"
                >
                  Start Trip
                </button>
              )}
              {ride.status === "IN_PROGRESS" && (
                <button
                  type="button"
                  disabled={busyAction !== null}
                  onClick={() => void handleStatusTransition("COMPLETED")}
                  className="btn-press min-h-[46px] rounded-xl bg-[var(--verified-green)] text-xs font-extrabold text-white"
                >
                  Complete Trip
                </button>
              )}
              <button
                type="button"
                disabled={busyAction !== null}
                onClick={() => void handleStatusTransition("CANCELLED")}
                className="btn-press min-h-[46px] rounded-xl border border-rose-500/35 bg-rose-500/10 text-xs font-extrabold text-rose-700 dark:text-rose-300"
              >
                Cancel Ride
              </button>
            </div>
          )}

          {/* Pending & Accepted Seat Requests */}
          {(pendingRequests.length > 0 || acceptedRequests.length > 0) && (
            <div className="space-y-2">
              <p className="text-xs font-extrabold text-[var(--text-ink)]">
                Co-riders ({acceptedRequests.length} confirmed ·{" "}
                {pendingRequests.length} pending)
              </p>
              {[...pendingRequests, ...acceptedRequests].map((req) => (
                <div
                  key={req.id}
                  className="flex items-center justify-between gap-2 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3"
                >
                  <div className="min-w-0">
                    <p className="truncate text-xs font-extrabold text-[var(--text-ink)]">
                      {req.passenger.fullName}
                    </p>
                    <p className="truncate text-[11px] text-[var(--text-muted)]">
                      Pickup: {shortPlace(req.pickupLabel)}
                    </p>
                  </div>
                  {req.status === "PENDING" ? (
                    <div className="flex shrink-0 items-center gap-1.5">
                      <button
                        type="button"
                        disabled={busyAction !== null}
                        onClick={() =>
                          void handleRequestAction(req.id, "ACCEPT")
                        }
                        className="btn-press flex h-10 w-10 items-center justify-center rounded-xl bg-[var(--verified-green)] text-white"
                        aria-label={`Accept ${req.passenger.fullName}`}
                      >
                        <Check className="h-4 w-4" />
                      </button>
                      <button
                        type="button"
                        disabled={busyAction !== null}
                        onClick={() =>
                          void handleRequestAction(req.id, "REJECT")
                        }
                        className="btn-press flex h-10 w-10 items-center justify-center rounded-xl bg-rose-500/15 text-rose-600 dark:text-rose-300"
                        aria-label={`Reject ${req.passenger.fullName}`}
                      >
                        <X className="h-4 w-4" />
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      disabled={busyAction !== null}
                      onClick={() =>
                        void handleRequestAction(req.id, "TOGGLE_PAYMENT")
                      }
                      className={`btn-press min-h-[36px] shrink-0 rounded-full px-3 text-[11px] font-bold ${
                        req.paymentStatus === "SIMULATED_PAID"
                          ? "bg-[var(--verified-green)]/12 text-[var(--verified-green)]"
                          : "bg-amber-500/15 text-amber-800 dark:text-amber-300"
                      }`}
                    >
                      {req.paymentStatus === "SIMULATED_PAID"
                        ? "Settled (Demo)"
                        : "Mark Settled"}
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* PASSENGER BOOKING / STATUS */}
      {!isDriver && (
        <div className="space-y-3">
          {!me ? (
            <Link
              href={`/login?next=/rides/${ride.id}`}
              className="btn-press flex min-h-[48px] w-full items-center justify-center rounded-2xl bg-[var(--accent-signal)] text-sm font-extrabold text-white"
            >
              Sign in to request a seat
            </Link>
          ) : myRequest ? (
            <div className="space-y-2.5 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-extrabold text-[var(--text-ink)]">
                  Your seat: {myRequest.status}
                </span>
                <span className="rounded-full bg-amber-500/15 px-2 py-0.5 text-[10px] font-bold text-amber-800 dark:text-amber-300">
                  Payment: Demo Simulation
                </span>
              </div>
              <p className="text-[11px] text-[var(--text-muted)]">
                Pickup: {myRequest.pickupLabel}
              </p>
              <div className="flex items-center gap-2">
                {myRequest.status === "ACCEPTED" && (
                  <button
                    type="button"
                    disabled={busyAction !== null}
                    onClick={() =>
                      void handleRequestAction(myRequest.id, "TOGGLE_PAYMENT")
                    }
                    className="btn-press inline-flex min-h-[44px] flex-1 items-center justify-center gap-1.5 rounded-xl bg-[var(--verified-green)] text-xs font-extrabold text-white"
                  >
                    <CheckCircle2 className="h-4 w-4" />
                    {myRequest.paymentStatus === "SIMULATED_PAID"
                      ? "Fuel Split Settled"
                      : `Settle ${formatInr(ride.costPerSeatInr)} (Demo)`}
                  </button>
                )}
                {(myRequest.status === "PENDING" ||
                  myRequest.status === "ACCEPTED") && (
                  <button
                    type="button"
                    disabled={busyAction !== null}
                    onClick={() =>
                      void handleRequestAction(myRequest.id, "CANCEL")
                    }
                    className="btn-press min-h-[44px] rounded-xl border border-rose-500/35 px-3.5 text-xs font-bold text-rose-600 dark:text-rose-300"
                  >
                    Cancel
                  </button>
                )}
              </div>
            </div>
          ) : ride.status === "OPEN" && ride.seatsAvailable > 0 ? (
            <form onSubmit={handleRequestSeat} className="space-y-2.5">
              <LocationAutocomplete
                label="Your pickup spot"
                placeholder="Use GPS or tap map to set pickup"
                value={pickup}
                onChange={onPickupChange}
                dotColor="green"
                allowCurrentLocation
                compact
              />
              <button
                type="submit"
                disabled={requesting || !pickup}
                className="btn-press flex min-h-[50px] w-full items-center justify-center rounded-2xl bg-[var(--accent-signal)] text-sm font-extrabold text-white active:bg-[var(--accent-signal-hover)] disabled:opacity-45"
              >
                {requesting
                  ? "Sending request…"
                  : `Request Seat · ${formatInr(ride.costPerSeatInr)}`}
              </button>
            </form>
          ) : (
            <p className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3.5 text-center text-xs font-semibold text-[var(--text-muted)]">
              This ride is currently {ride.status.toLowerCase()} with{" "}
              {ride.seatsAvailable} seats available.
            </p>
          )}
        </div>
      )}

      {/* Peer Review Card */}
      {canReview && reviewTargetId && !alreadyReviewed && (
        <form
          onSubmit={handleSubmitReview}
          className="space-y-2.5 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3.5"
        >
          <p className="text-xs font-extrabold text-[var(--text-ink)]">
            Rate your campus co-rider
          </p>
          <div className="flex items-center gap-1.5">
            {[1, 2, 3, 4, 5].map((star) => (
              <button
                key={star}
                type="button"
                onClick={() => setReviewRating(star)}
                aria-label={`${star} stars`}
                className="flex h-10 w-10 items-center justify-center rounded-xl bg-[var(--bg-surface)]"
              >
                <Star
                  className={`h-5 w-5 ${
                    star <= reviewRating
                      ? "fill-amber-400 text-amber-400"
                      : "text-[var(--text-muted)]"
                  }`}
                />
              </button>
            ))}
          </div>
          <input
            type="text"
            maxLength={200}
            value={reviewComment}
            onChange={(e) => setReviewComment(e.target.value)}
            placeholder="Quick note (punctual, smooth drive…)"
            className="min-h-[44px] w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 text-base text-[var(--text-ink)]"
          />
          <button
            type="submit"
            disabled={submittingReview}
            className="btn-press min-h-[44px] w-full rounded-xl bg-[var(--text-ink)] text-xs font-extrabold text-[var(--bg-surface)]"
          >
            {submittingReview ? "Saving…" : "Submit Rating"}
          </button>
        </form>
      )}
    </div>
  );
}
