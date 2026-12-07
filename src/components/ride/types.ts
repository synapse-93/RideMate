import type { LiveSosState } from "@/components/sos/HoldSosButton";
import type { CostVehicleType } from "@/lib/cost";

export interface RideUser {
  id: string;
  fullName: string;
  gender: "MALE" | "FEMALE" | "OTHER";
  rvceVerified?: boolean;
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

export interface RideRequestItem {
  id: string;
  passengerId: string;
  pickupLabel: string;
  pickupLat: number;
  pickupLng: number;
  status: "PENDING" | "ACCEPTED" | "REJECTED" | "CANCELLED";
  paymentStatus: "UNPAID" | "SIMULATED_PAID";
  passenger: RideUser;
}

export interface ReviewItem {
  id: string;
  rating: number;
  comment: string | null;
  author: { id: string; fullName: string };
  target: { id: string; fullName: string };
  createdAt: string;
}

export interface SosItem {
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

export interface RideDetail {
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
  liveLat?: number | null;
  liveLng?: number | null;
  liveUpdatedAt?: string | null;
  liveUpdatedByName?: string | null;
  driver: RideUser;
  requests: RideRequestItem[];
  reviews: ReviewItem[];
  sosEvents: SosItem[];
}

export interface ChatMessage {
  id: string;
  body: string;
  createdAt: string;
  senderId: string;
  receiverId: string;
  sender: { id: string; fullName: string };
  receiver: { id: string; fullName: string };
  optimistic?: boolean;
}
