"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useTheme } from "next-themes";
import {
  useCallback,
  useEffect,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from "react";
import {
  Bell,
  Car,
  Compass,
  Home,
  LogIn,
  LogOut,
  Moon,
  PlusCircle,
  ShieldCheck,
  Sun,
  Ticket,
  User,
  X,
} from "lucide-react";
import { IncomingSosCallOverlay } from "@/components/sos/IncomingSosCallOverlay";
import { unlockAudio } from "@/lib/sosAudio";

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
  { href: "/offer", label: "Offer", icon: PlusCircle },
  { href: "/trips", label: "Trips", icon: Ticket },
  { href: "/profile", label: "Profile", icon: User },
] as const;

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "RM";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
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

  const fetchNotifications = useCallback(async () => {
    try {
      const res = await fetch("/api/notifications", { cache: "no-store" });
      if (res.ok) {
        const data = (await res.json()) as { notifications: NotificationItem[] };
        setNotifications(data.notifications ?? []);
      }
    } catch {
      // Ignore transient network errors
    }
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
    if (!user) return;
    let cancelled = false;
    async function initialLoad(): Promise<void> {
      try {
        const res = await fetch("/api/notifications", { cache: "no-store" });
        if (!cancelled && res.ok) {
          const data = (await res.json()) as { notifications: NotificationItem[] };
          setNotifications(data.notifications ?? []);
        }
      } catch {
        // Ignore
      }
    }
    void initialLoad();
    const interval = setInterval(() => {
      void fetchNotifications();
    }, 10000);
    return () => {
      cancelled = true;
      clearInterval(interval);
    };
  }, [user, fetchNotifications]);

  const activeNotifications = user ? notifications : [];
  const unreadCount = activeNotifications.filter((n) => !n.read).length;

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
    if (item.linkUrl) {
      router.push(item.linkUrl);
    }
  }

  async function handleLogout(): Promise<void> {
    await fetch("/api/auth/logout", { method: "POST" });
    setUser(null);
    setNotifications([]);
    router.push("/");
    router.refresh();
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

        {/* Compact Mobile Top App Bar (56px + safe area) */}
        <header className="sticky top-0 z-40 pt-safe border-b border-[var(--border-subtle)] bg-[var(--bg-canvas)]/90 backdrop-blur-md">
          <div className="flex h-14 items-center justify-between px-4">
            <div className="flex items-center gap-2 min-w-0">
              <Link
                href="/"
                className="btn-press flex items-center gap-2 font-extrabold tracking-tight text-base"
              >
                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-[var(--accent-signal)] text-white shadow-xs">
                  <Car className="h-4 w-4 stroke-[2.4]" />
                </span>
                <span className="tracking-[-0.03em]">RideMate</span>
              </Link>

              {user?.role === "ADMIN" && (
                <Link
                  href="/admin"
                  className={`btn-press inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-bold ${
                    isActive("/admin")
                      ? "bg-[var(--accent-signal)] text-white"
                      : "border border-[var(--accent-signal)]/30 bg-[var(--accent-signal)]/10 text-[var(--accent-signal)]"
                  }`}
                >
                  <ShieldCheck className="h-3 w-3" />
                  Admin
                </Link>
              )}
            </div>

            <div className="flex items-center gap-1.5">
              {user && (
                <button
                  type="button"
                  onClick={() => setBellOpen((o) => !o)}
                  aria-label="Notifications"
                  className="btn-press relative flex h-10 w-10 items-center justify-center rounded-full border border-[var(--border-subtle)] bg-[var(--bg-surface)] active:bg-[var(--bg-subtle)]"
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
                className="btn-press flex h-10 w-10 items-center justify-center rounded-full border border-[var(--border-subtle)] bg-[var(--bg-surface)] active:bg-[var(--bg-subtle)]"
              >
                {mounted && resolvedTheme === "dark" ? (
                  <Sun className="h-4 w-4 text-amber-400" />
                ) : (
                  <Moon className="h-4 w-4 text-[var(--text-ink)]" />
                )}
              </button>

              {user ? (
                <div className="flex items-center gap-1.5">
                  <Link
                    href="/profile"
                    aria-label="Open profile"
                    className={`btn-press flex h-10 items-center gap-1.5 rounded-full border pl-1 pr-2.5 text-xs font-semibold ${
                      isActive("/profile")
                        ? "border-[var(--accent-signal)] bg-[var(--accent-signal)]/10 text-[var(--text-ink)]"
                        : "border-[var(--border-subtle)] bg-[var(--bg-surface)]"
                    }`}
                  >
                    <span className="flex h-7 w-7 items-center justify-center rounded-full bg-[var(--text-ink)] text-[11px] font-bold text-[var(--bg-surface)]">
                      {getInitials(user.fullName)}
                    </span>
                  </Link>
                  <button
                    type="button"
                    onClick={() => void handleLogout()}
                    aria-label="Sign out"
                    title="Sign out"
                    className="btn-press flex h-10 w-10 items-center justify-center rounded-full border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-muted)] active:text-rose-600"
                  >
                    <LogOut className="h-4 w-4" />
                  </button>
                </div>
              ) : (
                <Link
                  href="/login"
                  className="btn-press inline-flex h-10 items-center gap-1.5 rounded-full bg-[var(--accent-signal)] px-3.5 text-xs font-bold text-white shadow-xs"
                >
                  <LogIn className="h-3.5 w-3.5" />
                  Sign in
                </Link>
              )}
            </div>
          </div>
        </header>

        {/* Notifications Mobile Slide-Up Sheet */}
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
                    All caught up. Ride alerts show up here.
                  </div>
                ) : (
                  activeNotifications.map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => void handleNotificationClick(item)}
                      className={`btn-press w-full min-h-[56px] text-left px-4 py-3.5 transition-colors ${
                        !item.read ? "bg-[var(--accent-signal)]/[0.06]" : ""
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <p className="text-sm font-bold text-[var(--text-ink)]">
                          {item.title}
                        </p>
                        {!item.read && (
                          <span className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-[var(--accent-signal)]" />
                        )}
                      </div>
                      <p className="mt-0.5 text-xs text-[var(--text-muted)] line-clamp-2">
                        {item.body}
                      </p>
                    </button>
                  ))
                )}
              </div>
            </div>
          </div>
        )}

        {/* Mobile Scroll Content */}
        <main className="flex-1 w-full px-4 py-4 pb-[calc(5.25rem+env(safe-area-inset-bottom,0px))]">
          {children}
        </main>

        {/* Persistent Thumb-Zone Bottom Tab Bar (Always Active Across Mobile & Desktop Frame) */}
        <nav
          aria-label="Primary app navigation"
          className="fixed bottom-0 inset-x-0 z-40 mx-auto w-full max-w-[430px] pb-safe border-t border-[var(--border-subtle)] bg-[var(--bg-surface)]/95 backdrop-blur-md min-[480px]:border-x"
        >
          <div className="grid grid-cols-5 h-16">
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
                    className={`flex h-7 w-11 items-center justify-center rounded-full transition-colors ${
                      active ? "pop-spring bg-[var(--accent-signal)]/12" : ""
                    }`}
                  >
                    <Icon className="h-[18px] w-[18px]" />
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
