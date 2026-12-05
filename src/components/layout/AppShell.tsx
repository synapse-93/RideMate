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
import { IncomingSosCallOverlay } from "@/components/sos/IncomingSosCallOverlay";
import { PermissionsSheet } from "@/components/permissions/PermissionsSheet";
import { ConfettiBurst } from "@/components/ui/ConfettiBurst";
import {
  registerNotificationServiceWorker,
  showDeviceNotification,
  subscribeToWebPush,
} from "@/lib/notificationsClient";
import {
  playHornEasterEgg,
  playNotificationChime,
  unlockAudio,
} from "@/lib/sosAudio";
import { formatRelativeTime } from "@/lib/format";

export interface NavUser {
  id: string;
  username?: string | null;
  fullName: string;
  email: string;
  role: "STUDENT" | "ADMIN";
  gender: "MALE" | "FEMALE" | "OTHER";
  idVerificationStatus: "NONE" | "PENDING" | "APPROVED" | "REJECTED";
  emailVerified: boolean;
}

interface NotificationItem {
  id: string;
  type: string;
  title: string;
  body: string;
  read: boolean;
  linkUrl: string | null;
  createdAt: string;
}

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
  const [user, setUser] = useState<NavUser | null>(null);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [bellOpen, setBellOpen] = useState(false);
  const [permissionsOpen, setPermissionsOpen] = useState(false);
  const [pushBanner, setPushBanner] = useState<NotificationItem | null>(null);

  const seenNotifIdsRef = useRef<Set<string>>(new Set());
  const seededInitialNotifsRef = useRef(false);
  const pushDismissTimerRef = useRef<ReturnType<typeof setTimeout> | null>(
    null
  );

  // Subtle 5-tap Car logo Easter egg state
  const tapCountRef = useRef(0);
  const tapTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [easterToast, setEasterToast] = useState<string | null>(null);
  const [easterConfetti, setEasterConfetti] = useState(false);

  const mapOverlayMode = isMapOverlayRoute(pathname);

  const handleIncomingNotificationBatch = useCallback(
    (incoming: NotificationItem[]) => {
      if (!seededInitialNotifsRef.current) {
        seededInitialNotifsRef.current = true;
        for (const n of incoming) {
          seenNotifIdsRef.current.add(n.id);
        }
        return;
      }

      const newlyArrived = incoming.filter(
        (n) => !n.read && !seenNotifIdsRef.current.has(n.id)
      );
      for (const n of incoming) {
        seenNotifIdsRef.current.add(n.id);
      }

      if (newlyArrived.length === 0) return;

      const latest = newlyArrived[0];
      const urgent =
        latest.type === "SOS_ALERT" || latest.type === "SOS_ACKNOWLEDGED";

      setPushBanner(latest);
      if (pushDismissTimerRef.current) {
        clearTimeout(pushDismissTimerRef.current);
      }
      pushDismissTimerRef.current = setTimeout(() => {
        setPushBanner(null);
      }, 5500);

      void playNotificationChime(urgent);
      void showDeviceNotification({
        title: latest.title,
        body: latest.body,
        url: latest.linkUrl ?? "/trips",
        tag: `notif-${latest.id}`,
        urgent,
      });
    },
    []
  );

  const fetchNotifications = useCallback(async () => {
    try {
      const res = await fetch("/api/notifications", { cache: "no-store" });
      if (res.ok) {
        const data = (await res.json()) as { notifications: NotificationItem[] };
        const list = data.notifications ?? [];
        setNotifications(list);
        handleIncomingNotificationBatch(list);
      }
    } catch {
      // Ignore transient network errors
    }
  }, [handleIncomingNotificationBatch]);

  useEffect(() => {
    void registerNotificationServiceWorker();
    function handleOpenPermissions(): void {
      setPermissionsOpen(true);
    }
    window.addEventListener("ridemate:open-permissions", handleOpenPermissions);
    return () => {
      window.removeEventListener(
        "ridemate:open-permissions",
        handleOpenPermissions
      );
    };
  }, []);

  useEffect(() => {
    if (!mounted) return;
    const targetColor = resolvedTheme === "dark" ? "#0F1115" : "#F6F4EE";
    let meta = document.querySelector<HTMLMetaElement>(
      'meta[name="theme-color"][data-ridemate-dynamic="true"]'
    );
    if (!meta) {
      meta = document.createElement("meta");
      meta.name = "theme-color";
      meta.setAttribute("data-ridemate-dynamic", "true");
      document.head.appendChild(meta);
    }
    meta.content = targetColor;
  }, [mounted, resolvedTheme]);

  useEffect(() => {
    function handleFirstGesture(): void {
      void unlockAudio();
    }
    window.addEventListener("pointerdown", handleFirstGesture, {
      once: true,
      passive: true,
    });
    return () => {
      window.removeEventListener("pointerdown", handleFirstGesture);
    };
  }, []);

  useEffect(() => {
    let cancelled = false;
    async function syncSession(): Promise<void> {
      try {
        const res = await fetch("/api/auth/me", { cache: "no-store" });
        if (cancelled) return;
        if (res.ok) {
          const data = (await res.json()) as { user: NavUser | null };
          setUser(data.user ?? null);
          if (data.user) {
            void subscribeToWebPush();
          }
        } else {
          setUser(null);
        }
      } catch {
        if (!cancelled) setUser(null);
      }
    }
    void syncSession();
    return () => {
      cancelled = true;
    };
  }, [pathname]);

  useEffect(() => {
    if (!user) {
      seededInitialNotifsRef.current = false;
      seenNotifIdsRef.current.clear();
      return;
    }
    let cancelled = false;
    async function initialLoad(): Promise<void> {
      try {
        const res = await fetch("/api/notifications", { cache: "no-store" });
        if (!cancelled && res.ok) {
          const data = (await res.json()) as { notifications: NotificationItem[] };
          const list = data.notifications ?? [];
          setNotifications(list);
          handleIncomingNotificationBatch(list);
        }
      } catch {
        // Ignore
      }
    }
    void initialLoad();
    const interval = setInterval(() => {
      void fetchNotifications();
    }, 5000);
    return () => {
      cancelled = true;
      clearInterval(interval);
    };
  }, [user, fetchNotifications, handleIncomingNotificationBatch]);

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
    <div className="min-h-[100dvh] w-full flex justify-center">
      {/* Strict Mobile-Only App Frame (430px max everywhere) */}
      <div className="relative flex min-h-[100dvh] w-full max-w-[430px] flex-col bg-[var(--bg-canvas)] text-[var(--text-ink)] min-[480px]:border-x min-[480px]:border-[var(--border-subtle)] min-[480px]:shadow-[0_0_48px_-16px_rgba(20,21,23,0.16)]">
        <IncomingSosCallOverlay authenticated={Boolean(user)} />
        <PermissionsSheet
          authenticated={Boolean(user)}
          externalOpen={permissionsOpen}
          onExternalClose={() => setPermissionsOpen(false)}
        />
        <ConfettiBurst active={easterConfetti} />

        {/* Real-Time In-App Heads-Up Push Banner */}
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
                <p className="text-xs font-extrabold truncate">
                  {pushBanner.title}
                </p>
                <p
                  className={`text-[11px] line-clamp-2 mt-0.5 ${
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

        {/* Uber/Rapido Mode-Aware Chrome: Floating over map pages, sticky bar on list pages */}
        <header
          className={
            mapOverlayMode
              ? "fixed top-0 inset-x-0 z-40 mx-auto w-full max-w-[430px] pt-safe pointer-events-none"
              : "sticky top-0 z-40 pt-safe border-b border-[var(--border-subtle)] bg-[var(--bg-canvas)]/94 backdrop-blur-md"
          }
        >
          <div className="flex h-14 items-center justify-between px-4">
            <div className="pointer-events-auto flex items-center gap-2 min-w-0">
              {pathname === "/" ? (
                <Link
                  href="/"
                  onClick={handleBrandTap}
                  className="btn-press flex h-10 items-center gap-2 rounded-full border border-[var(--border-subtle)] bg-[var(--bg-surface)]/95 backdrop-blur-md pl-1.5 pr-3.5 text-sm font-extrabold tracking-tight shadow-md"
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
                  className="btn-press flex h-10 w-10 items-center justify-center rounded-full border border-[var(--border-subtle)] bg-[var(--bg-surface)]/95 backdrop-blur-md text-[var(--text-ink)] shadow-md"
                >
                  <ArrowLeft className="h-4 w-4" />
                </button>
              ) : (
                <Link
                  href="/"
                  onClick={handleBrandTap}
                  className="btn-press flex items-center gap-2 font-extrabold tracking-tight text-base"
                >
                  <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-[var(--accent-signal)] text-white shadow-xs">
                    <Car className="h-4 w-4 stroke-[2.4]" />
                  </span>
                  <span className="tracking-[-0.03em]">RideMate</span>
                </Link>
              )}

              {user?.role === "ADMIN" && (
                <Link
                  href="/admin"
                  className={`btn-press inline-flex h-8 items-center gap-1 rounded-full px-2.5 text-[11px] font-bold shadow-xs ${
                    isActive("/admin")
                      ? "bg-[var(--accent-signal)] text-white"
                      : "border border-[var(--border-subtle)] bg-[var(--bg-surface)]/95 text-[var(--accent-signal)]"
                  }`}
                >
                  <ShieldCheck className="h-3 w-3" />
                  Admin
                </Link>
              )}
            </div>

            <div className="pointer-events-auto flex items-center gap-2">
              {user && (
                <button
                  type="button"
                  onClick={() => setBellOpen((o) => !o)}
                  aria-label="Notifications"
                  className={`btn-press relative flex h-10 w-10 items-center justify-center rounded-full border border-[var(--border-subtle)] bg-[var(--bg-surface)]/95 backdrop-blur-md active:bg-[var(--bg-subtle)] ${
                    mapOverlayMode ? "shadow-md" : ""
                  }`}
                >
                  <Bell className="h-4 w-4 text-[var(--text-ink)]" />
                  {unreadCount > 0 && (
                    <span className="absolute right-2 top-2 flex h-2.5 w-2.5">
                      <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-[var(--accent-signal)] opacity-75" />
                      <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-[var(--accent-signal)]" />
                    </span>
                  )}
                </button>
              )}

              <button
                type="button"
                onClick={() =>
                  setTheme(resolvedTheme === "dark" ? "light" : "dark")
                }
                aria-label="Toggle color theme"
                className={`btn-press flex h-10 w-10 items-center justify-center rounded-full border border-[var(--border-subtle)] bg-[var(--bg-surface)]/95 backdrop-blur-md active:bg-[var(--bg-subtle)] ${
                  mapOverlayMode ? "shadow-md" : ""
                }`}
              >
                {mounted && resolvedTheme === "dark" ? (
                  <Sun className="h-4 w-4 text-amber-400" />
                ) : (
                  <Moon className="h-4 w-4 text-[var(--text-ink)]" />
                )}
              </button>

              {!user && pathname !== "/login" && (
                <Link
                  href="/login"
                  className={`btn-press inline-flex h-10 items-center gap-1.5 rounded-full bg-[var(--accent-signal)] px-3.5 text-xs font-bold text-white ${
                    mapOverlayMode ? "shadow-md" : "shadow-xs"
                  }`}
                >
                  <LogIn className="h-3.5 w-3.5" />
                  Sign in
                </Link>
              )}
            </div>
          </div>
        </header>

        {/* Notifications Slide-Up Sheet */}
        {bellOpen && user && (
          <div className="fixed inset-0 z-50 mx-auto max-w-[430px] flex flex-col justify-end bg-black/45 backdrop-blur-[2px]">
            <button
              type="button"
              aria-label="Close updates"
              onClick={() => setBellOpen(false)}
              className="flex-1 w-full cursor-default"
            />
            <div className="sheet-enter rounded-t-[24px] border-t border-[var(--border-subtle)] bg-[var(--bg-surface)] pb-safe shadow-2xl">
              <div className="flex justify-center pt-2.5 pb-1">
                <span className="h-1 w-10 rounded-full bg-[var(--border-subtle)]" />
              </div>
              <div className="flex items-center justify-between border-b border-[var(--border-subtle)] px-4 py-3">
                <span className="text-xs font-bold uppercase tracking-wider text-[var(--text-muted)]">
                  Updates {unreadCount > 0 ? `· ${unreadCount} new` : ""}
                </span>
                <div className="flex items-center gap-3">
                  {unreadCount > 0 && (
                    <button
                      type="button"
                      onClick={() => void handleMarkAllRead()}
                      className="text-xs font-bold text-[var(--accent-signal)]"
                    >
                      Mark all read
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setBellOpen(false)}
                    aria-label="Close notifications"
                    className="flex h-8 w-8 items-center justify-center rounded-full bg-[var(--bg-subtle)] text-[var(--text-ink)]"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>
              </div>
              <div className="sheet-scroll max-h-[60dvh] divide-y divide-[var(--border-subtle)] pb-4">
                {activeNotifications.length === 0 ? (
                  <div className="px-4 py-10 text-center text-xs text-[var(--text-muted)]">
                    All caught up. Ride alerts and @username SOS pings show up
                    here.
                  </div>
                ) : (
                  activeNotifications.map((item) => {
                    const isSos =
                      item.type === "SOS_ALERT" ||
                      item.type === "SOS_ACKNOWLEDGED";
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => void handleNotificationClick(item)}
                        className={`btn-press w-full min-h-[56px] text-left px-4 py-3.5 transition-colors ${
                          isSos
                            ? "bg-rose-500/[0.08]"
                            : !item.read
                            ? "bg-[var(--accent-signal)]/[0.06]"
                            : ""
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <p
                            className={`text-sm font-bold flex items-center gap-1.5 ${
                              isSos
                                ? "text-rose-600 dark:text-rose-300"
                                : "text-[var(--text-ink)]"
                            }`}
                          >
                            {isSos && (
                              <ShieldAlert className="h-3.5 w-3.5 shrink-0" />
                            )}
                            <span>{item.title}</span>
                          </p>
                          <span className="font-mono text-[10px] text-[var(--text-muted)] shrink-0">
                            {formatRelativeTime(item.createdAt)}
                          </span>
                        </div>
                        <p className="mt-0.5 text-xs text-[var(--text-muted)] line-clamp-2">
                          {item.body}
                        </p>
                      </button>
                    );
                  })
                )}
              </div>
            </div>
          </div>
        )}

        {/* Main Content (Map-first pages go full-bleed top; standard pages keep clean top/side spacing) */}
        <main
          className={
            mapOverlayMode
              ? "flex-1 w-full pb-[calc(5rem+env(safe-area-inset-bottom,0px))]"
              : "flex-1 w-full px-4 py-4 pb-[calc(5.25rem+env(safe-area-inset-bottom,0px))]"
          }
        >
          {children}
        </main>

        {/* Clean 4-Tab Uber/Rapido Thumb-Zone Bottom Bar */}
        <nav
          aria-label="Primary app navigation"
          className="fixed bottom-0 inset-x-0 z-40 mx-auto w-full max-w-[430px] pb-safe border-t border-[var(--border-subtle)] bg-[var(--bg-surface)]/95 backdrop-blur-md min-[480px]:border-x"
        >
          <div className="grid grid-cols-4 h-16">
            {MOBILE_TAB_ITEMS.map((item) => {
              const Icon = item.icon;
              const active = isActive(item.href);
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className={`btn-press min-h-[48px] flex flex-col items-center justify-center gap-0.5 text-[11px] font-semibold ${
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
      </div>
    </div>
  );
}
