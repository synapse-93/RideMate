"use client";

import { Bell, ShieldAlert, X } from "lucide-react";
import { formatRelativeTime } from "@/lib/format";

export interface NotificationItem {
  id: string;
  type: string;
  title: string;
  body: string;
  read: boolean;
  linkUrl: string | null;
  createdAt: string;
}

interface NotificationsDrawerProps {
  open: boolean;
  notifications: NotificationItem[];
  unreadCount: number;
  onClose: () => void;
  onMarkAllRead: () => void;
  onOpenPermissions: () => void;
  onSelectNotification: (item: NotificationItem) => void;
}

export function NotificationsDrawer({
  open,
  notifications,
  unreadCount,
  onClose,
  onMarkAllRead,
  onOpenPermissions,
  onSelectNotification,
}: NotificationsDrawerProps) {
  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Notifications"
      className="fixed inset-0 z-50 mx-auto flex w-full min-[520px]:max-w-[440px] flex-col justify-end bg-black/45"
    >
      <button
        type="button"
        aria-label="Close notifications"
        onClick={onClose}
        className="flex-1 w-full cursor-default"
      />
      <div className="sheet-enter flex max-h-[75dvh] flex-col rounded-t-[28px] border-t border-[var(--border-subtle)] bg-[var(--bg-surface)] pb-[env(safe-area-inset-bottom,0px)] shadow-sm">
        <div className="flex justify-center pt-3 pb-1">
          <span className="h-1 w-10 rounded-full bg-[var(--border-subtle)]" />
        </div>
        <div className="flex items-center justify-between border-b border-[var(--border-subtle)] px-5 py-3">
          <h2 className="text-[16px] font-bold tracking-[-0.01em] text-[var(--text-ink)]">
            Alerts &amp; Updates
          </h2>
          <div className="flex items-center gap-2">
            {unreadCount > 0 && (
              <button
                type="button"
                onClick={onMarkAllRead}
                className="min-h-[36px] px-2 text-xs font-semibold text-[var(--text-ink)] underline"
              >
                Mark all read
              </button>
            )}
            <button
              type="button"
              onClick={onOpenPermissions}
              className="min-h-[36px] rounded-full border border-[var(--border-subtle)] bg-[var(--bg-subtle)] px-3 text-[11px] font-semibold text-[var(--text-ink)]"
            >
              Permissions
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close"
              className="flex h-9 w-9 items-center justify-center rounded-full border border-[var(--border-subtle)] bg-[var(--bg-subtle)] text-[var(--text-ink)]"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        <div className="sheet-scroll divide-y divide-[var(--border-subtle)]">
          {notifications.length === 0 ? (
            <div className="px-6 py-12 text-center space-y-2">
              <Bell className="mx-auto h-6 w-6 text-[var(--text-muted)]" />
              <p className="text-sm font-semibold text-[var(--text-ink)]">
                All caught up
              </p>
              <p className="text-xs text-[var(--text-muted)]">
                Seat requests, chat replies, and SOS alerts appear here.
              </p>
            </div>
          ) : (
            notifications.map((item) => {
              const isSos = item.type === "SOS_ALERT";
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onSelectNotification(item)}
                  className={`btn-press flex w-full items-start gap-3 px-5 py-3.5 text-left transition-colors hover:bg-[var(--bg-subtle)] ${
                    !item.read ? "bg-[var(--bg-subtle)]/60" : ""
                  }`}
                >
                  <span
                    className={`mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-full ${
                      isSos
                        ? "bg-[var(--sos-red-soft)] text-[var(--sos-red-text)]"
                        : "border border-[var(--border-subtle)] bg-[var(--bg-subtle)] text-[var(--text-ink)]"
                    }`}
                  >
                    {isSos ? (
                      <ShieldAlert className="h-4 w-4" />
                    ) : (
                      <Bell className="h-4 w-4" />
                    )}
                  </span>
                  <div className="min-w-0 flex-1 space-y-0.5">
                    <div className="flex items-center justify-between gap-2">
                      <p className="truncate text-[13px] font-semibold text-[var(--text-ink)]">
                        {item.title}
                      </p>
                      <span className="shrink-0 font-mono text-[11px] text-[var(--text-muted)]">
                        {formatRelativeTime(item.createdAt)}
                      </span>
                    </div>
                    <p className="line-clamp-2 text-xs text-[var(--text-muted)]">
                      {item.body}
                    </p>
                  </div>
                  {!item.read && (
                    <span className="mt-2 h-2 w-2 shrink-0 rounded-full bg-[var(--primary)]" />
                  )}
                </button>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}
