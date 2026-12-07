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
let cachedUser: CurrentUser | null | undefined = undefined;
let cachedAt = 0;
let inflight: Promise<CurrentUser | null> | null = null;
const listeners = new Set<() => void>();

function notifyListeners(): void {
  listeners.forEach((cb) => cb());
}

export function invalidateCurrentUserCache(): void {
  cachedUser = undefined;
  cachedAt = 0;
  inflight = null;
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

  inflight = fetch("/api/auth/me", { cache: "no-store" })
    .then(async (res) => {
      if (!res.ok) return null;
      const data = (await res.json()) as { user?: CurrentUser | null };
      return data.user ?? null;
    })
    .catch(() => null)
    .finally(() => {
      inflight = null;
    });

  const user = await inflight;
  cachedUser = user;
  cachedAt = Date.now();
  notifyListeners();
  return user;
}

export function useCurrentUser(refreshKey?: string): {
  user: CurrentUser | null;
  loading: boolean;
  refresh: (force?: boolean) => Promise<CurrentUser | null>;
} {
  const [user, setUser] = useState<CurrentUser | null>(
    cachedUser ?? null
  );
  const [loading, setLoading] = useState<boolean>(cachedUser === undefined);

  const refresh = useCallback(async (force = true) => {
    const next = await fetchCurrentUser(force);
    setUser(next);
    setLoading(false);
    return next;
  }, []);

  useEffect(() => {
    let cancelled = false;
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
