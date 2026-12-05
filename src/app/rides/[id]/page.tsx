"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
} from "react";
import {
  AlertTriangle,
  BadgeCheck,
  Car,
  Check,
  CheckCircle2,
  Clock,
  Flag,
  Fuel,
  MapPin,
  Maximize2,
  MessageSquare,
  Minimize2,
  Navigation,
  Phone,
  Play,
  Route,
  Send,
  Shield,
  Star,
  Users,
  X,
} from "lucide-react";
import { RideMap } from "@/components/map/RideMap";
import {
  LocationAutocomplete,
  type SelectedLocation,
} from "@/components/map/LocationAutocomplete";
import { ConfettiBurst } from "@/components/ui/ConfettiBurst";
import { HoldSosButton, type LiveSosState } from "@/components/sos/HoldSosButton";
import { estimateFuelSplit, formatInr, type CostVehicleType } from "@/lib/cost";
import {
  deriveBoardingPin,
  formatFallbackPin,
  formatRelativeTime,
  shortPlace,
} from "@/lib/format";
import {
  interpolateAlongPolyline,
  parsePolyline,
  type LatLng,
} from "@/lib/geo";

interface RideUser {
  id: string;
  fullName: string;
  gender: "MALE" | "FEMALE" | "OTHER";
  idVerificationStatus: "NONE" | "PENDING" | "APPROVED" | "REJECTED";
  vehicleType?: CostVehicleType;
  vehicleModel?: string | null;
  vehiclePlate?: string | null;
  avgRating: number;
  totalRatings: number;
  phone: string | null;
  emergencyContactName: string | null;
  emergencyContactPhone: string | null;
}

interface RideRequestItem {
  id: string;
  passengerId: string;
  pickupLabel: string;
  pickupLat: number;
  pickupLng: number;
  status: "PENDING" | "ACCEPTED" | "REJECTED" | "CANCELLED";
  paymentStatus: "UNPAID" | "SIMULATED_PAID";
  passenger: RideUser;
}

interface ReviewItem {
  id: string;
  rating: number;
  comment: string | null;
  author: { id: string; fullName: string };
  target: { id: string; fullName: string };
  createdAt: string;
}

interface SosItem {
  id: string;
  lat: number;
  lng: number;
  note: string | null;
  status: "ACTIVE" | "ACKNOWLEDGED" | "RESOLVED";
  resolved: boolean;
  createdAt: string;
  user: {
    id: string;
    username?: string | null;
    fullName: string;
    emergencyContactName: string | null;
    emergencyContactPhone: string | null;
  };
  deliveries?: LiveSosState["deliveries"];
}

interface RideDetail {
  id: string;
  driverId: string;
  originLabel: string;
  originLat: number;
  originLng: number;
  destLabel: string;
  destLat: number;
  destLng: number;
  routePolyline: string;
  distanceKm: number;
  estimatedDurationMin: number;
  departureTime: string;
  seatsTotal: number;
  seatsAvailable: number;
  costPerSeatInr: number;
  womenOnly: boolean;
  status: "OPEN" | "CONFIRMED" | "IN_PROGRESS" | "COMPLETED" | "CANCELLED";
  notes: string | null;
  driver: RideUser;
  requests: RideRequestItem[];
  reviews: ReviewItem[];
  sosEvents: SosItem[];
}

interface ChatMessage {
  id: string;
  body: string;
  createdAt: string;
  senderId: string;
  receiverId: string;
  sender: { id: string; fullName: string };
  receiver: { id: string; fullName: string };
  optimistic?: boolean;
}

interface SessionUser {
  id: string;
  fullName: string;
  role: "STUDENT" | "ADMIN";
  gender: "MALE" | "FEMALE" | "OTHER";
}

const STAGE_STEPS: ReadonlyArray<{
  key: RideDetail["status"];
  label: string;
}> = [
  { key: "OPEN", label: "Open" },
  { key: "CONFIRMED", label: "Confirmed" },
  { key: "IN_PROGRESS", label: "En Route" },
  { key: "COMPLETED", label: "Arrived" },
];

function getStageIndex(status: RideDetail["status"]): number {
  const idx = STAGE_STEPS.findIndex((s) => s.key === status);
  return idx === -1 ? 0 : idx;
}

