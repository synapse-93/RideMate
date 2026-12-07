"use client";

import { useEffect, useSyncExternalStore } from "react";
import { Capacitor } from "@capacitor/core";
import { Geolocation } from "@capacitor/geolocation";
import { haversineKm } from "@/lib/geo";
import {
  getCurrentCoordinates,
  reverseGeocodeClient,
} from "@/lib/locationClient";

export type LiveLocationStatus =
  | "idle"
  | "locating"
  | "ready"
  | "denied"
  | "unavailable";

export interface LiveLocationSnapshot {
  location: {
    lat: number;
    lng: number;
    label: string;
    accuracyMeters?: number;
    updatedAt: number;
  } | null;
  status: LiveLocationStatus;
}

const STORAGE_KEY = "ridemate_live_location_v1";
const SERVER_SNAPSHOT: LiveLocationSnapshot = {
  location: null,
  status: "idle",
};

let currentSnapshot: LiveLocationSnapshot = SERVER_SNAPSHOT;
let hydratedFromStorage = false;
let watcherStarted = false;
let nativeWatchId: string | null = null;
let webWatchId: number | null = null;
let lastGeocodedCoords: { lat: number; lng: number } | null = null;
let lastGeocodeAt = 0;
let geocodeInflight = false;

const subscribers = new Set<() => void>();

function emit(): void {
  subscribers.forEach((cb) => cb());
}

function hydrateOnce(): void {
  if (hydratedFromStorage || typeof window === "undefined") return;
  hydratedFromStorage = true;
  try {
    const raw = window.sessionStorage.getItem(STORAGE_KEY);
    if (!raw) return;
    const parsed = JSON.parse(raw) as LiveLocationSnapshot["location"];
    if (
      parsed &&
      typeof parsed.lat === "number" &&
      typeof parsed.lng === "number" &&
      typeof parsed.label === "string" &&
      Date.now() - (parsed.updatedAt ?? 0) < 30 * 60 * 1000
    ) {
      currentSnapshot = {
        location: parsed,
        status: "ready",
      };
      lastGeocodedCoords = { lat: parsed.lat, lng: parsed.lng };
      lastGeocodeAt = parsed.updatedAt;
    }
  } catch {
    // Ignore storage read errors
  }
}

function persist(loc: NonNullable<LiveLocationSnapshot["location"]>): void {
  if (typeof window === "undefined") return;
  try {
    window.sessionStorage.setItem(STORAGE_KEY, JSON.stringify(loc));
  } catch {
    // Ignore storage quota errors
  }
}

function applyCoordinates(
  lat: number,
  lng: number,
  accuracyMeters?: number
): void {
  const fixedLat = Number(lat.toFixed(6));
  const fixedLng = Number(lng.toFixed(6));
  const existingLabel = currentSnapshot.location?.label ?? "Current Location";

  const nextLoc = {
    lat: fixedLat,
    lng: fixedLng,
    label: existingLabel,
    accuracyMeters,
    updatedAt: Date.now(),
  };

  currentSnapshot = {
    location: nextLoc,
    status: "ready",
  };
  persist(nextLoc);
  emit();

  // Reverse-geocode on first lock or after moving > 80m (throttled to >= 12s)
  const now = Date.now();
  const movedKm = lastGeocodedCoords
    ? haversineKm(lastGeocodedCoords, { lat: fixedLat, lng: fixedLng })
    : Infinity;

  if (
    !geocodeInflight &&
    (movedKm > 0.08 || existingLabel === "Current Location") &&
    now - lastGeocodeAt > 12_000
  ) {
    geocodeInflight = true;
    lastGeocodedCoords = { lat: fixedLat, lng: fixedLng };
    lastGeocodeAt = now;

    void reverseGeocodeClient(fixedLat, fixedLng)
      .then((res) => {
        if (!currentSnapshot.location) return;
        const updated = {
          ...currentSnapshot.location,
          label: res.label,
        };
        currentSnapshot = {
          location: updated,
          status: "ready",
        };
        persist(updated);
        emit();
      })
      .finally(() => {
        geocodeInflight = false;
      });
  }
}

async function startContinuousWatch(): Promise<void> {
  if (typeof window === "undefined") return;

  // 1. Immediate fix so first screen locks fast
  const initial = await getCurrentCoordinates({
    timeoutMs: 6500,
    highAccuracy: true,
  });
  if (initial) {
    applyCoordinates(initial.lat, initial.lng, initial.accuracyMeters);
  } else if (!currentSnapshot.location) {
    currentSnapshot = {
      location: null,
      status: "unavailable",
    };
    emit();
  }

  // 2. Continuous background watch (Capacitor native first, else browser)
  const hasNative =
    Capacitor.isNativePlatform() && Capacitor.isPluginAvailable("Geolocation");

  if (hasNative && nativeWatchId === null) {
    try {
      nativeWatchId = await Geolocation.watchPosition(
        { enableHighAccuracy: true, timeout: 12_000, maximumAge: 10_000 },
        (pos, err) => {
          if (err || !pos) return;
          applyCoordinates(
            pos.coords.latitude,
            pos.coords.longitude,
            pos.coords.accuracy
          );
        }
      );
      return;
    } catch {
      // Fall through to web watchPosition
    }
  }

  if (
    webWatchId === null &&
    typeof navigator !== "undefined" &&
    "geolocation" in navigator
  ) {
    try {
      webWatchId = navigator.geolocation.watchPosition(
        (pos) => {
          applyCoordinates(
            pos.coords.latitude,
            pos.coords.longitude,
            pos.coords.accuracy
          );
        },
        (err) => {
          if (err.code === err.PERMISSION_DENIED && !currentSnapshot.location) {
            currentSnapshot = { location: null, status: "denied" };
            emit();
          }
        },
        { enableHighAccuracy: true, timeout: 15_000, maximumAge: 15_000 }
      );
    } catch {
      // Ignore unsupported watchPosition
    }
  }
}

export function ensureLiveLocationStarted(): void {
  if (typeof window === "undefined") return;
  hydrateOnce();
  if (watcherStarted) return;
  watcherStarted = true;

  if (!currentSnapshot.location) {
    currentSnapshot = { location: null, status: "locating" };
    emit();
  }

  void startContinuousWatch();
}

export async function refreshLiveLocationNow(): Promise<
  LiveLocationSnapshot["location"]
> {
  if (typeof window === "undefined") return null;
  hydrateOnce();
  if (!currentSnapshot.location) {
    currentSnapshot = { location: null, status: "locating" };
    emit();
  }

  const coords = await getCurrentCoordinates({
    timeoutMs: 7500,
    highAccuracy: true,
  });
  if (!coords) {
    if (!currentSnapshot.location) {
      currentSnapshot = { location: null, status: "unavailable" };
      emit();
    }
    return null;
  }

  lastGeocodeAt = 0; // force fresh label on explicit refresh
  applyCoordinates(coords.lat, coords.lng, coords.accuracyMeters);
  return currentSnapshot.location;
}

function subscribe(cb: () => void): () => void {
  subscribers.add(cb);
  return () => subscribers.delete(cb);
}

function getSnapshot(): LiveLocationSnapshot {
  hydrateOnce();
  return currentSnapshot;
}

export function useLiveLocation(): LiveLocationSnapshot & {
  refresh: () => Promise<LiveLocationSnapshot["location"]>;
} {
  const snap = useSyncExternalStore(
    subscribe,
    getSnapshot,
    () => SERVER_SNAPSHOT
  );

  useEffect(() => {
    ensureLiveLocationStarted();
  }, []);

  return {
    ...snap,
    refresh: refreshLiveLocationNow,
  };
}
