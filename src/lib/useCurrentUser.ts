"use client";

import { useCallback, useEffect, useState } from "react";
import type { CostVehicleType } from "@/lib/cost";

export interface CurrentUser {
  id: string;
  username?: string | null;
  fullName: string;
  email: string;
  role: "STUDENT" | "ADMIN";
  gender: "MALE" | "FEMALE" | "OTHER";
  idVerificationStatus: "NONE" | "PENDING" | "APPROVED" | "REJECTED";
  emailVerified: boolean;
  rvceVerified: boolean;
  vehicleType?: CostVehicleType;
  vehicleModel?: string | null;
  vehiclePlate?: string | null;
}

const CACHE_TTL_MS = 15_000;
const UI_SNAPSHOT_KEY = "ridemate_ui_user_v1";

let cachedUser: CurrentUser | null | undefined = undefined;
let cachedAt = 0;
let inflight: Promise<CurrentUser | null> | null = null;
const listeners = new Set<() => void>();

interface NativeCookieBridgeWindow {
  RideMateNative?: {
    flushCookies?: () => void;
  };
}

/**
 * Triggers Android WebView's CookieManager.flush() when running inside the
 * RideMate Capacitor APK so HttpOnly session cookies are written to disk immediately.
 */
export function flushNativeCookies(): void {
  if (typeof window === "undefined") return;
  try {
    (window as unknown as NativeCookieBridgeWindow).RideMateNative?.flushCookies?.();
  } catch {
    // Ignore when running outside native Android bridge
  }
}

function readUiSnapshot(): CurrentUser | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(UI_SNAPSHOT_KEY);
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    if (
      typeof parsed === "object" &&
      parsed !== null &&
      typeof (parsed as { id?: unknown }).id === "string" &&
      typeof (parsed as { email?: unknown }).email === "string"
    ) {
      return parsed as CurrentUser;
    }
    return null;
  } catch {
    return null;
  }
}

function writeUiSnapshot(user: CurrentUser | null): void {
  if (typeof window === "undefined") return;
  try {
    if (user) {
      window.localStorage.setItem(UI_SNAPSHOT_KEY, JSON.stringify(user));
    } else {
      window.localStorage.removeItem(UI_SNAPSHOT_KEY);
    }
  } catch {
    // Ignore storage quota or private mode errors
  }
}

function notifyListeners(): void {
  listeners.forEach((cb) => cb());
}

export function setCurrentUserCache(user: CurrentUser | null): void {
  cachedUser = user;
  cachedAt = Date.now();
  inflight = null;
  writeUiSnapshot(user);
  flushNativeCookies();
  notifyListeners();
}

export function invalidateCurrentUserCache(): void {
  cachedUser = undefined;
  cachedAt = 0;
  inflight = null;
  writeUiSnapshot(null);
  flushNativeCookies();
  notifyListeners();
}

export async function fetchCurrentUser(
  force = false
): Promise<CurrentUser | null> {
  const now = Date.now();
  if (!force && cachedUser !== undefined && now - cachedAt < CACHE_TTL_MS) {
    return cachedUser;
  }

  if (!force && inflight) {
    return inflight;
  }

  const requestPromise = fetch("/api/auth/me", {
    cache: "no-store",
    credentials: "include",
  })
    .then(async (res): Promise<{ ok: boolean; user: CurrentUser | null }> => {
      if (!res.ok) {
        return { ok: false, user: cachedUser ?? readUiSnapshot() };
      }
      const data = (await res.json()) as { user?: CurrentUser | null };
      return { ok: true, user: data.user ?? null };
    })
    .catch(() => ({ ok: false, user: cachedUser ?? readUiSnapshot() }))
    .then((result) => {
      if (result.ok) {
        cachedUser = result.user;
        cachedAt = Date.now();
        writeUiSnapshot(result.user);
        if (result.user) {
          flushNativeCookies();
        }
        notifyListeners();
      }
      return result.user;
    })
    .finally(() => {
      inflight = null;
    });

  inflight = requestPromise;
  return requestPromise;
}

export function useCurrentUser(refreshKey?: string): {
  user: CurrentUser | null;
  loading: boolean;
  refresh: (force?: boolean) => Promise<CurrentUser | null>;
} {
  const [user, setUser] = useState<CurrentUser | null>(cachedUser ?? null);
  const [loading, setLoading] = useState<boolean>(cachedUser === undefined);

  const refresh = useCallback(async (force = true) => {
    const next = await fetchCurrentUser(force);
    setUser(next);
    setLoading(false);
    return next;
  }, []);

  useEffect(() => {
    let cancelled = false;

    if (cachedUser === undefined) {
      const snapshot = readUiSnapshot();
      if (snapshot) {
        queueMicrotask(() => {
          if (!cancelled) {
            setUser(snapshot);
          }
        });
      }
    }

    const handleUpdate = () => {
      if (!cancelled && cachedUser !== undefined) {
        setUser(cachedUser);
        setLoading(false);
      }
    };
    listeners.add(handleUpdate);

    void fetchCurrentUser(false).then((next) => {
      if (!cancelled) {
        setUser(next);
        setLoading(false);
      }
    });

    return () => {
      cancelled = true;
      listeners.delete(handleUpdate);
    };
  }, [refreshKey]);

  return { user, loading, refresh };
}
