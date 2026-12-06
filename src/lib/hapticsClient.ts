"use client";

import { Capacitor } from "@capacitor/core";
import { Haptics, ImpactStyle, NotificationType } from "@capacitor/haptics";

export async function hapticImpact(
  style: "light" | "medium" | "heavy" = "light"
): Promise<void> {
  if (typeof window === "undefined") return;

  if (Capacitor.isNativePlatform()) {
    try {
      const mapped =
        style === "heavy"
          ? ImpactStyle.Heavy
          : style === "medium"
          ? ImpactStyle.Medium
          : ImpactStyle.Light;
      await Haptics.impact({ style: mapped });
      return;
    } catch {
      // Fallback to web vibrate
    }
  }

  if (typeof navigator !== "undefined" && typeof navigator.vibrate === "function") {
    try {
      navigator.vibrate(style === "heavy" ? 35 : style === "medium" ? 20 : 10);
    } catch {
      // Ignore unsupported vibrate
    }
  }
}

export async function hapticNotify(
  kind: "success" | "warning" | "error" = "success"
): Promise<void> {
  if (typeof window === "undefined") return;

  if (Capacitor.isNativePlatform()) {
    try {
      const mapped =
        kind === "error"
          ? NotificationType.Error
          : kind === "warning"
          ? NotificationType.Warning
          : NotificationType.Success;
      await Haptics.notification({ type: mapped });
      return;
    } catch {
      // Fallback below
    }
  }

  if (typeof navigator !== "undefined" && typeof navigator.vibrate === "function") {
    try {
      navigator.vibrate(
        kind === "error" ? [140, 60, 200] : kind === "warning" ? [100, 60, 100] : [50]
      );
    } catch {
      // Ignore
    }
  }
}

export function hapticVibratePattern(pattern: number[]): void {
  if (typeof window === "undefined") return;

  if (Capacitor.isNativePlatform()) {
    const duration = Math.min(900, Math.max(80, pattern[0] ?? 200));
    void Haptics.vibrate({ duration }).catch(() => {
      // Ignore
    });
    return;
  }

  if (typeof navigator !== "undefined" && typeof navigator.vibrate === "function") {
    try {
      navigator.vibrate(pattern);
    } catch {
      // Ignore
    }
  }
}

export function hapticStop(): void {
  if (
    typeof navigator !== "undefined" &&
    typeof navigator.vibrate === "function"
  ) {
    try {
      navigator.vibrate(0);
    } catch {
      // Ignore
    }
  }
}
