"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useTheme } from "next-themes";
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from "react";
import {
  ArrowLeft,
  Bell,
  Car,
  Compass,
  Home,
  LogIn,
  Moon,
  ShieldAlert,
  ShieldCheck,
  Sun,
  Ticket,
  User,
  X,
} from "lucide-react";
import {
  NotificationsDrawer,
  type NotificationItem,
} from "@/components/layout/NotificationsDrawer";
import { PermissionsSheet } from "@/components/permissions/PermissionsSheet";
import { IncomingSosCallOverlay } from "@/components/sos/IncomingSosCallOverlay";
import { ConfettiBurst } from "@/components/ui/ConfettiBurst";
import { hapticImpact } from "@/lib/hapticsClient";
import {
  registerDevicePush,
  registerNotificationServiceWorker,
  showDeviceNotification,
} from "@/lib/notificationsClient";
import {
  playHornEasterEgg,
  playNotificationChime,
  unlockAudio,
} from "@/lib/sosAudio";
import { syncNativeStatusBar } from "@/lib/statusBarClient";
import { useCurrentUser } from "@/lib/useCurrentUser";

const MOBILE_TAB_ITEMS = [
  { href: "/", label: "Home", icon: Home },
  { href: "/find", label: "Find", icon: Compass },
  { href: "/trips", label: "Trips", icon: Ticket },
  { href: "/profile", label: "Account", icon: User },
] as const;

const BLR_EASTER_LINES = [
  "Silk Board signal cleared! (Just kidding, +35 min ETA)",
  "Namma Campus Transit unlocked: zero surge, 100% fuel split.",
  "Two-wheeler mode engaged — weave safely through ORR!",
] as const;

function isMapOverlayRoute(pathname: string): boolean {
  return (
    pathname === "/" ||
    pathname === "/offer" ||
    pathname.startsWith("/rides/")
  );
}

function shouldShowBottomTabs(pathname: string): boolean {
  return (
    pathname === "/" ||
    pathname === "/find" ||
    pathname === "/trips" ||
    pathname === "/profile" ||
    pathname === "/admin"
  );
}

interface AppShellProps {
  children: ReactNode;
}

