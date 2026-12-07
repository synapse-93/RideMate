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
  Home,
  LogIn,
  Moon,
  Route,
  Search,
  ShieldAlert,
  ShieldCheck,
  Sun,
  User,
  X,
} from "lucide-react";
import { RideMateLogo } from "@/components/brand/RideMateLogo";
import {
  NotificationsDrawer,
  type NotificationItem,
} from "@/components/layout/NotificationsDrawer";
import { PermissionsSheet } from "@/components/permissions/PermissionsSheet";
import { IncomingSosCallOverlay } from "@/components/sos/IncomingSosCallOverlay";
import { ConfettiBurst } from "@/components/ui/ConfettiBurst";
import { hapticImpact } from "@/lib/hapticsClient";
import { ensureLiveLocationStarted } from "@/lib/liveLocationStore";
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
  { href: "/find", label: "Find", icon: Search },
  { href: "/trips", label: "Trips", icon: Route },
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

function hasCustomStickyHeader(pathname: string): boolean {
  return pathname === "/find";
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

  const { user, loading: authLoading } = useCurrentUser(pathname);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [bellOpen, setBellOpen] = useState(false);
  const [permissionsOpen, setPermissionsOpen] = useState(false);
  const [pushBanner, setPushBanner] = useState<NotificationItem | null>(null);

  const seenNotifIdsRef = useRef<Set<string>>(new Set());
  const seededInitialNotifsRef = useRef(false);
  const pushDismissTimerRef = useRef<ReturnType<typeof setTimeout> | null>(
    null
  );

  // Subtle 5-tap logo Easter egg
  const tapCountRef = useRef(0);
  const tapTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [easterToast, setEasterToast] = useState<string | null>(null);
  const [easterConfetti, setEasterConfetti] = useState(false);

  const mapOverlayMode = isMapOverlayRoute(pathname);
  const customStickyHeader = hasCustomStickyHeader(pathname);
  const showBottomTabs = shouldShowBottomTabs(pathname);
  const isOfferRoute = pathname === "/offer";
  const isRideDetailRoute = pathname.startsWith("/rides/");

  // Sync Capacitor Android status bar color with active theme
  useEffect(() => {
    if (!mounted) return;
    void syncNativeStatusBar(resolvedTheme === "dark" ? "dark" : "light");
  }, [mounted, resolvedTheme]);

  // Start persistent auto-updating GPS watcher once on app entry
  useEffect(() => {
    ensureLiveLocationStarted();
  }, []);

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

  function isActiveTab(href: string): boolean {
    if (href === "/") return pathname === "/" || pathname === "/offer";
    if (href === "/trips")
      return pathname === "/trips" || pathname.startsWith("/rides/");
    return pathname === href || pathname.startsWith(`${href}/`);
  }

  return (
    <div className="flex min-h-[100dvh] w-full justify-center">
      {/* True full-width on all phones; cleanly framed only on tablets/desktops */}
      <div className="relative flex min-h-[100dvh] w-full min-[520px]:max-w-[440px] flex-col bg-[var(--bg-canvas)] text-[var(--text-ink)] min-[520px]:border-x min-[520px]:border-[var(--border-subtle)]">
        <IncomingSosCallOverlay authenticated={Boolean(user)} />
        <PermissionsSheet
          authenticated={Boolean(user)}
          externalOpen={permissionsOpen}
          onExternalClose={() => setPermissionsOpen(false)}
        />
        <ConfettiBurst active={easterConfetti} />

        {/* Real-Time In-App Heads-Up Banner */}
        {pushBanner && (
          <div className="fixed inset-x-0 top-16 z-50 mx-auto max-w-[410px] px-4">
            <button
              type="button"
              onClick={() => void handleNotificationClick(pushBanner)}
              className={`animate-fade-up btn-press flex w-full items-start gap-3 rounded-[16px] border p-3.5 text-left shadow-sm ${
                pushBanner.type === "SOS_ALERT"
                  ? "border-[var(--sos-red)] bg-[var(--sos-red)] text-[var(--on-sos)]"
                  : "border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-ink)]"
              }`}
            >
              <span
                className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full ${
                  pushBanner.type === "SOS_ALERT"
                    ? "bg-black/15 text-[var(--on-sos)]"
                    : "bg-[var(--bg-subtle)] text-[var(--primary)]"
                }`}
              >
                {pushBanner.type === "SOS_ALERT" ? (
                  <ShieldAlert className="h-4 w-4" />
                ) : (
                  <Bell className="h-4 w-4" />
                )}
              </span>
              <div className="min-w-0 flex-1">
                <p className="truncate text-xs font-bold">{pushBanner.title}</p>
                <p
                  className={`mt-0.5 line-clamp-2 text-[11px] ${
                    pushBanner.type === "SOS_ALERT"
                      ? "opacity-85"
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
          <div className="pointer-events-none fixed inset-x-0 top-16 z-50 mx-auto flex max-w-[400px] justify-center px-5">
            <div className="animate-fade-up rounded-full border border-[var(--border-subtle)] bg-[var(--primary)] px-4 py-2 text-center text-xs font-semibold text-[var(--on-primary)] shadow-sm">
              {easterToast}
            </div>
          </div>
        )}

        {/* Top Header: Max 2 floating controls on map routes; crisp monochrome sticky bar on list routes */}
        {!customStickyHeader && (
          <header
            className={
              mapOverlayMode
                ? "pointer-events-none fixed inset-x-0 top-0 z-40 mx-auto w-full min-[520px]:max-w-[440px] pt-safe"
                : "sticky top-0 z-40 border-b border-[var(--border-subtle)] bg-[var(--bg-surface)] pt-safe"
            }
          >
            <div
              className={`flex items-center justify-between px-5 ${
                mapOverlayMode ? "pt-4 pb-2" : "h-14"
              }`}
            >
              {/* Left Control */}
              <div className="pointer-events-auto flex min-w-0 items-center gap-2">
                {pathname === "/" ? (
                  <Link
                    href="/"
                    onClick={handleBrandTap}
                    aria-label="RideMate home"
                    className="btn-press inline-flex min-h-[44px] items-center gap-2 rounded-full border border-[var(--border-subtle)] bg-[var(--bg-surface)] pl-2 pr-3.5 py-1.5 text-[15px] font-bold tracking-[-0.01em] text-[var(--text-ink)] shadow-sm hover:bg-[var(--bg-subtle)]"
                  >
                    <RideMateLogo size={26} />
                    <span>RideMate</span>
                  </Link>
                ) : mapOverlayMode ? (
                  <button
                    type="button"
                    onClick={() => router.back()}
                    aria-label={isOfferRoute ? "Back to Home" : "Back to Trips"}
                    className="btn-press inline-flex h-11 w-11 items-center justify-center rounded-full border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-ink)] shadow-sm hover:bg-[var(--bg-subtle)]"
                  >
                    <ArrowLeft className="h-5 w-5" />
                  </button>
                ) : (
                  <Link
                    href="/"
                    onClick={handleBrandTap}
                    className="btn-press inline-flex min-h-[44px] items-center gap-2 text-[16px] font-bold tracking-[-0.01em] text-[var(--text-ink)]"
                  >
                    <RideMateLogo size={28} />
                    <span>RideMate</span>
                  </Link>
                )}

                {!mapOverlayMode && user?.role === "ADMIN" && (
                  <Link
                    href="/admin"
                    className={`btn-press inline-flex h-8 items-center gap-1 rounded-full px-2.5 text-[11px] font-semibold ${
                      pathname === "/admin"
                        ? "bg-[var(--primary)] text-[var(--on-primary)]"
                        : "border border-[var(--border-subtle)] bg-[var(--bg-subtle)] text-[var(--text-ink)]"
                    }`}
                  >
                    <ShieldCheck className="h-3.5 w-3.5" />
                    Admin
                  </Link>
                )}
              </div>

              {/* Right Control */}
              <div className="pointer-events-auto flex items-center gap-2">
                {isOfferRoute ? (
                  <div className="inline-flex min-h-[44px] items-center gap-2 rounded-full border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-4 py-2 text-[14px] font-semibold text-[var(--text-ink)] shadow-sm">
                    <span
                      className="h-2 w-2 shrink-0 rounded-full bg-[var(--status-green)]"
                      aria-hidden="true"
                    />
                    <span>Offer a Ride</span>
                  </div>
                ) : isRideDetailRoute ? (
                  <button
                    type="button"
                    onClick={() => {
                      void hapticImpact("medium");
                      window.dispatchEvent(
                        new Event("ridemate:open-ride-safety")
                      );
                    }}
                    aria-label="Emergency SOS"
                    className="btn-press inline-flex min-h-[44px] items-center gap-1.5 rounded-full bg-[var(--sos-red)] px-4 py-2 text-[14px] font-semibold text-[var(--on-sos)] shadow-sm hover:opacity-90"
                  >
                    <ShieldAlert className="h-[18px] w-[18px]" />
                    <span>SOS</span>
                  </button>
                ) : (
                  <>
                    {user ? (
                      <button
                        type="button"
                        onClick={() => {
                          void hapticImpact("light");
                          setBellOpen((o) => !o);
                        }}
                        aria-label="Notifications"
                        className="btn-press relative inline-flex h-11 w-11 items-center justify-center rounded-full border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-ink)] shadow-sm hover:bg-[var(--bg-subtle)]"
                      >
                        <Bell className="h-[20px] w-[20px]" />
                        {unreadCount > 0 && (
                          <span
                            className="absolute right-2.5 top-2.5 h-2 w-2 rounded-full bg-[var(--primary)] ring-2 ring-[var(--bg-surface)]"
                            aria-hidden="true"
                          />
                        )}
                      </button>
                    ) : (
                      !authLoading &&
                      pathname !== "/login" && (
                        <Link
                          href="/login"
                          className="btn-press inline-flex min-h-[44px] items-center gap-1.5 rounded-full bg-[var(--primary)] px-4 text-[13px] font-semibold text-[var(--on-primary)] shadow-sm hover:opacity-90"
                        >
                          <LogIn className="h-3.5 w-3.5" />
                          Sign in
                        </Link>
                      )
                    )}

                    {!mapOverlayMode && (
                      <button
                        type="button"
                        onClick={() =>
                          setTheme(resolvedTheme === "dark" ? "light" : "dark")
                        }
                        aria-label="Toggle color theme"
                        className="btn-press inline-flex h-11 w-11 items-center justify-center rounded-full border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-ink)] hover:bg-[var(--bg-subtle)]"
                      >
                        {mounted && resolvedTheme === "dark" ? (
                          <Sun className="h-4 w-4" />
                        ) : (
                          <Moon className="h-4 w-4" />
                        )}
                      </button>
                    )}
                  </>
                )}
              </div>
            </div>
          </header>
        )}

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
              : customStickyHeader
              ? "flex-1 w-full pb-[calc(4.75rem+env(safe-area-inset-bottom,0px))]"
              : "flex-1 w-full px-5 py-4 pb-[calc(5.25rem+env(safe-area-inset-bottom,0px))]"
          }
        >
          {children}
        </main>

        {/* Fixed Monochrome 4-Tab Bottom Navigation Bar (Home, Find, Trips, Account) */}
        {showBottomTabs && (
          <nav
            aria-label="Primary navigation"
            className="fixed inset-x-0 bottom-0 z-40 mx-auto w-full min-[520px]:max-w-[440px] border-t border-[var(--border-subtle)] bg-[var(--bg-surface)] pb-safe min-[520px]:border-x"
          >
            <div className="grid h-16 grid-cols-4 px-2 py-1">
              {MOBILE_TAB_ITEMS.map((item) => {
                const Icon = item.icon;
                const active = isActiveTab(item.href);
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    aria-current={active ? "page" : undefined}
                    onClick={() => void hapticImpact("light")}
                    className={`btn-press flex min-h-[48px] flex-col items-center justify-center gap-1 text-[11px] font-semibold tracking-[0.02em] ${
                      active
                        ? "text-[var(--primary)]"
                        : "text-[var(--text-muted)] hover:text-[var(--text-ink)]"
                    }`}
                  >
                    <Icon
                      className="h-[22px] w-[22px]"
                      strokeWidth={active ? 2.4 : 1.75}
                    />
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
