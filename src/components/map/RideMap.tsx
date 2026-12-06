"use client";

import dynamic from "next/dynamic";
import type { RideMapProps } from "./RideMapClient";

const DynamicRideMap = dynamic(() => import("./RideMapClient"), {
  ssr: false,
  loading: () => (
    <div className="flex h-full min-h-[260px] w-full items-center justify-center bg-[var(--bg-subtle)] text-xs font-medium text-[var(--text-muted)]">
      Loading Bengaluru map…
    </div>
  ),
});

export function RideMap(props: RideMapProps) {
  return <DynamicRideMap {...props} />;
}
