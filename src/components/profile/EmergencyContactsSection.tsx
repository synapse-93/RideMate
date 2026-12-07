"use client";

import { useEffect, useState } from "react";
import {
  Bell,
  PhoneCall,
  Search,
  ShieldAlert,
  Trash2,
  UserPlus,
} from "lucide-react";
import type {
  ReverseTrustedItem,
  SearchStudentResult,
  TrustedContactItem,
} from "@/components/profile/types";
import { hapticImpact } from "@/lib/hapticsClient";
import type { PermissionStatusValue } from "@/lib/notificationsClient";

interface EmergencyContactsSectionProps {
  trustedContacts: TrustedContactItem[];
  trustedBy: ReverseTrustedItem[];
  onContactsChange: (next: TrustedContactItem[]) => void;
  locPerm: PermissionStatusValue;
  notifPerm: PermissionStatusValue;
  emergencyContactName: string;
  emergencyContactPhone: string;
  onEmergencyNameChange: (v: string) => void;
  onEmergencyPhoneChange: (v: string) => void;
}

export function EmergencyContactsSection({
  trustedContacts,
  trustedBy,
  onContactsChange,
  locPerm,
  notifPerm,
  emergencyContactName,
  emergencyContactPhone,
  onEmergencyNameChange,
  onEmergencyPhoneChange,
}: EmergencyContactsSectionProps) {
  const [contactSearch, setContactSearch] = useState("");
  const [searchResults, setSearchResults] = useState<SearchStudentResult[]>([]);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [testingCall, setTestingCall] = useState(false);

  const cleanedQuery = contactSearch.trim().replace(/^@+/, "");

  useEffect(() => {
    if (cleanedQuery.length < 1) return;
    let cancelled = false;
    const timer = setTimeout(async () => {
      try {
        const res = await fetch(
          `/api/users/search?q=${encodeURIComponent(cleanedQuery)}`,
          { cache: "no-store" }
        );
        if (!cancelled && res.ok) {
          const data = (await res.json()) as { users?: SearchStudentResult[] };
          setSearchResults(data.users ?? []);
        }
      } catch {
        // Ignore transient search failures
      }
    }, 260);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [cleanedQuery]);

  const visibleResults = cleanedQuery.length >= 1 ? searchResults : [];

  async function handleAdd(targetUsername: string): Promise<void> {
    setBusy(true);
    setFeedback(null);
    void hapticImpact("light");
    try {
      const res = await fetch("/api/contacts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ username: targetUsername }),
      });
      const data = (await res.json()) as {
        contact?: TrustedContactItem;
        error?: string;
      };
      if (!res.ok || !data.contact) {
        setFeedback(data.error ?? "Could not add contact.");
        return;
      }
      onContactsChange([...trustedContacts, data.contact]);
      setContactSearch("");
      setSearchResults([]);
      setFeedback(
        `Added @${data.contact.contactUser.username ?? targetUsername} to your SOS circle.`
      );
    } finally {
      setBusy(false);
    }
  }

  async function handleRemove(contactId: string): Promise<void> {
    setBusy(true);
    setFeedback(null);
    try {
      const res = await fetch(
        `/api/contacts?id=${encodeURIComponent(contactId)}`,
        { method: "DELETE" }
      );
      if (res.ok) {
        onContactsChange(trustedContacts.filter((c) => c.id !== contactId));
      }
    } finally {
      setBusy(false);
    }
  }

  async function handleTestSosCall(): Promise<void> {
    setTestingCall(true);
    void hapticImpact("medium");
    try {
      const res = await fetch("/api/sos/test-ring", { method: "POST" });
      if (res.ok) {
        const data = (await res.json()) as { testAlert?: unknown };
        if (data.testAlert) {
          window.dispatchEvent(
            new CustomEvent("ridemate:test-sos-call", {
              detail: data.testAlert,
            })
          );
        }
      }
    } finally {
      setTestingCall(false);
    }
  }

  return (
    <div id="sos-circle" className="space-y-4">
      {/* Device Alert Readiness + Test SOS Call */}
      <div className="space-y-3 rounded-[16px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Bell className="h-4 w-4 text-[var(--primary)]" />
            <h2 className="text-[14px] font-bold text-[var(--text-ink)]">
              SOS Call &amp; Permissions
            </h2>
          </div>
          <span className="rounded-full border border-[var(--border-subtle)] bg-[var(--bg-subtle)] px-2.5 py-0.5 text-[10px] font-semibold text-[var(--text-muted)]">
            Demo Simulation
          </span>
        </div>

        <div className="grid grid-cols-2 gap-2 text-xs">
          <div className="rounded-[12px] bg-[var(--bg-subtle)] px-3 py-2">
            <span className="text-[11px] text-[var(--text-muted)]">GPS</span>
            <p className="flex items-center gap-1.5 font-semibold capitalize text-[var(--text-ink)]">
              <span
                className={`h-1.5 w-1.5 rounded-full ${
                  locPerm === "granted"
                    ? "bg-[var(--status-green)]"
                    : "bg-[var(--text-muted)]"
                }`}
              />
              {locPerm}
            </p>
          </div>
          <div className="rounded-[12px] bg-[var(--bg-subtle)] px-3 py-2">
            <span className="text-[11px] text-[var(--text-muted)]">
              Push Alerts
            </span>
            <p className="flex items-center gap-1.5 font-semibold capitalize text-[var(--text-ink)]">
              <span
                className={`h-1.5 w-1.5 rounded-full ${
                  notifPerm === "granted"
                    ? "bg-[var(--status-green)]"
                    : "bg-[var(--text-muted)]"
                }`}
              />
              {notifPerm}
            </p>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() =>
              window.dispatchEvent(new Event("ridemate:open-permissions"))
            }
            className="btn-press min-h-[44px] rounded-full border border-[var(--border-subtle)] bg-[var(--bg-subtle)] text-xs font-semibold text-[var(--text-ink)]"
          >
            Permissions
          </button>
          <button
            type="button"
            disabled={testingCall}
            onClick={() => void handleTestSosCall()}
            className="btn-press inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-full bg-[var(--sos-red)] text-xs font-semibold text-[var(--on-sos)] disabled:opacity-60"
          >
            <PhoneCall className="h-3.5 w-3.5" />
            {testingCall ? "Ringing…" : "Test SOS Call"}
          </button>
        </div>
      </div>

      {/* Trusted @username Circle */}
      <div className="space-y-3 rounded-[16px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4">
        <div className="flex items-center gap-2">
          <ShieldAlert className="h-4 w-4 text-[var(--sos-red-text)]" />
          <h2 className="text-[14px] font-bold text-[var(--text-ink)]">
            Emergency @username Circle
          </h2>
        </div>

        <div className="relative">
          <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--text-muted)]" />
          <input
            type="text"
            value={contactSearch}
            onChange={(e) => setContactSearch(e.target.value)}
            placeholder="Search peer by @username…"
            className="min-h-[44px] w-full rounded-full border border-[var(--border-subtle)] bg-[var(--bg-subtle)] pl-10 pr-3.5 text-base text-[var(--text-ink)]"
          />
        </div>

        {visibleResults.length > 0 && (
          <div className="divide-y divide-[var(--border-subtle)] rounded-[12px] border border-[var(--border-subtle)] bg-[var(--bg-subtle)]">
            {visibleResults.map((u) => (
              <div
                key={u.id}
                className="flex items-center justify-between gap-2 px-3 py-2.5"
              >
                <div className="min-w-0">
                  <p className="flex items-center gap-1.5 truncate text-xs font-semibold text-[var(--text-ink)]">
                    {u.fullName}
                    {u.idVerificationStatus === "APPROVED" && (
                      <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-[var(--status-green)]" />
                    )}
                  </p>
                  {u.username && (
                    <p className="font-mono text-[11px] text-[var(--text-muted)]">
                      @{u.username}
                    </p>
                  )}
                </div>
                {u.username && (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void handleAdd(u.username!)}
                    className="btn-press inline-flex min-h-[36px] shrink-0 items-center gap-1 rounded-full bg-[var(--primary)] px-3 text-xs font-semibold text-[var(--on-primary)]"
                  >
                    <UserPlus className="h-3.5 w-3.5" />
                    Add
                  </button>
                )}
              </div>
            ))}
          </div>
        )}

        {feedback && (
          <p className="text-xs font-semibold text-[var(--text-ink)]">
            {feedback}
          </p>
        )}

        {trustedContacts.length === 0 ? (
          <p className="text-xs text-[var(--text-muted)]">
            Add classmates by @username so Hold-to-SOS rings their phone with
            your live GPS pin.
          </p>
        ) : (
          <div className="space-y-2">
            {trustedContacts.map((c) => (
              <div
                key={c.id}
                className="flex items-center justify-between gap-2 rounded-[12px] border border-[var(--border-subtle)] bg-[var(--bg-subtle)] px-3 py-2.5"
              >
                <div className="min-w-0">
                  <p className="truncate text-[13px] font-semibold text-[var(--text-ink)]">
                    {c.contactUser.fullName}
                  </p>
                  <p className="font-mono text-[11px] text-[var(--text-muted)]">
                    @{c.contactUser.username ?? "peer"}
                  </p>
                </div>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void handleRemove(c.id)}
                  aria-label={`Remove ${c.contactUser.fullName}`}
                  className="btn-press flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-[var(--sos-red-text)] hover:bg-[var(--sos-red-soft)]"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            ))}
          </div>
        )}

        {trustedBy.length > 0 && (
          <p className="text-[11px] text-[var(--text-muted)]">
            You receive SOS calls for:{" "}
            <strong className="text-[var(--text-ink)]">
              {trustedBy
                .map((r) => `@${r.user.username ?? r.user.fullName}`)
                .join(", ")}
            </strong>
          </p>
        )}
      </div>

      {/* Backup Emergency Phone */}
      <div className="space-y-2.5 rounded-[16px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4">
        <p className="text-[13px] font-semibold text-[var(--text-ink)]">
          Backup Family / Guardian Contact
        </p>
        <input
          type="text"
          value={emergencyContactName}
          onChange={(e) => onEmergencyNameChange(e.target.value)}
          placeholder="Contact name (e.g., Mom)"
          className="min-h-[44px] w-full rounded-[12px] border border-[var(--border-subtle)] bg-[var(--bg-subtle)] px-3 text-base text-[var(--text-ink)]"
        />
        <input
          type="tel"
          value={emergencyContactPhone}
          onChange={(e) => onEmergencyPhoneChange(e.target.value)}
          placeholder="Phone number"
          className="min-h-[44px] w-full rounded-[12px] border border-[var(--border-subtle)] bg-[var(--bg-subtle)] px-3 text-base text-[var(--text-ink)]"
        />
      </div>
    </div>
  );
}
