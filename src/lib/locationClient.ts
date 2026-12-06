"use client";

import { Capacitor } from "@capacitor/core";
import { Geolocation } from "@capacitor/geolocation";
import { formatFallbackPin } from "@/lib/format";

export type LocationPermissionState =
  | "granted"
  | "denied"
  | "prompt"
  | "unsupported";

export interface LiveCoordinates {
  lat: number;
  lng: number;
  accuracyMeters?: number;
}

export interface ResolvedLiveLocation extends LiveCoordinates {
  label: string;
  source: "nominatim" | "fallback";
}

function mapCapacitorPermission(
  state: string | undefined
): LocationPermissionState {
  if (state === "granted") return "granted";
  if (state === "denied") return "denied";
  return "prompt";
}

function hasNativeGeolocation(): boolean {
  return (
    Capacitor.isNativePlatform() && Capacitor.isPluginAvailable("Geolocation")
  );
}

function getBrowserPositionOnce(options: {
  enableHighAccuracy: boolean;
  timeout: number;
  maximumAge: number;
}): Promise<{ coords: LiveCoordinates | null; denied: boolean }> {
  if (typeof navigator === "undefined" || !("geolocation" in navigator)) {
    return Promise.resolve({ coords: null, denied: false });
  }

  return new Promise((resolve) => {
    let settled = false;
    const hardTimer = setTimeout(() => {
      if (!settled) {
        settled = true;
        resolve({ coords: null, denied: false });
      }
    }, options.timeout + 600);

    navigator.geolocation.getCurrentPosition(
      (pos) => {
        if (settled) return;
        settled = true;
        clearTimeout(hardTimer);
        resolve({
          coords: {
            lat: Number(pos.coords.latitude.toFixed(6)),
            lng: Number(pos.coords.longitude.toFixed(6)),
            accuracyMeters: pos.coords.accuracy,
          },
          denied: false,
        });
      },
      (err) => {
        if (settled) return;
        settled = true;
        clearTimeout(hardTimer);
        resolve({
          coords: null,
          denied: err.code === err.PERMISSION_DENIED,
        });
      },
      options
    );
  });
}

async function getNativePositionWithFallback(
  timeoutMs: number,
  highAccuracy: boolean
): Promise<LiveCoordinates | null> {
  if (!hasNativeGeolocation()) return null;

  try {
    const perms = await Geolocation.checkPermissions();
    if (perms.location !== "granted" && perms.coarseLocation !== "granted") {
      const req = await Geolocation.requestPermissions({
        permissions: ["location", "coarseLocation"],
      });
      if (req.location !== "granted" && req.coarseLocation !== "granted") {
        return null;
      }
    }

    // Stage 1: try requested accuracy (default high accuracy)
    try {
      const pos = await Geolocation.getCurrentPosition({
        enableHighAccuracy: highAccuracy,
        timeout: timeoutMs,
        maximumAge: 60_000,
      });
      return {
        lat: Number(pos.coords.latitude.toFixed(6)),
        lng: Number(pos.coords.longitude.toFixed(6)),
        accuracyMeters: pos.coords.accuracy,
      };
    } catch {
      // Stage 2: indoor Android GPS often times out on fine lock; retry with fast coarse/network fix
      if (highAccuracy) {
        const coarsePos = await Geolocation.getCurrentPosition({
          enableHighAccuracy: false,
          timeout: Math.max(8000, timeoutMs),
          maximumAge: 300_000,
        });
        return {
          lat: Number(coarsePos.coords.latitude.toFixed(6)),
          lng: Number(coarsePos.coords.longitude.toFixed(6)),
          accuracyMeters: coarsePos.coords.accuracy,
        };
      }
      return null;
    }
  } catch {
    // Native plugin unavailable (e.g. older APK without @capacitor/geolocation) -> fall through to Web Geolocation
    return null;
  }
}