export function AppShell({ children }: AppShellProps) {
  const pathname = usePathname();
  const router = useRouter();
  const { resolvedTheme, setTheme } = useTheme();
  const mounted = useSyncExternalStore(
    () => () => {},
    () => true,
    () => false
  );

  const { user } = useCurrentUser(pathname);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [bellOpen, setBellOpen] = useState(false);
  const [permissionsOpen, setPermissionsOpen] = useState(false);
  const [pushBanner, setPushBanner] = useState<NotificationItem | null>(null);

  const seenNotifIdsRef = useRef<Set<string>>(new Set());
  const seededInitialNotifsRef = useRef(false);
  const pushDismissTimerRef = useRef<ReturnType<typeof setTimeout> | null>(
    null
  );

  // Subtle 5-tap Car logo Easter egg
  const tapCountRef = useRef(0);
  const tapTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [easterToast, setEasterToast] = useState<string | null>(null);
  const [easterConfetti, setEasterConfetti] = useState(false);

  const mapOverlayMode = isMapOverlayRoute(pathname);
  const showBottomTabs = shouldShowBottomTabs(pathname);

  // Sync Capacitor Android status bar color with active theme
  useEffect(() => {
    if (!mounted) return;
    void syncNativeStatusBar(resolvedTheme === "dark" ? "dark" : "light");
  }, [mounted, resolvedTheme]);

  // Register SW and unlock Web Audio on first gesture
  useEffect(() => {
    void registerNotificationServiceWorker();
    function handleFirstGesture(): void {
      void unlockAudio();
    }
    window.addEventListener("pointerdown", handleFirstGesture, { once: true });
    return () => window.removeEventListener("pointerdown", handleFirstGesture);
  }, []);

  // Register FCM (Android) or Web Push once signed in
  useEffect(() => {
    if (!user) return;
    void registerDevicePush();
  }, [user]);

  // Allow child screens to open PermissionsSheet via event
  useEffect(() => {
    function openPerms(): void {
      setPermissionsOpen(true);
    }
    window.addEventListener("ridemate:open-permissions", openPerms);
    return () =>
      window.removeEventListener("ridemate:open-permissions", openPerms);
  }, []);

  const handleIncomingNotificationBatch = useCallback(
    (incoming: NotificationItem[]) => {
      if (!seededInitialNotifsRef.current) {
        seededInitialNotifsRef.current = true;
        incoming.forEach((n) => seenNotifIdsRef.current.add(n.id));
        return;
      }

      const freshUnread = incoming.filter(
        (n) => !n.read && !seenNotifIdsRef.current.has(n.id)
      );
      incoming.forEach((n) => seenNotifIdsRef.current.add(n.id));

      if (freshUnread.length === 0) return;
      const latest = freshUnread[0];
      const urgent = latest.type === "SOS_ALERT";

      setPushBanner(latest);
      if (pushDismissTimerRef.current) {
        clearTimeout(pushDismissTimerRef.current);
      }
      pushDismissTimerRef.current = setTimeout(() => {
        setPushBanner(null);
      }, urgent ? 9000 : 5200);

      void playNotificationChime(urgent);
      if (document.visibilityState !== "visible" || urgent) {
        void showDeviceNotification({
          title: latest.title,
          body: latest.body,
          url: latest.linkUrl ?? "/",
          tag: `notif-${latest.id}`,
          urgent,
        });
      }
    },
    []
  );

  const fetchNotifications = useCallback(async () => {
    try {
      const res = await fetch("/api/notifications", { cache: "no-store" });
      if (!res.ok) return;
      const data = (await res.json()) as { notifications: NotificationItem[] };
      const list = data.notifications ?? [];
      setNotifications(list);
      handleIncomingNotificationBatch(list);
    } catch {
      // Ignore transient network errors
    }
  }, [handleIncomingNotificationBatch]);

  // Push-driven + visibility-aware notification sync (30s calm fallback while visible)
  useEffect(() => {
    if (!user) {
      seededInitialNotifsRef.current = false;
      seenNotifIdsRef.current.clear();
      return;
    }

    let cancelled = false;
    async function syncNow(): Promise<void> {
      if (!cancelled) {
        await fetchNotifications();
      }
    }
    void syncNow();

    function handleWake(): void {
      if (document.visibilityState === "visible") {
        void syncNow();
      }
    }
    function handlePushEvent(): void {
      void syncNow();
    }

    window.addEventListener("focus", handleWake);
    document.addEventListener("visibilitychange", handleWake);
    window.addEventListener("ridemate:push-received", handlePushEvent);

    const interval = setInterval(() => {
      if (document.visibilityState === "visible") {
        void fetchNotifications();
      }
    }, 30_000);

    return () => {
      cancelled = true;
      clearInterval(interval);
      window.removeEventListener("focus", handleWake);
      document.removeEventListener("visibilitychange", handleWake);
      window.removeEventListener("ridemate:push-received", handlePushEvent);
    };
  }, [user, fetchNotifications]);

  const activeNotifications = user ? notifications : [];
  const unreadCount = activeNotifications.filter((n) => !n.read).length;

  function handleBrandTap(): void {
    tapCountRef.current += 1;
    if (tapTimerRef.current) clearTimeout(tapTimerRef.current);
    tapTimerRef.current = setTimeout(() => {
      tapCountRef.current = 0;
    }, 1600);

    if (tapCountRef.current >= 5) {
      tapCountRef.current = 0;
      const line =
        BLR_EASTER_LINES[Math.floor(Math.random() * BLR_EASTER_LINES.length)];
      setEasterToast(line);
      setEasterConfetti(true);
      void hapticImpact("medium");
      void playHornEasterEgg();
      setTimeout(() => setEasterConfetti(false), 1200);
      setTimeout(() => setEasterToast(null), 3600);
    }
  }

  async function handleMarkAllRead(): Promise<void> {
    try {
      await fetch("/api/notifications", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ markAll: true }),
      });
      setNotifications((prev) => prev.map((n) => ({ ...n, read: true })));
    } catch {
      // Ignore
    }
  }

  async function handleNotificationClick(item: NotificationItem): Promise<void> {
    if (!item.read) {
      try {
        await fetch("/api/notifications", {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ id: item.id }),
        });
        setNotifications((prev) =>
          prev.map((n) => (n.id === item.id ? { ...n, read: true } : n))
        );
      } catch {
        // Ignore
      }
    }
    setBellOpen(false);
    setPushBanner(null);
    if (item.linkUrl) {
      router.push(item.linkUrl);
    }
  }

  function isActive(href: string): boolean {
    if (href === "/") return pathname === "/";
    return pathname === href || pathname.startsWith(`${href}/`);
  }

  return (
    <div className="flex min-h-[100dvh] w-full justify-center">
      {/* Strict Phone-First App Frame (430px max everywhere) */}
      <div className="relative flex min-h-[100dvh] w-full max-w-[430px] flex-col bg-[var(--bg-canvas)] text-[var(--text-ink)] min-[480px]:border-x min-[480px]:border-[var(--border-subtle)] min-[480px]:shadow-[0_0_48px_-16px_rgba(20,21,23,0.16)]">
        <IncomingSosCallOverlay authenticated={Boolean(user)} />
        <PermissionsSheet
          authenticated={Boolean(user)}
          externalOpen={permissionsOpen}
          onExternalClose={() => setPermissionsOpen(false)}
        />
        <ConfettiBurst active={easterConfetti} />

        {/* Real-Time In-App Heads-Up Banner */}
        {pushBanner && (
          <div className="fixed inset-x-0 top-16 z-50 mx-auto max-w-[410px] px-3">
            <button
              type="button"
              onClick={() => void handleNotificationClick(pushBanner)}
              className={`animate-fade-up btn-press flex w-full items-start gap-3 rounded-2xl border p-3.5 text-left shadow-2xl ${
                pushBanner.type === "SOS_ALERT"
                  ? "border-rose-400/50 bg-rose-600 text-white"
                  : "border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-ink)]"
              }`}
            >
              <span
                className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${
                  pushBanner.type === "SOS_ALERT"
                    ? "bg-white/20 text-white"
                    : "bg-[var(--accent-signal)]/12 text-[var(--accent-signal)]"
                }`}
              >
                {pushBanner.type === "SOS_ALERT" ? (
                  <ShieldAlert className="h-4 w-4" />
                ) : (
                  <Bell className="h-4 w-4" />
                )}
              </span>
              <div className="min-w-0 flex-1">
                <p className="truncate text-xs font-extrabold">
                  {pushBanner.title}
                </p>
                <p
                  className={`mt-0.5 line-clamp-2 text-[11px] ${
                    pushBanner.type === "SOS_ALERT"
                      ? "text-rose-100"
                      : "text-[var(--text-muted)]"
                  }`}
                >
                  {pushBanner.body}
                </p>
              </div>
              <span
                onClick={(e) => {
                  e.stopPropagation();
                  setPushBanner(null);
                }}
                role="button"
                aria-label="Dismiss notification banner"
                className="p-1 opacity-75"
              >
                <X className="h-4 w-4" />
              </span>
            </button>
          </div>
        )}

        {/* Subtle Easter Egg Pill Toast */}
        {easterToast && !pushBanner && (
          <div className="pointer-events-none fixed inset-x-0 top-16 z-50 mx-auto flex max-w-[400px] justify-center px-4">
            <div className="animate-fade-up rounded-2xl border border-[var(--accent-signal)]/40 bg-[var(--text-ink)] px-3.5 py-2 text-center text-xs font-semibold text-[var(--bg-surface)] shadow-xl">
              {easterToast}
            </div>
          </div>
        )}

        {/* Top Chrome: Strictly max 2 floating controls on map routes; crisp sticky bar on list routes */}
        <header
          className={
            mapOverlayMode
              ? "pointer-events-none fixed inset-x-0 top-0 z-40 mx-auto w-full max-w-[430px] pt-safe"
              : "sticky top-0 z-40 border-b border-[var(--border-subtle)] bg-[var(--bg-canvas)]/94 pt-safe backdrop-blur-md"
          }
        >
          <div className="flex h-14 items-center justify-between px-4">
            <div className="pointer-events-auto flex min-w-0 items-center gap-2">
              {pathname === "/" ? (
                <Link
                  href="/"
                  onClick={handleBrandTap}
                  className="btn-press flex h-11 items-center gap-2 rounded-full border border-[var(--border-subtle)] bg-[var(--bg-surface)]/95 pl-2 pr-3.5 text-sm font-extrabold tracking-tight shadow-[0_6px_18px_-6px_rgba(20,21,23,0.25)] backdrop-blur-md"
                >
                  <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[var(--accent-signal)] text-white">
                    <Car className="h-3.5 w-3.5 stroke-[2.4]" />
                  </span>
                  <span className="tracking-[-0.03em]">RideMate</span>
                </Link>
              ) : mapOverlayMode ? (
                <button
                  type="button"
                  onClick={() => router.back()}
                  aria-label="Go back"
                  className="btn-press flex h-11 w-11 items-center justify-center rounded-full border border-[var(--border-subtle)] bg-[var(--bg-surface)]/95 text-[var(--text-ink)] shadow-[0_6px_18px_-6px_rgba(20,21,23,0.25)] backdrop-blur-md"
                >
                  <ArrowLeft className="h-4 w-4" />
                </button>
              ) : (
                <Link
                  href="/"
                  onClick={handleBrandTap}
                  className="btn-press flex min-h-[44px] items-center gap-2 text-base font-extrabold tracking-tight"
                >
                  <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-[var(--accent-signal)] text-white">
                    <Car className="h-4 w-4 stroke-[2.4]" />
                  </span>
                  <span className="tracking-[-0.03em]">RideMate</span>
                </Link>
              )}

              {!mapOverlayMode && user?.role === "ADMIN" && (
                <Link
                  href="/admin"
                  className={`btn-press inline-flex h-8 items-center gap-1 rounded-full px-2.5 text-[11px] font-bold ${
                    isActive("/admin")
                      ? "bg-[var(--accent-signal)] text-white"
                      : "border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--accent-signal)]"
                  }`}
                >
                  <ShieldCheck className="h-3 w-3" />
                  Admin
                </Link>
              )}
            </div>

            <div className="pointer-events-auto flex items-center gap-2">
              {user ? (
                <button
                  type="button"
                  onClick={() => {
                    void hapticImpact("light");
                    setBellOpen((o) => !o);
                  }}
                  aria-label="Notifications"
                  className={`btn-press relative flex h-11 w-11 items-center justify-center rounded-full border border-[var(--border-subtle)] bg-[var(--bg-surface)]/95 backdrop-blur-md active:bg-[var(--bg-subtle)] ${
                    mapOverlayMode
                      ? "shadow-[0_6px_18px_-6px_rgba(20,21,23,0.25)]"
                      : ""
                  }`}
                >
                  <Bell className="h-4 w-4 text-[var(--text-ink)]" />
                  {unreadCount > 0 && (
                    <span className="absolute right-2.5 top-2.5 flex h-2.5 w-2.5">
                      <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-[var(--accent-signal)] opacity-75" />
                      <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-[var(--accent-signal)]" />
                    </span>
                  )}
                </button>
              ) : (
                pathname !== "/login" && (
                  <Link
                    href="/login"
                    className={`btn-press inline-flex h-11 items-center gap-1.5 rounded-full bg-[var(--accent-signal)] px-4 text-xs font-bold text-white ${
                      mapOverlayMode
                        ? "shadow-[0_6px_18px_-6px_rgba(255,90,38,0.45)]"
                        : ""
                    }`}
                  >
                    <LogIn className="h-3.5 w-3.5" />
                    Sign in
                  </Link>
                )
              )}

              {/* Keep theme toggle on non-map pages so map routes strictly stay <= 2 floating controls */}
              {!mapOverlayMode && (
                <button
                  type="button"
                  onClick={() =>
                    setTheme(resolvedTheme === "dark" ? "light" : "dark")
                  }
                  aria-label="Toggle color theme"
                  className="btn-press flex h-11 w-11 items-center justify-center rounded-full border border-[var(--border-subtle)] bg-[var(--bg-surface)] active:bg-[var(--bg-subtle)]"
                >
                  {mounted && resolvedTheme === "dark" ? (
                    <Sun className="h-4 w-4 text-amber-400" />
                  ) : (
                    <Moon className="h-4 w-4 text-[var(--text-ink)]" />
                  )}
                </button>
              )}
            </div>
          </div>
        </header>

        <NotificationsDrawer
          open={bellOpen && Boolean(user)}
          notifications={activeNotifications}
          unreadCount={unreadCount}
          onClose={() => setBellOpen(false)}
          onMarkAllRead={() => void handleMarkAllRead()}
          onOpenPermissions={() => {
            setBellOpen(false);
            setPermissionsOpen(true);
          }}
          onSelectNotification={(item) => void handleNotificationClick(item)}
        />

        {/* Main Content */}
        <main
          className={
            mapOverlayMode
              ? "flex-1 w-full"
              : "flex-1 w-full px-4 py-4 pb-[calc(5.25rem+env(safe-area-inset-bottom,0px))]"
          }
        >
          {children}
        </main>

        {/* Clean 4-Tab Uber/Rapido Thumb-Zone Bottom Bar (hidden on focused map flows /offer and /rides/[id]) */}
        {showBottomTabs && (
          <nav
            aria-label="Primary app navigation"
            className="fixed inset-x-0 bottom-0 z-40 mx-auto w-full max-w-[430px] border-t border-[var(--border-subtle)] bg-[var(--bg-surface)]/95 pb-safe backdrop-blur-md min-[480px]:border-x"
          >
            <div className="grid h-16 grid-cols-4">
              {MOBILE_TAB_ITEMS.map((item) => {
                const Icon = item.icon;
                const active = isActive(item.href);
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    onClick={() => void hapticImpact("light")}
                    className={`btn-press flex min-h-[48px] flex-col items-center justify-center gap-0.5 text-[11px] font-semibold ${
                      active
                        ? "text-[var(--accent-signal)]"
                        : "text-[var(--text-muted)]"
                    }`}
                  >
                    <span
                      className={`flex h-7 w-12 items-center justify-center rounded-full transition-colors ${
                        active ? "pill-settle bg-[var(--accent-signal)]/12" : ""
                      }`}
                    >
                      <Icon className="h-[19px] w-[19px]" />
                    </span>
                    <span>{item.label}</span>
                  </Link>
                );
              })}
            </div>
          </nav>
        )}
      </div>
    </div>
  );
}
