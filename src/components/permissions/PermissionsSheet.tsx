"use client";

import { useCallback, useEffect, useState } from "react";
import {
  Bell,
  CheckCircle2,
  MapPin,
  ShieldCheck,
  Volume2,
  X,
} from "lucide-react";
import {
  getLocationPermissionState,
  getNotificationPermissionState,
  registerDevicePush,
  requestLocationPermission,
  requestNotificationPermission,
  type PermissionStatusValue,
} from "@/lib/notificationsClient";
import { playNotificationChime, unlockAudio } from "@/lib/sosAudio";

const PROMPT_STORAGE_KEY = "ridemate_permissions_prompted_v1";

interface PermissionsSheetProps {
  authenticated: boolean;
  externalOpen: boolean;
  onExternalClose: () => void;
}

function badgeLabel(state: PermissionStatusValue): {
  text: string;
  tone: string;
} {
  if (state === "granted") {
    return {
      text: "Allowed",
      tone: "bg-[var(--verified-green)]/12 text-[var(--verified-green)]",
    };
  }
  if (state === "denied") {
    return {
      text: "Blocked",
      tone: "bg-rose-500/12 text-rose-600 dark:text-rose-300",
    };
  }
  if (state === "unsupported") {
    return {
      text: "Browser N/A",
      tone: "bg-[var(--bg-subtle)] text-[var(--text-muted)]",
    };
  }
  return {
    text: "Needed",
    tone: "bg-amber-500/15 text-amber-800 dark:text-amber-300",
  };
}

