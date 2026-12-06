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

export async function getLocationPermissionState(): Promise<LocationPermissionState> {
  if (typeof window === "undefined") return "unsupported";

  if (Capacitor.isNativePlatform()) {
    try {
      const perms = await Geolocation.checkPermissions();
      return mapCapacitorPermission(perms.location ?? perms.coarseLocation);
    } catch {
      return "prompt";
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

  if (Capacitor.isNativePlatform()) {
    try {
      const perms = await Geolocation.requestPermissions({
        permissions: ["location", "coarseLocation"],
      });
      return mapCapacitorPermission(perms.location ?? perms.coarseLocation);
    } catch {
      return "prompt";
    }
  }

  if (typeof navigator === "undefined" || !("geolocation" in navigator)) {
    return "unsupported";
  }

  return new Promise((resolve) => {
    let done = false;
    const timer = setTimeout(() => {
      if (!done) {
        done = true;
        resolve("prompt");
      }
    }, 6500);

    navigator.geolocation.getCurrentPosition(
      () => {
        if (done) return;
        done = true;
        clearTimeout(timer);
        resolve("granted");
      },
      (err) => {
        if (done) return;
        done = true;
        clearTimeout(timer);
        resolve(err.code === err.PERMISSION_DENIED ? "denied" : "prompt");
      },
      { enableHighAccuracy: true, timeout: 6000, maximumAge: 60_000 }
    );
  });
}

export async function getCurrentCoordinates(options?: {
  timeoutMs?: number;
  highAccuracy?: boolean;
}): Promise<LiveCoordinates | null> {
  if (typeof window === "undefined") return null;
  const timeoutMs = options?.timeoutMs ?? 6500;
  const highAccuracy = options?.highAccuracy ?? true;

  if (Capacitor.isNativePlatform()) {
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

      const pos = await Geolocation.getCurrentPosition({
        enableHighAccuracy: highAccuracy,
        timeout: timeoutMs,
        maximumAge: 15_000,
      });
      return {
        lat: Number(pos.coords.latitude.toFixed(6)),
        lng: Number(pos.coords.longitude.toFixed(6)),
        accuracyMeters: pos.coords.accuracy,
      };
    } catch {
      return null;
    }
  }

  if (typeof navigator === "undefined" || !("geolocation" in navigator)) {
    return null;
  }

  return new Promise((resolve) => {
    let settled = false;
    const timer = setTimeout(() => {
      if (!settled) {
        settled = true;
        resolve(null);
      }
    }, timeoutMs + 300);

    navigator.geolocation.getCurrentPosition(
      (pos) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        resolve({
          lat: Number(pos.coords.latitude.toFixed(6)),
          lng: Number(pos.coords.longitude.toFixed(6)),
          accuracyMeters: pos.coords.accuracy,
        });
      },
      () => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        resolve(null);
      },
      {
        enableHighAccuracy: highAccuracy,
        timeout: timeoutMs,
        maximumAge: 15_000,
      }
    );
  });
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
