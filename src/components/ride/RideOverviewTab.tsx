"use client";

import Link from "next/link";
import { useState, type FormEvent } from "react";
import {
  BadgeCheck,
  Car,
  Check,
  CheckCircle2,
  MapPin,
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
import type { RideDetail, RideRequestItem } from "@/components/ride/types";
import { formatInr } from "@/lib/cost";
import {
  deriveBoardingPin,
  formatRelativeTime,
  getInitials,
  shortPlace,
} from "@/lib/format";
import { hapticImpact, hapticNotify } from "@/lib/hapticsClient";
import { useLiveLocation } from "@/lib/liveLocationStore";
import type { CurrentUser } from "@/lib/useCurrentUser";

interface RideOverviewTabProps {
  ride: RideDetail;
  me: CurrentUser | null;
  editingPickupForId: string | null;
  driverDraftPickup: SelectedLocation | null;
  onStartEditPickup: (req: RideRequestItem) => void;
  onCancelEditPickup: () => void;
  onDriverDraftPickupChange: (loc: SelectedLocation | null) => void;
  onReload: () => Promise<void>;
  onNotice: (text: string) => void;
  onCelebrate: () => void;
}

export function RideOverviewTab({
  ride,
  me,
  editingPickupForId,
  driverDraftPickup,
  onStartEditPickup,
  onCancelEditPickup,
  onDriverDraftPickupChange,
  onReload,
  onNotice,
  onCelebrate,
}: RideOverviewTabProps) {
  const { location: liveLoc } = useLiveLocation();

  const [manualRiderLoc, setManualRiderLoc] = useState<SelectedLocation | null>(
    null
  );
  const [requesting, setRequesting] = useState(false);
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [reviewRating, setReviewRating] = useState(5);
  const [reviewComment, setReviewComment] = useState("");
  const [submittingReview, setSubmittingReview] = useState(false);

  const isDriver = me?.id === ride.driverId;
  const myRequest = me
    ? ride.requests.find((r) => r.passengerId === me.id) ?? null
    : null;
  const isAcceptedRider = myRequest?.status === "ACCEPTED";
  const acceptedRequests = ride.requests.filter((r) => r.status === "ACCEPTED");
  const pendingRequests = ride.requests.filter((r) => r.status === "PENDING");
  const boardingPin = deriveBoardingPin(ride.id);

  // Rider's location for requesting a seat: auto-uses persistent live GPS
  const riderEffectiveLoc: SelectedLocation | null =
    manualRiderLoc ??
    (liveLoc
      ? { label: liveLoc.label, lat: liveLoc.lat, lng: liveLoc.lng }
      : null);

  const canReview =
    Boolean(me) &&
    ride.status === "COMPLETED" &&
    (isAcceptedRider || (isDriver && acceptedRequests.length > 0));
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
      const payload: Record<string, unknown> = { status: nextStatus };
      if (nextStatus === "IN_PROGRESS" && liveLoc) {
        payload.liveLat = liveLoc.lat;
        payload.liveLng = liveLoc.lng;
      }
      const res = await fetch(`/api/rides/${ride.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) {
        onNotice(data.error ?? "Status update failed.");
        return;
      }
      if (nextStatus === "IN_PROGRESS") {
        onNotice("Ride started! Live location sharing is now active.");
      } else if (nextStatus === "COMPLETED") {
        onCelebrate();
        onNotice("Ride completed! Rate your co-rider below.");
      } else {
        onNotice(`Ride updated to ${nextStatus.replace("_", " ").toLowerCase()}.`);
      }
      await onReload();
    } finally {
      setBusyAction(null);
    }
  }

  async function handleRequestSeat(e: FormEvent): Promise<void> {
    e.preventDefault();
    const loc = riderEffectiveLoc ?? {
      label: ride.originLabel,
      lat: ride.originLat,
      lng: ride.originLng,
    };
    setRequesting(true);
    void hapticImpact("medium");
    try {
      const res = await fetch("/api/requests", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          rideId: ride.id,
          pickupLabel: loc.label,
          pickupLat: loc.lat,
          pickupLng: loc.lng,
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
      onNotice(
        "Request sent with your live location! Waiting for driver to confirm pickup."
      );
      await onReload();
    } finally {
      setRequesting(false);
    }
  }

  async function handleRequestAction(
    requestId: string,
    action: "ACCEPT" | "SET_PICKUP" | "REJECT" | "CANCEL" | "TOGGLE_PAYMENT",
    pickupOverride?: SelectedLocation | null
  ): Promise<void> {
    setBusyAction(`${requestId}:${action}`);
    void hapticImpact("light");
    try {
      const body: Record<string, unknown> = { action };
      if (pickupOverride && (action === "ACCEPT" || action === "SET_PICKUP")) {
        body.pickupLabel = pickupOverride.label;
        body.pickupLat = pickupOverride.lat;
        body.pickupLng = pickupOverride.lng;
      }

      const res = await fetch(`/api/requests/${requestId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) {
        onNotice(data.error ?? "Action failed.");
        return;
      }
      if (action === "ACCEPT") {
        onCelebrate();
        onCancelEditPickup();
        onNotice("Seat confirmed & pickup point shared with rider!");
      } else if (action === "SET_PICKUP") {
        onCancelEditPickup();
        onNotice("Pickup point updated and sent to rider.");
      }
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
      onNotice("Thanks! Your rating has been saved.");
      await onReload();
    } finally {
      setSubmittingReview(false);
    }
  }

  return (
    <div className="space-y-3.5">
      {/* Driver Identity & Price Row */}
      <div className="flex items-center justify-between gap-3 rounded-[16px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3.5">
        <div className="flex min-w-0 items-center gap-3">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[var(--primary)] text-xs font-bold text-[var(--on-primary)]">
            {getInitials(ride.driver.fullName)}
          </span>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-1.5">
              <p className="truncate text-[14px] font-bold text-[var(--text-ink)]">
                {ride.driver.fullName}
              </p>
              {(ride.driver.rvceVerified ||
                ride.driver.idVerificationStatus === "APPROVED") && (
                <span className="inline-flex shrink-0 items-center gap-1 rounded-full border border-[var(--border-subtle)] bg-[var(--bg-subtle)] px-2 py-0.5 text-[10px] font-semibold text-[var(--text-ink)]">
                  <BadgeCheck className="h-3 w-3 shrink-0 text-[var(--status-green)]" />
                  <span>
                    {ride.driver.rvceVerified ? "RVCE Verified" : "Verified"}
                  </span>
                </span>
              )}
            </div>
            <p className="flex items-center gap-1.5 truncate text-[12px] text-[var(--text-muted)]">
              <Star className="h-3 w-3 fill-amber-400 text-amber-400" />
              <span>
                {ride.driver.totalRatings > 0
                  ? `${ride.driver.avgRating.toFixed(1)} (${ride.driver.totalRatings})`
                  : "New"}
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
              aria-label="Call driver"
              className="btn-press flex h-10 w-10 items-center justify-center rounded-full border border-[var(--border-subtle)] bg-[var(--bg-subtle)] text-[var(--text-ink)]"
            >
              <Phone className="h-4 w-4" />
            </a>
          )}
          <span className="rounded-full bg-[var(--bg-subtle)] px-2.5 py-1 font-mono text-xs font-bold tabular-nums text-[var(--text-ink)]">
            {formatInr(ride.costPerSeatInr)}/seat
          </span>
        </div>
      </div>

      {/* Route Summary */}
      <div className="space-y-1.5 rounded-[16px] bg-[var(--bg-subtle)] p-3.5 text-xs">
        <div className="flex items-center justify-between gap-2">
          <span className="font-bold text-[var(--text-ink)]">
            {shortPlace(ride.originLabel)} → {shortPlace(ride.destLabel)}
          </span>
          {ride.womenOnly && (
            <span className="inline-flex shrink-0 items-center gap-1 rounded-full border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2 py-0.5 text-[10px] font-semibold text-[var(--text-ink)]">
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
          <p className="pt-0.5 text-[11px] text-[var(--text-muted)]">
            {ride.notes}
          </p>
        )}
      </div>

      {/* LIVE TRACKING STATUS BANNER (Real GPS once Ride Started!) */}
      {ride.status === "IN_PROGRESS" && (
        <div className="flex items-center justify-between gap-3 rounded-[16px] border border-[var(--status-green)]/40 bg-[var(--bg-surface)] p-3.5">
          <div className="flex min-w-0 items-center gap-2.5">
            <span className="relative flex h-3 w-3 shrink-0">
              <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-[var(--status-green)] opacity-75" />
              <span className="relative inline-flex h-3 w-3 rounded-full bg-[var(--status-green)]" />
            </span>
            <div className="min-w-0">
              <p className="text-[13px] font-bold text-[var(--text-ink)]">
                Ride in Progress · Live Location
              </p>
              <p className="truncate text-[11px] text-[var(--text-muted)]">
                {ride.liveUpdatedAt
                  ? `Following ${ride.liveUpdatedByName ?? "ride"} · ${formatRelativeTime(ride.liveUpdatedAt)}`
                  : "Sharing live GPS automatically…"}
              </p>
            </div>
          </div>
          <Navigation className="h-4 w-4 shrink-0 text-[var(--gps-blue)]" />
        </div>
      )}

      {/* BOTH-SIDES START / FINISH RIDE CONTROLS (Driver OR Accepted Rider!) */}
      {(isDriver || isAcceptedRider) &&
        ride.status !== "COMPLETED" &&
        ride.status !== "CANCELLED" && (
          <div className="space-y-2">
            {/* Boarding PIN when confirmed */}
            <div className="flex items-center justify-between rounded-[14px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3.5 py-2.5">
              <span className="text-xs font-medium text-[var(--text-muted)]">
                Boarding PIN
              </span>
              <span className="font-mono text-sm font-bold tracking-[0.2em] text-[var(--text-ink)]">
                {boardingPin}
              </span>
            </div>

            <div className="flex items-center gap-2">
              {(ride.status === "OPEN" || ride.status === "CONFIRMED") &&
                (acceptedRequests.length > 0 || isAcceptedRider) && (
                  <button
                    type="button"
                    disabled={busyAction !== null}
                    onClick={() => void handleStatusTransition("IN_PROGRESS")}
                    className="btn-press flex min-h-[48px] flex-1 items-center justify-center gap-2 rounded-full bg-[var(--primary)] px-4 text-[14px] font-semibold text-[var(--on-primary)] disabled:opacity-50"
                  >
                    <Play className="h-4 w-4" />
                    Start Ride &amp; Share Location
                  </button>
                )}

              {ride.status === "IN_PROGRESS" && (
                <button
                  type="button"
                  disabled={busyAction !== null}
                  onClick={() => void handleStatusTransition("COMPLETED")}
                  className="btn-press flex min-h-[48px] flex-1 items-center justify-center gap-2 rounded-full bg-[var(--primary)] px-4 text-[14px] font-semibold text-[var(--on-primary)] disabled:opacity-50"
                >
                  <CheckCircle2 className="h-4 w-4" />
                  Finish Ride
                </button>
              )}

              {isDriver && (
                <button
                  type="button"
                  disabled={busyAction !== null}
                  onClick={() => void handleStatusTransition("CANCELLED")}
                  className="btn-press min-h-[48px] rounded-full border border-[var(--sos-red)]/40 bg-[var(--sos-red-soft)] px-4 text-[13px] font-semibold text-[var(--sos-red-text)]"
                >
                  Cancel
                </button>
              )}
            </div>
          </div>
        )}

      {/* DRIVER VIEW: PENDING & ACCEPTED RIDERS (with Driver-Assigned Pickup Point!) */}
      {isDriver && (
        <div className="space-y-2.5">
          {pendingRequests.length === 0 && acceptedRequests.length === 0 ? (
            <div className="rounded-[16px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 text-center text-xs text-[var(--text-muted)]">
              Waiting for students heading your way to request a seat.
            </div>
          ) : (
            <>
              <p className="text-xs font-bold text-[var(--text-ink)]">
                Riders ({acceptedRequests.length} confirmed ·{" "}
                {pendingRequests.length} pending)
              </p>

              {[...pendingRequests, ...acceptedRequests].map((req) => {
                const isEditingThis = editingPickupForId === req.id;
                return (
                  <div
                    key={req.id}
                    className="space-y-2.5 rounded-[16px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3.5"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="truncate text-[13px] font-bold text-[var(--text-ink)]">
                          {req.passenger.fullName}
                        </p>
                        <p className="mt-0.5 flex items-center gap-1 truncate text-[12px] text-[var(--text-muted)]">
                          <MapPin className="h-3.5 w-3.5 shrink-0 text-[var(--status-green)]" />
                          <span>
                            {req.status === "PENDING" ? "Near: " : "Pickup: "}
                            {shortPlace(req.pickupLabel)}
                          </span>
                        </p>
                      </div>
                      <span className="shrink-0 rounded-full bg-[var(--bg-subtle)] px-2.5 py-0.5 text-[11px] font-semibold text-[var(--text-ink)]">
                        {req.status === "ACCEPTED" ? "Confirmed" : "Pending"}
                      </span>
                    </div>

                    {/* Driver Pickup Point Selector (Tap map or search landmark!) */}
                    {isEditingThis ? (
                      <div className="space-y-2.5 rounded-[12px] bg-[var(--bg-subtle)] p-3">
                        <p className="text-[11px] font-semibold text-[var(--text-ink)]">
                          Set meeting pickup point (tap map or search):
                        </p>
                        <LocationAutocomplete
                          placeholder="Choose pickup point along route"
                          value={driverDraftPickup}
                          onChange={onDriverDraftPickupChange}
                          dotColor="green"
                          compact
                        />
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            disabled={!driverDraftPickup || busyAction !== null}
                            onClick={() =>
                              void handleRequestAction(
                                req.id,
                                req.status === "PENDING"
                                  ? "ACCEPT"
                                  : "SET_PICKUP",
                                driverDraftPickup
                              )
                            }
                            className="btn-press flex min-h-[42px] flex-1 items-center justify-center gap-1.5 rounded-full bg-[var(--primary)] px-3 text-xs font-semibold text-[var(--on-primary)] disabled:opacity-50"
                          >
                            <Check className="h-4 w-4" />
                            {req.status === "PENDING"
                              ? "Confirm Pickup & Accept"
                              : "Save Pickup Point"}
                          </button>
                          <button
                            type="button"
                            onClick={onCancelEditPickup}
                            className="btn-press min-h-[42px] rounded-full border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3.5 text-xs font-semibold text-[var(--text-ink)]"
                          >
                            Cancel
                          </button>
                        </div>
                      </div>
                    ) : req.status === "PENDING" ? (
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => onStartEditPickup(req)}
                          className="btn-press flex min-h-[42px] flex-1 items-center justify-center gap-1.5 rounded-full bg-[var(--primary)] px-3 text-xs font-semibold text-[var(--on-primary)]"
                        >
                          <MapPin className="h-3.5 w-3.5" />
                          Set Pickup &amp; Accept
                        </button>
                        <button
                          type="button"
                          disabled={busyAction !== null}
                          onClick={() =>
                            void handleRequestAction(req.id, "REJECT")
                          }
                          aria-label={`Decline ${req.passenger.fullName}`}
                          className="btn-press flex h-[42px] w-[42px] shrink-0 items-center justify-center rounded-full border border-[var(--border-subtle)] bg-[var(--bg-subtle)] text-[var(--text-ink)]"
                        >
                          <X className="h-4 w-4" />
                        </button>
                      </div>
                    ) : (
                      <div className="flex items-center justify-between gap-2">
                        <button
                          type="button"
                          onClick={() => onStartEditPickup(req)}
                          className="btn-press min-h-[36px] rounded-full border border-[var(--border-subtle)] bg-[var(--bg-subtle)] px-3 text-[11px] font-semibold text-[var(--text-ink)]"
                        >
                          Change Pickup
                        </button>
                        <button
                          type="button"
                          disabled={busyAction !== null}
                          onClick={() =>
                            void handleRequestAction(req.id, "TOGGLE_PAYMENT")
                          }
                          className="btn-press min-h-[36px] rounded-full border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 text-[11px] font-semibold text-[var(--text-ink)]"
                        >
                          {req.paymentStatus === "SIMULATED_PAID"
                            ? "Paid (Demo Simulation)"
                            : "Mark Paid (Demo)"}
                        </button>
                      </div>
                    )}
                  </div>
                );
              })}
            </>
          )}
        </div>
      )}

      {/* RIDER VIEW: REQUEST SEAT OR VIEW DRIVER-SET PICKUP */}
      {!isDriver && (
        <div className="space-y-3">
          {!me ? (
            <Link
              href={`/login?next=/rides/${ride.id}`}
              className="btn-press flex min-h-[48px] w-full items-center justify-center rounded-full bg-[var(--primary)] text-[14px] font-semibold text-[var(--on-primary)]"
            >
              Sign in to request seat
            </Link>
          ) : myRequest ? (
            <div className="space-y-2.5 rounded-[16px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[13px] font-bold text-[var(--text-ink)]">
                  {myRequest.status === "ACCEPTED"
                    ? "Seat Confirmed"
                    : myRequest.status === "PENDING"
                    ? "Waiting for Driver"
                    : `Request ${myRequest.status.toLowerCase()}`}
                </span>
                {myRequest.status === "ACCEPTED" && (
                  <span className="rounded-full bg-[var(--bg-subtle)] px-2 py-0.5 text-[10px] font-semibold text-[var(--text-muted)]">
                    Demo Simulation Pay
                  </span>
                )}
              </div>

              <div className="flex items-start gap-2 rounded-[12px] bg-[var(--bg-subtle)] p-2.5 text-xs">
                <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-[var(--status-green)]" />
                <div>
                  <p className="font-semibold text-[var(--text-ink)]">
                    {myRequest.status === "ACCEPTED"
                      ? "Pickup point set by driver:"
                      : "Your shared location:"}
                  </p>
                  <p className="text-[var(--text-muted)]">
                    {myRequest.pickupLabel}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2">
                {myRequest.status === "ACCEPTED" && (
                  <button
                    type="button"
                    disabled={busyAction !== null}
                    onClick={() =>
                      void handleRequestAction(myRequest.id, "TOGGLE_PAYMENT")
                    }
                    className="btn-press flex min-h-[42px] flex-1 items-center justify-center gap-1.5 rounded-full border border-[var(--border-subtle)] bg-[var(--bg-subtle)] text-xs font-semibold text-[var(--text-ink)]"
                  >
                    <CheckCircle2 className="h-4 w-4 text-[var(--status-green)]" />
                    {myRequest.paymentStatus === "SIMULATED_PAID"
                      ? "Settled (Demo Simulation)"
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
                    className="btn-press min-h-[42px] rounded-full border border-[var(--sos-red)]/40 bg-[var(--sos-red-soft)] px-4 text-xs font-semibold text-[var(--sos-red-text)]"
                  >
                    Cancel
                  </button>
                )}
              </div>
            </div>
          ) : ride.status === "OPEN" && ride.seatsAvailable > 0 ? (
            <form onSubmit={handleRequestSeat} className="space-y-2.5">
              <div className="rounded-[14px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3 text-xs">
                <div className="flex items-center gap-2">
                  <span
                    className={`h-2 w-2 shrink-0 rounded-full ${
                      riderEffectiveLoc
                        ? "bg-[var(--status-green)]"
                        : "bg-[var(--gps-blue)] animate-pulse"
                    }`}
                  />
                  <p className="truncate font-semibold text-[var(--text-ink)]">
                    {riderEffectiveLoc
                      ? `Your location: ${shortPlace(riderEffectiveLoc.label)}`
                      : "Detecting your live location…"}
                  </p>
                </div>
                <p className="mt-1 text-[11px] text-[var(--text-muted)]">
                  The driver will set your exact pickup point along the route
                  based on your location.
                </p>
                {!riderEffectiveLoc && (
                  <div className="mt-2">
                    <LocationAutocomplete
                      placeholder="Or enter your current area"
                      value={manualRiderLoc}
                      onChange={setManualRiderLoc}
                      dotColor="green"
                      allowCurrentLocation
                      compact
                    />
                  </div>
                )}
              </div>

              <button
                type="submit"
                disabled={requesting}
                className="btn-press flex min-h-[50px] w-full items-center justify-center rounded-full bg-[var(--primary)] text-[14px] font-semibold text-[var(--on-primary)] disabled:opacity-50"
              >
                {requesting
                  ? "Sending request…"
                  : `Request Seat · ${formatInr(ride.costPerSeatInr)}`}
              </button>
            </form>
          ) : (
            <p className="rounded-[16px] bg-[var(--bg-subtle)] p-3.5 text-center text-xs text-[var(--text-muted)]">
              This ride is {ride.status.toLowerCase()} ({ride.seatsAvailable}{" "}
              seats left).
            </p>
          )}
        </div>
      )}

      {/* Post-Trip Peer Rating */}
      {canReview && reviewTargetId && !alreadyReviewed && (
        <form
          onSubmit={handleSubmitReview}
          className="space-y-2.5 rounded-[16px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3.5"
        >
          <p className="text-xs font-bold text-[var(--text-ink)]">
            Rate your co-rider
          </p>
          <div className="flex items-center gap-1.5">
            {[1, 2, 3, 4, 5].map((star) => (
              <button
                key={star}
                type="button"
                onClick={() => setReviewRating(star)}
                aria-label={`${star} stars`}
                className="flex h-10 w-10 items-center justify-center rounded-full bg-[var(--bg-subtle)]"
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
            placeholder="Optional comment…"
            className="min-h-[44px] w-full rounded-[12px] border border-[var(--border-subtle)] bg-[var(--bg-subtle)] px-3 text-base text-[var(--text-ink)]"
          />
          <button
            type="submit"
            disabled={submittingReview}
            className="btn-press min-h-[44px] w-full rounded-full bg-[var(--primary)] text-xs font-semibold text-[var(--on-primary)]"
          >
            {submittingReview ? "Saving…" : "Submit Rating"}
          </button>
        </form>
      )}
    </div>
  );
}