export function PermissionsSheet({
  authenticated,
  externalOpen,
  onExternalClose,
}: PermissionsSheetProps) {
  const [autoOpen, setAutoOpen] = useState(false);
  const [locationState, setLocationState] =
    useState<PermissionStatusValue>("prompt");
  const [notifState, setNotifState] =
    useState<PermissionStatusValue>("prompt");
  const [audioReady, setAudioReady] = useState(false);
  const [busy, setBusy] = useState(false);

  const open = externalOpen || autoOpen;

  const refreshStates = useCallback(async () => {
    const [loc, notif] = await Promise.all([
      getLocationPermissionState(),
      getNotificationPermissionState(),
    ]);
    setLocationState(loc);
    setNotifState(notif);
    if (notif === "granted") {
      void registerDevicePush();
    }
    return { loc, notif };
  }, []);

  useEffect(() => {
    if (!authenticated) return;
    let cancelled = false;
    async function checkInitial(): Promise<void> {
      const { loc, notif } = await refreshStates();
      if (cancelled) return;
      try {
        const seen = window.localStorage.getItem(PROMPT_STORAGE_KEY);
        if (!seen && (loc === "prompt" || notif === "prompt")) {
          setAutoOpen(true);
        }
      } catch {
        // Ignore storage errors
      }
    }
    const timer = setTimeout(() => {
      void checkInitial();
    }, 500);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [authenticated, refreshStates]);

  function dismiss(): void {
    try {
      window.localStorage.setItem(PROMPT_STORAGE_KEY, "1");
    } catch {
      // Ignore
    }
    setAutoOpen(false);
    onExternalClose();
  }

  async function handleGrantAll(): Promise<void> {
    setBusy(true);
    try {
      const audioOk = await unlockAudio();
      setAudioReady(audioOk);
      if (audioOk) {
        void playNotificationChime(false);
      }

      const notifRes = await requestNotificationPermission();
      setNotifState(notifRes);

      const locRes = await requestLocationPermission();
      setLocationState(locRes);

      try {
        window.localStorage.setItem(PROMPT_STORAGE_KEY, "1");
      } catch {
        // Ignore
      }

      if (locRes === "granted" && (notifRes === "granted" || notifRes === "unsupported")) {
        setTimeout(() => {
          setAutoOpen(false);
          onExternalClose();
        }, 450);
      }
    } finally {
      setBusy(false);
    }
  }

  if (!open) return null;

  const locBadge = badgeLabel(locationState);
  const notifBadge = badgeLabel(notifState);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="App permissions"
      className="fixed inset-0 z-50 mx-auto max-w-[430px] flex flex-col justify-end bg-black/50 backdrop-blur-[2px]"
    >
      <button
        type="button"
        aria-label="Dismiss permissions sheet"
        onClick={dismiss}
        className="flex-1 w-full cursor-default"
      />
      <div className="sheet-enter rounded-t-[24px] border-t border-[var(--border-subtle)] bg-[var(--bg-surface)] px-5 pt-3 pb-[calc(1.5rem+env(safe-area-inset-bottom,0px))] shadow-2xl space-y-5">
        <div className="flex justify-center">
          <span className="h-1 w-10 rounded-full bg-[var(--border-subtle)]" />
        </div>

        <div className="flex items-start justify-between gap-3">
          <div className="space-y-1">
            <h2 className="text-lg font-extrabold tracking-tight flex items-center gap-2">
              <ShieldCheck className="h-5 w-5 text-[var(--accent-signal)]" />
              Enable RideMate Alerts
            </h2>
            <p className="text-xs leading-relaxed text-[var(--text-muted)]">
              Allow location, notifications, and sound so pickup pins work and
              emergency @username SOS calls ring aloud.
            </p>
          </div>
          <button
            type="button"
            onClick={dismiss}
            aria-label="Close"
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[var(--bg-subtle)] text-[var(--text-ink)]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="divide-y divide-[var(--border-subtle)] rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-subtle)]/40">
          <div className="flex items-center justify-between gap-3 p-3.5">
            <div className="flex items-center gap-3 min-w-0">
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] text-[var(--accent-signal)]">
                <MapPin className="h-4 w-4" />
              </span>
              <div className="min-w-0">
                <p className="text-xs font-bold text-[var(--text-ink)]">
                  Live GPS Location
                </p>
                <p className="text-[11px] text-[var(--text-muted)]">
                  Pickup pins &amp; accurate SOS coordinates
                </p>
              </div>
            </div>
            <span
              className={`shrink-0 rounded-full px-2.5 py-0.5 text-[10px] font-bold ${locBadge.tone}`}
            >
              {locBadge.text}
            </span>
          </div>

          <div className="flex items-center justify-between gap-3 p-3.5">
            <div className="flex items-center gap-3 min-w-0">
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] text-[var(--accent-signal)]">
                <Bell className="h-4 w-4" />
              </span>
              <div className="min-w-0">
                <p className="text-xs font-bold text-[var(--text-ink)]">
                  Push Notifications
                </p>
                <p className="text-[11px] text-[var(--text-muted)]">
                  Seat requests, chat replies &amp; SOS alerts
                </p>
              </div>
            </div>
            <span
              className={`shrink-0 rounded-full px-2.5 py-0.5 text-[10px] font-bold ${notifBadge.tone}`}
            >
              {notifBadge.text}
            </span>
          </div>

          <div className="flex items-center justify-between gap-3 p-3.5">
            <div className="flex items-center gap-3 min-w-0">
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] text-rose-500">
                <Volume2 className="h-4 w-4" />
              </span>
              <div className="min-w-0">
                <p className="text-xs font-bold text-[var(--text-ink)]">
                  SOS Ringtone &amp; Haptics
                </p>
                <p className="text-[11px] text-[var(--text-muted)]">
                  Lets incoming SOS alerts chime immediately
                </p>
              </div>
            </div>
            <span
              className={`shrink-0 rounded-full px-2.5 py-0.5 text-[10px] font-bold ${
                audioReady
                  ? "bg-[var(--verified-green)]/12 text-[var(--verified-green)]"
                  : "bg-amber-500/15 text-amber-800 dark:text-amber-300"
              }`}
            >
              {audioReady ? "Unlocked" : "Ready"}
            </span>
          </div>
        </div>

        <div className="space-y-2">
          <button
            type="button"
            disabled={busy}
            onClick={() => void handleGrantAll()}
            className="btn-press flex w-full min-h-[48px] items-center justify-center gap-2 rounded-xl bg-[var(--accent-signal)] px-4 text-sm font-bold text-white active:bg-[var(--accent-signal-hover)] disabled:opacity-60"
          >
            <CheckCircle2 className="h-4 w-4" />
            {busy ? "Requesting Permissions…" : "Allow All Permissions"}
          </button>
          <button
            type="button"
            onClick={dismiss}
            className="btn-press flex w-full min-h-[42px] items-center justify-center rounded-xl text-xs font-bold text-[var(--text-muted)]"
          >
            Not now
          </button>
        </div>
      </div>
    </div>
  );
}