export async function getLocationPermissionState(): Promise<LocationPermissionState> {
  if (typeof window === "undefined") return "unsupported";

  if (hasNativeGeolocation()) {
    try {
      const perms = await Geolocation.checkPermissions();
      return mapCapacitorPermission(perms.location ?? perms.coarseLocation);
    } catch {
      // Fall through to browser permissions API
    }
  }

  if (typeof navigator === "undefined" || !("geolocation" in navigator)) {
    return "unsupported";
  }
  if (!("permissions" in navigator)) {
    return "prompt";
  }
  try {
    const status = await navigator.permissions.query({
      name: "geolocation",
    });
    if (status.state === "granted") return "granted";
    if (status.state === "denied") return "denied";
    return "prompt";
  } catch {
    return "prompt";
  }
}

export async function requestLocationPermission(): Promise<LocationPermissionState> {
  if (typeof window === "undefined") return "unsupported";

  if (hasNativeGeolocation()) {
    try {
      const perms = await Geolocation.requestPermissions({
        permissions: ["location", "coarseLocation"],
      });
      const mapped = mapCapacitorPermission(
        perms.location ?? perms.coarseLocation
      );
      if (mapped !== "prompt") return mapped;
    } catch {
      // Fall through to browser geolocation prompt
    }
  }

  const attempt = await getBrowserPositionOnce({
    enableHighAccuracy: false,
    timeout: 8000,
    maximumAge: 120_000,
  });
  if (attempt.coords) return "granted";
  if (attempt.denied) return "denied";
  return "prompt";
}

export async function getCurrentCoordinates(options?: {
  timeoutMs?: number;
  highAccuracy?: boolean;
}): Promise<LiveCoordinates | null> {
  if (typeof window === "undefined") return null;
  const timeoutMs = options?.timeoutMs ?? 6000;
  const highAccuracy = options?.highAccuracy ?? true;

  // 1. Try native Capacitor Geolocation when plugin is compiled into the APK
  if (hasNativeGeolocation()) {
    const nativeCoords = await getNativePositionWithFallback(
      timeoutMs,
      highAccuracy
    );
    if (nativeCoords) return nativeCoords;
  }

  // 2. Always fall back to browser/WebView Geolocation with 2-stage indoor retry
  const first = await getBrowserPositionOnce({
    enableHighAccuracy: highAccuracy,
    timeout: timeoutMs,
    maximumAge: 60_000,
  });
  if (first.coords) return first.coords;
  if (first.denied) return null;

  if (highAccuracy) {
    const second = await getBrowserPositionOnce({
      enableHighAccuracy: false,
      timeout: Math.max(8500, timeoutMs),
      maximumAge: 300_000,
    });
    if (second.coords) return second.coords;
  }

  return null;
}

export async function reverseGeocodeClient(
  lat: number,
  lng: number
): Promise<{ label: string; source: "nominatim" | "fallback" }> {
  try {
    const res = await fetch(
      `/api/geocode/reverse?lat=${encodeURIComponent(
        String(lat)
      )}&lng=${encodeURIComponent(String(lng))}`,
      { headers: { Accept: "application/json" }, cache: "no-store" }
    );
    if (res.ok) {
      const data = (await res.json()) as {
        label?: string;
        source?: "nominatim" | "fallback";
      };
      if (typeof data.label === "string" && data.label.trim().length > 0) {
        return {
          label: data.label,
          source: data.source === "nominatim" ? "nominatim" : "fallback",
        };
      }
    }
  } catch {
    // Fallback below
  }

  return {
    label: formatFallbackPin({ lat, lng }),
    source: "fallback",
  };
}

export async function getCurrentLocationWithLabel(options?: {
  timeoutMs?: number;
}): Promise<ResolvedLiveLocation | null> {
  const coords = await getCurrentCoordinates(options);
  if (!coords) return null;

  const resolved = await reverseGeocodeClient(coords.lat, coords.lng);
  return {
    lat: coords.lat,
    lng: coords.lng,
    accuracyMeters: coords.accuracyMeters,
    label: resolved.label,
    source: resolved.source,
  };
}
