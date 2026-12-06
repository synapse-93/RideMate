"use client";

import { useParams } from "next/navigation";
import { RideDetailWorkspace } from "@/components/ride/RideDetailWorkspace";

export default function RideDetailPage() {
  const params = useParams<{ id: string }>();
  const rideId = typeof params.id === "string" ? params.id : "";
  if (!rideId) return null;
  return <RideDetailWorkspace rideId={rideId} />;
}