export default function RideDetailPage() {
  const params = useParams<{ id: string }>();
  const rideId = params.id;

  const [me, setMe] = useState<SessionUser | null>(null);
  const [ride, setRide] = useState<RideDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [actionNotice, setActionNotice] = useState<string | null>(null);
  const [showConfetti, setShowConfetti] = useState(false);

  const [mapExpanded, setMapExpanded] = useState(false);
  const [activeTab, setActiveTab] = useState<"PASS" | "CHAT" | "SAFETY">("PASS");

  const [pickup, setPickup] = useState<SelectedLocation | null>(null);
  const [requesting, setRequesting] = useState(false);

  const [simProgress, setSimProgress] = useState(0.12);
  const [simRunning, setSimRunning] = useState(true);

  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [chatInput, setChatInput] = useState("");
  const [chatTargetId, setChatTargetId] = useState<string>("");
  const [chatError, setChatError] = useState<string | null>(null);
  const [sendingChat, setSendingChat] = useState(false);
  const chatScrollRef = useRef<HTMLDivElement>(null);

  const [reviewTargetId, setReviewTargetId] = useState<string>("");
  const [reviewRating, setReviewRating] = useState(5);
  const [reviewComment, setReviewComment] = useState("");
  const [submittingReview, setSubmittingReview] = useState(false);

  const [reportTargetId, setReportTargetId] = useState("");
  const [reportReason, setReportReason] = useState("Unsafe driving or behavior");
  const [reportDetails, setReportDetails] = useState("");
  const [submittingReport, setSubmittingReport] = useState(false);

  const reloadRide = useCallback(async () => {
    const res = await fetch(`/api/rides/${rideId}`, { cache: "no-store" });
    if (res.ok) {
      const data = (await res.json()) as { ride: RideDetail };
      setRide(data.ride);
    }
  }, [rideId]);

  useEffect(() => {
    let cancelled = false;
    async function init(): Promise<void> {
      try {
        const [meRes, rideRes] = await Promise.all([
          fetch("/api/auth/me", { cache: "no-store" }),
          fetch(`/api/rides/${rideId}`, { cache: "no-store" }),
        ]);
        if (cancelled) return;
        if (meRes.ok) {
          const meData = (await meRes.json()) as { user: SessionUser | null };
          setMe(meData.user);
        }
        if (!rideRes.ok) {
          const errData = (await rideRes.json()) as { error?: string };
          setError(errData.error ?? "Unable to load ride.");
          return;
        }
        const rideData = (await rideRes.json()) as { ride: RideDetail };
        setRide(rideData.ride);
        setPickup({
          label: rideData.ride.originLabel,
          lat: rideData.ride.originLat,
          lng: rideData.ride.originLng,
        });
      } catch {
        if (!cancelled) setError("Network error while loading ride.");
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    void init();
    return () => {
      cancelled = true;
    };
  }, [rideId]);

  const isDriver = Boolean(me && ride && me.id === ride.driverId);
  const myRequest = useMemo(
    () => ride?.requests.find((r) => r.passengerId === me?.id) ?? null,
    [ride, me]
  );

  const isSosParticipant = Boolean(
    me &&
      ride &&
      (isDriver ||
        me.role === "ADMIN" ||
        (myRequest &&
          (myRequest.status === "PENDING" || myRequest.status === "ACCEPTED")))
  );

  const polyline = useMemo<LatLng[]>(() => {
    if (!ride) return [];
    const parsed = parsePolyline(ride.routePolyline);
    if (parsed.length >= 2) return parsed;
    return [
      { lat: ride.originLat, lng: ride.originLng },
      { lat: ride.destLat, lng: ride.destLng },
    ];
  }, [ride]);

  useEffect(() => {
    if (!ride || ride.status !== "IN_PROGRESS" || !simRunning) {
      return;
    }
    const timer = setInterval(() => {
      setSimProgress((prev) =>
        prev >= 0.98 ? 0.05 : Number((prev + 0.03).toFixed(3))
      );
    }, 1500);
    return () => clearInterval(timer);
  }, [ride, simRunning]);

  const liveCoords = useMemo<LatLng | null>(() => {
    if (!ride || ride.status !== "IN_PROGRESS" || polyline.length < 2) {
      return null;
    }
    return interpolateAlongPolyline(polyline, simProgress);
  }, [ride, polyline, simProgress]);

  useEffect(() => {
    if (!me || !ride) return;
    let cancelled = false;
    async function pollMessages(): Promise<void> {
      try {
        const res = await fetch(`/api/messages?rideId=${rideId}`, {
          cache: "no-store",
        });
        if (!cancelled && res.ok) {
          const data = (await res.json()) as { messages: ChatMessage[] };
          setMessages(data.messages ?? []);
        }
      } catch {
        // Ignore transient poll errors
      }
    }
    void pollMessages();
    const interval = setInterval(() => {
      void pollMessages();
    }, 3000);
    return () => {
      cancelled = true;
      clearInterval(interval);
    };
  }, [me, ride, rideId]);

  useEffect(() => {
    const el = chatScrollRef.current;
    if (el) {
      el.scrollTop = el.scrollHeight;
    }
  }, [messages.length, activeTab]);

  const driverThreads = useMemo(() => {
    if (!ride || !isDriver) return [];
    const map = new Map<string, { id: string; fullName: string }>();

    for (let i = messages.length - 1; i >= 0; i--) {
      const m = messages[i];
      if (m.senderId !== ride.driverId && !map.has(m.senderId)) {
        map.set(m.senderId, { id: m.senderId, fullName: m.sender.fullName });
      }
      if (m.receiverId !== ride.driverId && !map.has(m.receiverId)) {
        map.set(m.receiverId, { id: m.receiverId, fullName: m.receiver.fullName });
      }
    }
    for (const r of ride.requests) {
      if (
        (r.status === "PENDING" || r.status === "ACCEPTED") &&
        !map.has(r.passengerId)
      ) {
        map.set(r.passengerId, {
          id: r.passengerId,
          fullName: r.passenger.fullName,
        });
      }
    }
    return Array.from(map.values());
  }, [ride, isDriver, messages]);

  const effectiveChatTargetId = isDriver
    ? chatTargetId && driverThreads.some((t) => t.id === chatTargetId)
      ? chatTargetId
      : driverThreads[0]?.id ?? ""
    : ride?.driverId ?? "";

  const visibleMessages = useMemo(() => {
    if (!isDriver || !effectiveChatTargetId) return messages;
    return messages.filter(
      (m) =>
        m.senderId === effectiveChatTargetId ||
        m.receiverId === effectiveChatTargetId
    );
  }, [isDriver, effectiveChatTargetId, messages]);

  const acceptedCoRiders = useMemo(() => {
    if (!ride || !me) return [];
    const list: Array<{ id: string; fullName: string }> = [];
    if (ride.driverId !== me.id) {
      list.push({
        id: ride.driverId,
        fullName: `${ride.driver.fullName} (Driver)`,
      });
    }
    for (const r of ride.requests) {
      if (r.status === "ACCEPTED" && r.passengerId !== me.id) {
        list.push({
          id: r.passengerId,
          fullName: `${r.passenger.fullName} (Rider)`,
        });
      }
    }
    return list;
  }, [ride, me]);

  const effectiveReviewTargetId =
    reviewTargetId || acceptedCoRiders[0]?.id || "";

  async function handlePickupMapClick(coords: LatLng): Promise<void> {
    const fallbackLabel = formatFallbackPin(coords);
    setPickup({ label: fallbackLabel, lat: coords.lat, lng: coords.lng });
    setActionNotice("Pickup pin updated from map.");
    try {
      const res = await fetch(
        `/api/geocode?lat=${encodeURIComponent(
          String(coords.lat)
        )}&lng=${encodeURIComponent(String(coords.lng))}`,
        { cache: "no-store" }
      );
      if (res.ok) {
        const data = (await res.json()) as { label?: string };
        if (typeof data.label === "string" && data.label.trim()) {
          setPickup({
            label: data.label.trim(),
            lat: coords.lat,
            lng: coords.lng,
          });
        }
      }
    } catch {
      // Keep clean fallback
    }
  }

  async function handleStatusTransition(
    nextStatus: RideDetail["status"]
  ): Promise<void> {
    setActionNotice(null);
    const res = await fetch(`/api/rides/${rideId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status: nextStatus }),
    });
    const data = (await res.json()) as { error?: string };
    if (!res.ok) {
      setActionNotice(data.error ?? "Status update failed");
      return;
    }
    setActionNotice(`Trip updated to ${nextStatus.replace("_", " ")}.`);
    await reloadRide();
  }

  async function handleRequestSeat(e: FormEvent): Promise<void> {
    e.preventDefault();
    if (!pickup) return;
    setRequesting(true);
    setActionNotice(null);
    try {
      const res = await fetch("/api/requests", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          rideId,
          pickupLabel: pickup.label,
          pickupLat: pickup.lat,
          pickupLng: pickup.lng,
        }),
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) {
        setActionNotice(data.error ?? "Could not request seat.");
        return;
      }
      setActionNotice("Seat request sent to the driver!");
      setShowConfetti(true);
      setTimeout(() => setShowConfetti(false), 1200);
      await reloadRide();
    } finally {
      setRequesting(false);
    }
  }

  async function handleRequestAction(
    requestId: string,
    action: "ACCEPT" | "REJECT" | "CANCEL" | "TOGGLE_PAYMENT"
  ): Promise<void> {
    setActionNotice(null);
    const res = await fetch(`/api/requests/${requestId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action }),
    });
    const data = (await res.json()) as { error?: string };
    if (!res.ok) {
      setActionNotice(data.error ?? "Action failed");
      return;
    }
    await reloadRide();
  }

  async function handleSendChat(e: FormEvent): Promise<void> {
    e.preventDefault();
    const trimmed = chatInput.trim();
    if (!trimmed || !me || !ride || !effectiveChatTargetId) return;

    setChatError(null);
    setSendingChat(true);

    const optimisticId = `optimistic-${Date.now()}`;
    const receiverName = isDriver
      ? driverThreads.find((t) => t.id === effectiveChatTargetId)?.fullName ??
        "Student"
      : ride.driver.fullName;

    const optimisticMsg: ChatMessage = {
      id: optimisticId,
      body: trimmed,
      createdAt: new Date().toISOString(),
      senderId: me.id,
      receiverId: effectiveChatTargetId,
      sender: { id: me.id, fullName: me.fullName },
      receiver: { id: effectiveChatTargetId, fullName: receiverName },
      optimistic: true,
    };

    setMessages((prev) => [...prev, optimisticMsg]);
    setChatInput("");

    try {
      const res = await fetch("/api/messages", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          rideId,
          receiverId: effectiveChatTargetId,
          body: trimmed,
        }),
      });
      const data = (await res.json()) as {
        message?: ChatMessage;
        error?: string;
      };
      if (!res.ok || !data.message) {
        setMessages((prev) => prev.filter((m) => m.id !== optimisticId));
        setChatInput(trimmed);
        setChatError(data.error ?? "Could not send message.");
        return;
      }
      const saved = data.message;
      setMessages((prev) =>
        prev.map((m) => (m.id === optimisticId ? saved : m))
      );
    } catch {
      setMessages((prev) => prev.filter((m) => m.id !== optimisticId));
      setChatInput(trimmed);
      setChatError("Network error — try again.");
    } finally {
      setSendingChat(false);
    }
  }

  async function handleResolveSos(sosId: string): Promise<void> {
    await fetch(`/api/sos/${sosId}`, {
      method: "PATCH",
    });
    await reloadRide();
  }

  async function handleSubmitReview(e: FormEvent): Promise<void> {
    e.preventDefault();
    if (!effectiveReviewTargetId) return;
    setSubmittingReview(true);
    try {
      const res = await fetch("/api/reviews", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          rideId,
          targetId: effectiveReviewTargetId,
          rating: reviewRating,
          comment: reviewComment.trim() || undefined,
        }),
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) {
        setActionNotice(data.error ?? "Review failed");
        return;
      }
      setReviewComment("");
      setActionNotice("Thanks! Your rating has been saved.");
      await reloadRide();
    } finally {
      setSubmittingReview(false);
    }
  }

  async function handleSubmitReport(e: FormEvent): Promise<void> {
    e.preventDefault();
    const targetId = reportTargetId || ride?.driverId;
    if (!targetId) return;
    setSubmittingReport(true);
    try {
      const res = await fetch("/api/reports", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          reportedUserId: targetId,
          rideId,
          reason: reportReason,
          details: reportDetails.trim() || undefined,
        }),
      });
      if (res.ok) {
        setReportDetails("");
        setActionNotice("Safety report sent to Campus Admin.");
      }
    } finally {
      setSubmittingReport(false);
    }
  }

  if (loading) {
    return (
      <div className="py-12 text-center text-sm text-[var(--text-muted)]">
        Loading ride pass…
      </div>
    );
  }

  if (error || !ride) {
    return (
      <div className="py-12 text-center space-y-3">
        <p className="text-sm text-rose-500">{error ?? "Ride not found."}</p>
        <Link
          href="/find"
          className="inline-block text-xs font-bold text-[var(--accent-signal)] underline"
        >
          Back to Find Ride
        </Link>
      </div>
    );
  }

  const fuelEstimate = estimateFuelSplit(
    ride.distanceKm,
    ride.driver.vehicleType ?? "CAR",
    ride.seatsTotal
  );
  const etaRemainingMin = Math.max(
    1,
    Math.round(ride.estimatedDurationMin * (1 - simProgress))
  );
  const activeSosEvents = ride.sosEvents.filter(
    (s) => !s.resolved && s.status !== "RESOLVED"
  );
  const latestActiveSos: LiveSosState | null = activeSosEvents[0]
    ? {
        id: activeSosEvents[0].id,
        status: activeSosEvents[0].status,
        lat: activeSosEvents[0].lat,
        lng: activeSosEvents[0].lng,
        createdAt: activeSosEvents[0].createdAt,
        deliveries: activeSosEvents[0].deliveries ?? [],
      }
    : null;
  const canPickOnMap =
    !isDriver && !myRequest && (ride.status === "OPEN" || ride.status === "CONFIRMED");

  const showObserverSosBanner =
    activeSosEvents.length > 0 && !(isSosParticipant && ride.status !== "CANCELLED");

  return (
    <div className="space-y-0 card-enter">
      <ConfettiBurst active={showConfetti} />

      {/* Observer/Admin SOS Alert Banner (participants manage SOS directly inside HoldSosButton) */}
      {showObserverSosBanner && (
        <div className="mb-3 space-y-2">
          {activeSosEvents.map((sos) => (
            <div
              key={sos.id}
              className="rounded-2xl border-2 border-rose-600 bg-rose-600/10 p-3.5 space-y-2"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 text-rose-700 dark:text-rose-300 font-bold text-xs">
                  <AlertTriangle className="h-4 w-4 shrink-0" />
                  <span>ACTIVE SOS — {sos.user.fullName}</span>
                  <span className="rounded-full bg-amber-500/20 px-2 py-0.5 text-[10px] font-bold uppercase text-amber-800 dark:text-amber-300">
                    Demo Simulation
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => void handleResolveSos(sos.id)}
                  className="btn-press rounded-xl bg-rose-600 px-3 py-1.5 text-xs font-bold text-white"
                >
                  Resolve
                </button>
              </div>
              <p className="text-[11px] text-rose-800 dark:text-rose-200 font-mono">
                GPS ({sos.lat.toFixed(4)}, {sos.lng.toFixed(4)}) ·{" "}
                {new Date(sos.createdAt).toLocaleTimeString("en-IN")}
              </p>
              {sos.user.emergencyContactPhone && (
                <p className="text-[11px] font-bold text-rose-900 dark:text-rose-100">
                  Guardian: {sos.user.emergencyContactName ?? "Emergency"} —{" "}
                  <span className="font-mono">{sos.user.emergencyContactPhone}</span>
                </p>
              )}
            </div>
          ))}
        </div>
      )}

      {/* Full-Bleed Map-First Viewport */}
      <div
        className={`relative -mx-4 ${showObserverSosBanner ? "" : "-mt-4"}`}
      >
        {/* Top-Right Status + Fare Pill */}
        <div className="pointer-events-none absolute top-3 right-3 z-20 inline-flex items-center gap-1.5 rounded-full border border-[var(--border-subtle)] bg-[var(--bg-surface)]/92 backdrop-blur-md px-3 py-1.5 text-[11px] font-bold shadow-md">
          <span className="h-2 w-2 rounded-full bg-[var(--accent-signal)]" />
          <span className="uppercase">{ride.status.replace("_", " ")}</span>
          <span className="text-[var(--text-muted)]">·</span>
          <span className="font-mono font-extrabold">
            {formatInr(ride.costPerSeatInr)}
          </span>
        </div>

        {/* Bottom-Left Pickup Tap Hint or Distance Pill */}
        <div className="pointer-events-none absolute bottom-8 left-3 z-20 inline-flex items-center gap-2 rounded-full border border-[var(--border-subtle)] bg-[var(--bg-surface)]/92 backdrop-blur-md px-3 py-1.5 text-[11px] font-mono font-bold text-[var(--text-ink)] shadow-md">
          {canPickOnMap ? (
            <span className="font-sans text-[var(--verified-green)]">
              Tap map to pin pickup · {ride.distanceKm} km
            </span>
          ) : (
            <span>
              {ride.distanceKm} km · {ride.estimatedDurationMin} min
            </span>
          )}
        </div>

        {/* Bottom-Right Map Size Toggle */}
        <button
          type="button"
          onClick={() => setMapExpanded((v) => !v)}
          aria-label={mapExpanded ? "Compact map" : "Expand map"}
          className="btn-press absolute bottom-8 right-3 z-20 flex h-9 w-9 items-center justify-center rounded-full border border-[var(--border-subtle)] bg-[var(--bg-surface)]/94 backdrop-blur-md text-[var(--text-ink)] shadow-md"
        >
          {mapExpanded ? (
            <Minimize2 className="h-4 w-4" />
          ) : (
            <Maximize2 className="h-4 w-4" />
          )}
        </button>

        <RideMap
          origin={{
            lat: ride.originLat,
            lng: ride.originLng,
            label: ride.originLabel,
          }}
          dest={{
            lat: ride.destLat,
            lng: ride.destLng,
            label: ride.destLabel,
          }}
          pickup={
            canPickOnMap && pickup
              ? { lat: pickup.lat, lng: pickup.lng, label: pickup.label }
              : myRequest
              ? {
                  lat: myRequest.pickupLat,
                  lng: myRequest.pickupLng,
                  label: myRequest.pickupLabel,
                }
              : null
          }
          livePosition={
            liveCoords
              ? {
                  lat: liveCoords.lat,
                  lng: liveCoords.lng,
                  label: `ETA ${etaRemainingMin} min`,
                }
              : null
          }
          polyline={polyline}
          onMapClick={
            canPickOnMap
              ? (coords) => {
                  void handlePickupMapClick(coords);
                }
              : undefined
          }
          frameClassName="border-b border-[var(--border-subtle)]"
          heightClassName={
            mapExpanded
              ? "h-[48dvh] min-h-[290px] transition-[height] duration-200"
              : "h-[31dvh] min-h-[215px] transition-[height] duration-200"
          }
        />
      </div>

      {/* Overlapping Mobile Boarding-Pass Sheet */}
      <div className="relative z-20 -mx-4 -mt-5 rounded-t-[24px] border-t border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-4 pt-2.5 pb-4 space-y-4 shadow-[0_-10px_28px_-16px_rgba(20,21,23,0.18)]">
        <button
          type="button"
          onClick={() => setMapExpanded((v) => !v)}
          aria-label="Toggle map size"
          className="flex w-full justify-center py-1"
        >
          <span className="h-1 w-10 rounded-full bg-[var(--border-subtle)]" />
        </button>

        {actionNotice && (
          <div className="flex items-center justify-between gap-2 rounded-2xl border border-[var(--verified-green)]/30 bg-[var(--verified-green)]/10 px-3.5 py-2.5 text-xs font-semibold text-[var(--verified-green)]">
            <span>{actionNotice}</span>
            <button
              type="button"
              onClick={() => setActionNotice(null)}
              aria-label="Dismiss notice"
              className="p-1"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        )}

        {/* Live GPS Simulation Strip */}
        {ride.status === "IN_PROGRESS" && (
          <div className="rounded-2xl border border-[var(--accent-signal)]/35 bg-[var(--bg-surface)] p-3.5 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 text-xs font-bold text-[var(--accent-signal)]">
                <Navigation className="h-3.5 w-3.5 animate-pulse" />
                Live Tracking
                <span className="rounded-full bg-amber-500/20 px-2 py-0.5 text-[10px] font-bold uppercase text-amber-800 dark:text-amber-300">
                  Demo Simulation
                </span>
              </div>
              <div className="flex items-center gap-2 font-mono text-xs font-bold">
                <span>ETA {etaRemainingMin}m</span>
                <span className="text-[var(--text-muted)]">24 km/h</span>
                <button
                  type="button"
                  onClick={() => setSimRunning((r) => !r)}
                  className="btn-press font-sans rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-subtle)] px-2.5 py-1 text-[11px]"
                >
                  {simRunning ? "Pause" : "Resume"}
                </button>
              </div>
            </div>
            <div className="relative h-2.5 w-full rounded-full bg-[var(--bg-subtle)] overflow-visible">
              <div
                className="h-full rounded-full bg-[var(--accent-signal)] transition-all duration-700"
                style={{ width: `${Math.round(simProgress * 100)}%` }}
              />
              <span
                aria-hidden="true"
                className="absolute top-1/2 -translate-y-1/2 -translate-x-1/2 h-4 w-4 rounded-full border-2 border-white bg-[var(--accent-signal)] shadow-sm transition-all duration-700"
                style={{ left: `${Math.round(simProgress * 100)}%` }}
              />
            </div>
            <div className="flex items-center justify-between font-mono text-[10px] text-[var(--text-muted)]">
              <span>{Math.round(simProgress * 100)}% along direct route</span>
              {liveCoords && (
                <span>
                  {liveCoords.lat.toFixed(4)}, {liveCoords.lng.toFixed(4)}
                </span>
              )}
            </div>
          </div>
        )}

        {/* Boarding-Pass Header Card */}
        <section className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 space-y-3 shadow-xs">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0 space-y-1.5">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="rounded-full bg-[var(--text-ink)] px-2.5 py-0.5 text-[10px] font-bold uppercase text-[var(--bg-surface)]">
                  {ride.status.replace("_", " ")}
                </span>
                {myRequest?.status === "ACCEPTED" && (
                  <span className="rounded-full bg-[var(--accent-signal)] px-2.5 py-0.5 font-mono text-[10px] font-extrabold text-white">
                    PIN · {deriveBoardingPin(myRequest.id)}
                  </span>
                )}
                {ride.womenOnly && (
                  <span className="inline-flex items-center gap-1 rounded-full bg-rose-500/12 px-2.5 py-0.5 text-[10px] font-bold text-rose-600 dark:text-rose-300">
                    <Shield className="h-3 w-3" />
                    Women-Only
                  </span>
                )}
              </div>

              <h1 className="text-lg font-extrabold tracking-[-0.025em] leading-snug">
                {shortPlace(ride.originLabel)} → {shortPlace(ride.destLabel)}
              </h1>

              <p className="font-mono text-[11px] text-[var(--text-muted)] flex items-center gap-1">
                <Clock className="h-3 w-3 shrink-0" />
                {new Date(ride.departureTime).toLocaleString("en-IN", {
                  weekday: "short",
                  day: "numeric",
                  month: "short",
                  hour: "2-digit",
                  minute: "2-digit",
                })}
              </p>
            </div>

            <div className="shrink-0 text-right">
              <p className="font-mono text-2xl font-extrabold text-[var(--text-ink)]">
                {formatInr(ride.costPerSeatInr)}
              </p>
              <p className="text-[10px] text-[var(--text-muted)]">per seat</p>
            </div>
          </div>

          <div className="flex flex-wrap gap-x-4 gap-y-1.5 text-xs text-[var(--text-muted)] pt-0.5">
            <span className="inline-flex items-center gap-1 font-mono">
              <Route className="h-3.5 w-3.5 text-[var(--accent-signal)]" />
              {ride.distanceKm} km · {ride.estimatedDurationMin}m
            </span>
            <span className="inline-flex items-center gap-1 font-mono">
              <Users className="h-3.5 w-3.5 text-[var(--accent-signal)]" />
              {ride.seatsAvailable}/{ride.seatsTotal} seats
            </span>
            <span className="inline-flex items-center gap-1">
              <Car className="h-3.5 w-3.5 text-[var(--accent-signal)]" />
              {ride.driver.vehicleModel ?? ride.driver.vehicleType}
              {ride.driver.vehiclePlate ? (
                <span className="font-mono">({ride.driver.vehiclePlate})</span>
              ) : (
                ""
              )}
            </span>
          </div>

          {ride.status !== "CANCELLED" && (
            <div className="grid grid-cols-4 gap-1.5 pt-1">
              {STAGE_STEPS.map((stage, stageIdx) => {
                const reached = stageIdx <= getStageIndex(ride.status);
                return (
                  <div key={stage.key} className="space-y-1">
                    <div
                      className={`h-1 rounded-full transition-colors ${
                        reached
                          ? "bg-[var(--accent-signal)]"
                          : "bg-[var(--bg-subtle)]"
                      }`}
                    />
                    <p
                      className={`text-[10px] font-bold text-center ${
                        reached
                          ? "text-[var(--text-ink)]"
                          : "text-[var(--text-muted)]"
                      }`}
                    >
                      {stage.label}
                    </p>
                  </div>
                );
              })}
            </div>
          )}

          {ride.notes && (
            <p className="rounded-xl bg-[var(--bg-subtle)]/75 px-3 py-2 text-xs text-[var(--text-ink)] border border-[var(--border-subtle)]">
              <strong className="text-[var(--text-muted)]">Note:</strong>{" "}
              {ride.notes}
            </p>
          )}

          {/* Driver Trip Lifecycle Buttons */}
          {isDriver &&
            ride.status !== "COMPLETED" &&
            ride.status !== "CANCELLED" && (
              <div className="grid grid-cols-2 gap-2 border-t border-dashed border-[var(--border-subtle)] pt-3">
                {ride.status === "OPEN" && (
                  <button
                    type="button"
                    onClick={() => void handleStatusTransition("CONFIRMED")}
                    className="btn-press min-h-[42px] rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-subtle)] px-3 text-xs font-bold"
                  >
                    Confirm Ride
                  </button>
                )}
                {(ride.status === "OPEN" || ride.status === "CONFIRMED") && (
                  <button
                    type="button"
                    onClick={() => void handleStatusTransition("IN_PROGRESS")}
                    className="btn-press min-h-[42px] inline-flex items-center justify-center gap-1.5 rounded-xl bg-[var(--accent-signal)] px-3 text-xs font-bold text-white"
                  >
                    <Play className="h-3.5 w-3.5" />
                    Start Ride
                  </button>
                )}
                {ride.status === "IN_PROGRESS" && (
                  <button
                    type="button"
                    onClick={() => void handleStatusTransition("COMPLETED")}
                    className="btn-press min-h-[42px] inline-flex items-center justify-center gap-1.5 rounded-xl bg-[var(--verified-green)] px-3 text-xs font-bold text-white"
                  >
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    Complete Ride
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => void handleStatusTransition("CANCELLED")}
                  className="btn-press min-h-[42px] rounded-xl border border-rose-500/30 bg-rose-500/10 px-3 text-xs font-bold text-rose-600 dark:text-rose-300"
                >
                  Cancel Ride
                </button>
              </div>
            )}
        </section>

        {/* Inline 2-Second Hold-to-SOS Trigger */}
        {isSosParticipant && ride.status !== "CANCELLED" && (
          <HoldSosButton
            compact
            rideId={ride.id}
            fallbackLat={liveCoords?.lat ?? ride.originLat}
            fallbackLng={liveCoords?.lng ?? ride.originLng}
            initialSos={latestActiveSos}
            onTriggered={() => {
              setActionNotice(
                "SOS alert sent! Ringing your @username trusted contacts and co-riders."
              );
              void reloadRide();
            }}
          />
        )}

        {/* Mobile Segmented Sub-Navigation */}
        <div className="grid grid-cols-3 gap-1 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-1">
          <button
            type="button"
            onClick={() => setActiveTab("PASS")}
            className={`btn-press min-h-[40px] rounded-xl text-xs font-bold ${
              activeTab === "PASS"
                ? "pop-spring bg-[var(--text-ink)] text-[var(--bg-surface)]"
                : "text-[var(--text-muted)]"
            }`}
          >
            Pass &amp; Seats
          </button>
          <button
            type="button"
            onClick={() => setActiveTab("CHAT")}
            className={`btn-press min-h-[40px] inline-flex items-center justify-center gap-1 rounded-xl text-xs font-bold ${
              activeTab === "CHAT"
                ? "pop-spring bg-[var(--text-ink)] text-[var(--bg-surface)]"
                : "text-[var(--text-muted)]"
            }`}
          >
            <MessageSquare className="h-3.5 w-3.5" />
            Chat
            {messages.length > 0 && (
              <span className="rounded-full bg-[var(--accent-signal)] px-1.5 py-0.2 font-mono text-[10px] text-white">
                {messages.length}
              </span>
            )}
          </button>
          <button
            type="button"
            onClick={() => setActiveTab("SAFETY")}
            className={`btn-press min-h-[40px] rounded-xl text-xs font-bold ${
              activeTab === "SAFETY"
                ? "pop-spring bg-[var(--text-ink)] text-[var(--bg-surface)]"
                : "text-[var(--text-muted)]"
            }`}
          >
            Safety &amp; Rate
          </button>
        </div>

        {/* TAB 1: PASS & SEATS */}
        {activeTab === "PASS" && (
          <div className="space-y-4">
            {/* Driver Profile Card */}
            <section className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 space-y-2.5">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <p className="text-[10px] font-bold uppercase tracking-wider text-[var(--text-muted)]">
                    Driver
                  </p>
                  <p className="font-extrabold text-sm flex items-center gap-1.5">
                    {ride.driver.fullName}
                    {ride.driver.idVerificationStatus === "APPROVED" && (
                      <BadgeCheck className="h-4 w-4 text-[var(--verified-green)]" />
                    )}
                  </p>
                  <p className="text-xs text-[var(--text-muted)] flex items-center gap-1 mt-0.5">
                    <Star className="h-3.5 w-3.5 fill-amber-400 text-amber-400" />
                    <span className="font-mono">
                      {ride.driver.totalRatings > 0
                        ? `${ride.driver.avgRating.toFixed(1)} (${ride.driver.totalRatings})`
                        : "New driver"}
                    </span>
                  </p>
                </div>

                {me && (
                  <div className="flex items-center gap-1.5 shrink-0">
                    {!isDriver && (
                      <button
                        type="button"
                        onClick={() => setActiveTab("SAFETY")}
                        aria-label="Report safety issue"
                        className="btn-press flex h-9 w-9 items-center justify-center rounded-full border border-[var(--border-subtle)] bg-[var(--bg-subtle)] text-[var(--text-muted)] active:text-rose-600"
                      >
                        <Flag className="h-3.5 w-3.5" />
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => setActiveTab("CHAT")}
                      className="btn-press inline-flex min-h-[36px] items-center gap-1 rounded-full border border-[var(--border-subtle)] bg-[var(--bg-subtle)] px-3 text-xs font-bold text-[var(--text-ink)]"
                    >
                      <MessageSquare className="h-3.5 w-3.5 text-[var(--accent-signal)]" />
                      Message
                    </button>
                  </div>
                )}
              </div>

              {ride.driver.phone ? (
                <p className="font-mono text-xs flex items-center gap-1.5 text-[var(--text-ink)]">
                  <Phone className="h-3.5 w-3.5 text-[var(--verified-green)]" />
                  {ride.driver.phone}
                </p>
              ) : (
                <p className="text-xs text-[var(--text-muted)]">
                  Phone private — coordinate via Ride Chat.
                </p>
              )}
            </section>

            {/* Book a Seat Card */}
            {!isDriver &&
              !myRequest &&
              (ride.status === "OPEN" || ride.status === "CONFIRMED") && (
                <section className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 space-y-3">
                  <h2 className="font-bold text-sm flex items-center gap-2">
                    <MapPin className="h-4 w-4 text-[var(--accent-signal)]" />
                    Book a Seat
                  </h2>
                  {!me ? (
                    <p className="text-xs text-[var(--text-muted)]">
                      <Link
                        href={`/login?next=/rides/${ride.id}`}
                        className="font-bold text-[var(--accent-signal)] underline"
                      >
                        Sign in with your college email
                      </Link>{" "}
                      to request a seat on this ride.
                    </p>
                  ) : ride.seatsAvailable < 1 ? (
                    <p className="text-xs text-amber-600 font-semibold">
                      All seats on this ride are filled.
                    </p>
                  ) : (
                    <form onSubmit={handleRequestSeat} className="space-y-3">
                      <LocationAutocomplete
                        label="Your Pickup Point (or tap map above)"
                        value={pickup}
                        onChange={setPickup}
                        compact
                        dotColor="green"
                      />
                      <button
                        type="submit"
                        disabled={requesting || !pickup}
                        className="btn-press w-full min-h-[48px] rounded-xl bg-[var(--accent-signal)] text-sm font-bold text-white active:bg-[var(--accent-signal-hover)] disabled:opacity-50"
                      >
                        {requesting
                          ? "Sending Request…"
                          : `Request Seat · ${formatInr(ride.costPerSeatInr)}`}
                      </button>
                    </form>
                  )}
                </section>
              )}

            {/* Seats & Fair Fuel Split */}
            <section className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 space-y-3.5">
              <div className="flex items-center justify-between gap-2">
                <h2 className="font-bold text-sm flex items-center gap-1.5">
                  <Fuel className="h-4 w-4 text-[var(--accent-signal)]" />
                  Seats &amp; Fuel Split
                </h2>
                <span className="rounded-full bg-amber-500/15 px-2 py-0.5 text-[10px] font-bold uppercase text-amber-700 dark:text-amber-300">
                  Payment: Demo Simulation
                </span>
              </div>

              <div className="grid grid-cols-2 gap-2 rounded-xl bg-[var(--bg-subtle)]/70 p-3 text-xs border border-[var(--border-subtle)]">
                <div>
                  <p className="text-[11px] text-[var(--text-muted)]">Trip Fuel Est.</p>
                  <p className="font-mono font-bold text-sm">
                    {formatInr(fuelEstimate.totalFuelCostInr)}
                  </p>
                </div>
                <div>
                  <p className="text-[11px] text-[var(--text-muted)]">Per-Seat Share</p>
                  <p className="font-mono font-bold text-sm text-[var(--accent-signal)]">
                    {formatInr(ride.costPerSeatInr)}
                  </p>
                </div>
              </div>

              {ride.requests.length === 0 ? (
                <p className="text-xs text-[var(--text-muted)]">
                  No seat requests yet.
                </p>
              ) : (
                <div className="space-y-2.5">
                  {ride.requests.map((req) => (
                    <div
                      key={req.id}
                      className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-subtle)]/40 p-3.5 space-y-2.5"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <p className="text-xs font-bold flex items-center gap-1">
                            {req.passenger.fullName}
                            {req.passenger.idVerificationStatus === "APPROVED" && (
                              <BadgeCheck className="h-3.5 w-3.5 text-[var(--verified-green)]" />
                            )}
                          </p>
                          <p className="text-[11px] text-[var(--text-muted)] truncate">
                            Pickup: {shortPlace(req.pickupLabel)}
                          </p>
                        </div>
                        <span className="flex items-center gap-1.5 shrink-0">
                          {isDriver && req.status === "ACCEPTED" && (
                            <span className="rounded-full bg-[var(--text-ink)] px-2 py-0.5 font-mono text-[10px] font-bold text-[var(--bg-surface)]">
                              PIN {deriveBoardingPin(req.id)}
                            </span>
                          )}
                          <span className="rounded-full bg-[var(--bg-surface)] border border-[var(--border-subtle)] px-2 py-0.5 text-[10px] font-bold uppercase">
                            {req.status}
                          </span>
                        </span>
                      </div>

                      <div className="flex flex-wrap gap-2">
                        {isDriver && req.status === "PENDING" && (
                          <>
                            <button
                              type="button"
                              onClick={() =>
                                void handleRequestAction(req.id, "ACCEPT")
                              }
                              className="btn-press flex-1 min-h-[40px] inline-flex items-center justify-center gap-1 rounded-xl bg-[var(--verified-green)] px-3 text-xs font-bold text-white"
                            >
                              <Check className="h-3.5 w-3.5" />
                              Accept
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                void handleRequestAction(req.id, "REJECT")
                              }
                              className="btn-press flex-1 min-h-[40px] inline-flex items-center justify-center gap-1 rounded-xl border border-rose-500/35 px-3 text-xs font-bold text-rose-600 dark:text-rose-300"
                            >
                              <X className="h-3.5 w-3.5" />
                              Reject
                            </button>
                          </>
                        )}

                        {me?.id === req.passengerId &&
                          (req.status === "PENDING" ||
                            req.status === "ACCEPTED") &&
                          ride.status !== "COMPLETED" && (
                            <button
                              type="button"
                              onClick={() =>
                                void handleRequestAction(req.id, "CANCEL")
                              }
                              className="btn-press min-h-[40px] rounded-xl border border-rose-500/35 px-3 text-xs font-bold text-rose-600 dark:text-rose-300"
                            >
                              Cancel Seat
                            </button>
                          )}

                        {req.status === "ACCEPTED" &&
                          (isDriver || me?.id === req.passengerId) && (
                            <button
                              type="button"
                              onClick={() =>
                                void handleRequestAction(req.id, "TOGGLE_PAYMENT")
                              }
                              className={`btn-press min-h-[40px] rounded-xl px-3 text-xs font-bold ${
                                req.paymentStatus === "SIMULATED_PAID"
                                  ? "bg-[var(--verified-green)]/12 text-[var(--verified-green)]"
                                  : "border border-[var(--border-subtle)] bg-[var(--bg-surface)]"
                              }`}
                            >
                              {req.paymentStatus === "SIMULATED_PAID"
                                ? "✓ Paid (Demo)"
                                : "Mark Paid (Demo)"}
                            </button>
                          )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>
          </div>
        )}

        {/* TAB 2: LIVE RIDE CHAT */}
        {activeTab === "CHAT" && (
          <section className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <MessageSquare className="h-4 w-4 text-[var(--accent-signal)]" />
                <h2 className="font-bold text-sm">Ride Chat</h2>
                {me && (
                  <span className="rounded-full bg-[var(--verified-green)]/12 px-2 py-0.5 text-[10px] font-bold text-[var(--verified-green)]">
                    Live
                  </span>
                )}
              </div>

              {isDriver && driverThreads.length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  {driverThreads.map((thread) => {
                    const active = effectiveChatTargetId === thread.id;
                    return (
                      <button
                        key={thread.id}
                        type="button"
                        onClick={() => setChatTargetId(thread.id)}
                        className={`btn-press min-h-[34px] rounded-full px-3 text-[11px] font-bold border ${
                          active
                            ? "border-[var(--accent-signal)] bg-[var(--accent-signal)] text-white"
                            : "border-[var(--border-subtle)] bg-[var(--bg-subtle)] text-[var(--text-ink)]"
                        }`}
                      >
                        {thread.fullName.split(" ")[0]}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            {!me ? (
              <div className="rounded-xl border border-dashed border-[var(--border-subtle)] bg-[var(--bg-subtle)]/50 p-6 text-center space-y-3">
                <p className="text-xs text-[var(--text-muted)]">
                  Want to ask {ride.driver.fullName.split(" ")[0]} about pickup
                  timing or helmet/luggage space?
                </p>
                <Link
                  href={`/login?next=/rides/${ride.id}`}
                  className="btn-press inline-flex min-h-[44px] items-center justify-center rounded-full bg-[var(--accent-signal)] px-5 text-xs font-bold text-white"
                >
                  Sign in to message driver
                </Link>
              </div>
            ) : (
              <>
                <div
                  ref={chatScrollRef}
                  className="sheet-scroll h-[38dvh] min-h-[220px] space-y-2.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-subtle)]/45 p-3"
                >
                  {visibleMessages.length === 0 ? (
                    <div className="flex h-full items-center justify-center text-center px-4">
                      <p className="text-xs text-[var(--text-muted)]">
                        {isDriver
                          ? "No messages yet. Students can message you here before or after booking."
                          : `Ask ${ride.driver.fullName.split(" ")[0]} a quick question before or after booking.`}
                      </p>
                    </div>
                  ) : (
                    visibleMessages.map((msg) => {
                      const isMine = msg.senderId === me.id;
                      return (
                        <div
                          key={msg.id}
                          className={`flex flex-col ${
                            isMine ? "items-end" : "items-start"
                          }`}
                        >
                          <div
                            className={`max-w-[85%] rounded-2xl px-3.5 py-2 text-xs shadow-2xs ${
                              isMine
                                ? "rounded-br-sm bg-[var(--accent-signal)] text-white"
                                : "rounded-bl-sm bg-[var(--bg-surface)] border border-[var(--border-subtle)] text-[var(--text-ink)]"
                            } ${msg.optimistic ? "opacity-75" : ""}`}
                          >
                            <div className="flex items-center justify-between gap-3 mb-0.5">
                              <span className="text-[10px] font-bold opacity-80">
                                {isMine ? "You" : msg.sender.fullName}
                              </span>
                              <span className="font-mono text-[10px] opacity-70">
                                {formatRelativeTime(msg.createdAt)}
                              </span>
                            </div>
                            <p className="leading-relaxed break-words">
                              {msg.body}
                            </p>
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>

                {chatError && (
                  <p className="text-xs text-rose-600 dark:text-rose-400">
                    {chatError}
                  </p>
                )}

                <form onSubmit={handleSendChat} className="flex gap-2">
                  <input
                    type="text"
                    enterKeyHint="send"
                    value={chatInput}
                    onChange={(e) => setChatInput(e.target.value)}
                    placeholder={
                      effectiveChatTargetId
                        ? isDriver
                          ? "Reply to student…"
                          : `Message ${ride.driver.fullName.split(" ")[0]}…`
                        : "Waiting for student message…"
                    }
                    disabled={!effectiveChatTargetId}
                    className="min-w-0 flex-1 min-h-[44px] rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-subtle)]/60 px-3.5 py-2 text-base outline-none focus:border-[var(--accent-signal)] focus:bg-[var(--bg-surface)] disabled:opacity-50"
                  />
                  <button
                    type="submit"
                    disabled={
                      sendingChat || !effectiveChatTargetId || !chatInput.trim()
                    }
                    className="btn-press min-h-[44px] shrink-0 inline-flex items-center gap-1.5 rounded-xl bg-[var(--accent-signal)] px-4 text-xs font-bold text-white active:bg-[var(--accent-signal-hover)] disabled:opacity-50"
                  >
                    <Send className="h-3.5 w-3.5" />
                    Send
                  </button>
                </form>
              </>
            )}
          </section>
        )}

        {/* TAB 3: SAFETY & RATINGS */}
        {activeTab === "SAFETY" && (
          <div className="space-y-4">
            {ride.status === "COMPLETED" && acceptedCoRiders.length > 0 && (
              <section className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 space-y-3">
                <h2 className="font-bold text-sm flex items-center gap-2">
                  <Star className="h-4 w-4 text-amber-400 fill-amber-400" />
                  Rate Your Co-Riders
                </h2>
                <form onSubmit={handleSubmitReview} className="space-y-3">
                  <select
                    value={effectiveReviewTargetId}
                    onChange={(e) => setReviewTargetId(e.target.value)}
                    className="w-full min-h-[44px] rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-subtle)] px-3 py-2 text-base font-medium"
                  >
                    {acceptedCoRiders.map((person) => (
                      <option key={person.id} value={person.id}>
                        {person.fullName}
                      </option>
                    ))}
                  </select>

                  <div className="flex items-center gap-2">
                    {[1, 2, 3, 4, 5].map((star) => (
                      <button
                        key={star}
                        type="button"
                        onClick={() => setReviewRating(star)}
                        className="btn-press flex h-11 w-11 items-center justify-center rounded-xl bg-[var(--bg-subtle)]/60"
                        aria-label={`Rate ${star} stars`}
                      >
                        <Star
                          className={`h-6 w-6 ${
                            star <= reviewRating
                              ? "fill-amber-400 text-amber-400"
                              : "text-[var(--border-subtle)]"
                          }`}
                        />
                      </button>
                    ))}
                  </div>

                  <textarea
                    rows={2}
                    value={reviewComment}
                    onChange={(e) => setReviewComment(e.target.value)}
                    placeholder="Punctual, smooth ride, great co-commuter!"
                    className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-subtle)]/60 px-3 py-2 text-base outline-none focus:border-[var(--accent-signal)]"
                  />

                  <button
                    type="submit"
                    disabled={submittingReview}
                    className="btn-press w-full min-h-[46px] rounded-xl bg-[var(--accent-signal)] text-xs font-bold text-white"
                  >
                    {submittingReview ? "Saving…" : "Submit Rating"}
                  </button>
                </form>

                {ride.reviews.length > 0 && (
                  <div className="space-y-2 border-t border-dashed border-[var(--border-subtle)] pt-3">
                    {ride.reviews.map((rev) => (
                      <div key={rev.id} className="text-xs space-y-0.5">
                        <p className="font-bold">
                          {rev.author.fullName} → {rev.target.fullName} ·{" "}
                          <span className="text-amber-500">
                            {"★".repeat(rev.rating)}
                          </span>
                        </p>
                        {rev.comment && (
                          <p className="text-[var(--text-muted)]">
                            {rev.comment}
                          </p>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </section>
            )}

            {me && !isDriver ? (
              <form
                onSubmit={handleSubmitReport}
                className="rounded-2xl border border-rose-500/35 bg-[var(--bg-surface)] p-4 space-y-3"
              >
                <div className="flex items-center gap-2 text-xs font-extrabold uppercase tracking-wider text-rose-600 dark:text-rose-400">
                  <Flag className="h-4 w-4" />
                  Report Safety Issue
                </div>
                <select
                  value={reportReason}
                  onChange={(e) => {
                    setReportReason(e.target.value);
                    if (!reportTargetId) setReportTargetId(ride.driverId);
                  }}
                  className="w-full min-h-[44px] rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-subtle)]/60 px-3 py-2 text-base"
                >
                  <option value="Unsafe driving or behavior">
                    Unsafe driving or behavior
                  </option>
                  <option value="No-show or late cancellation">
                    No-show or late cancellation
                  </option>
                  <option value="Fare overcharging / off-app demand">
                    Fare overcharging / off-app demand
                  </option>
                  <option value="Suspicious identity or profile">
                    Suspicious identity or profile
                  </option>
                </select>
                <textarea
                  rows={2}
                  value={reportDetails}
                  onChange={(e) => setReportDetails(e.target.value)}
                  placeholder="Share brief details for Campus Admin…"
                  className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-subtle)]/60 px-3 py-2 text-base"
                />
                <button
                  type="submit"
                  disabled={submittingReport}
                  className="btn-press w-full min-h-[44px] rounded-xl bg-rose-600 text-xs font-bold text-white"
                >
                  {submittingReport ? "Submitting…" : "Submit Safety Report"}
                </button>
              </form>
            ) : (
              <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 text-xs text-[var(--text-muted)] space-y-1">
                <p className="font-bold text-[var(--text-ink)]">
                  Campus Safety Controls
                </p>
                <p>
                  Hold the SOS button above for 2 seconds anytime during a ride
                  to alert your @username trusted contacts and co-riders.
                </p>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
