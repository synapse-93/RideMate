"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTheme } from "next-themes";
import {
  useEffect,
  useRef,
  useState,
  type ChangeEvent,
  type FormEvent,
} from "react";
import {
  Car,
  ImagePlus,
  LogOut,
  Moon,
  Save,
  ShieldAlert,
  Sun,
  User,
} from "lucide-react";
import { EmergencyContactsSection } from "@/components/profile/EmergencyContactsSection";
import type {
  ProfileUser,
  ReverseTrustedItem,
  TrustedContactItem,
} from "@/components/profile/types";
import { getInitials } from "@/lib/format";
import { hapticImpact, hapticNotify } from "@/lib/hapticsClient";
import {
  getLocationPermissionState,
  getNotificationPermissionState,
  type PermissionStatusValue,
} from "@/lib/notificationsClient";
import { invalidateCurrentUserCache } from "@/lib/useCurrentUser";

export function ProfileWorkspace() {
  const router = useRouter();
  const { resolvedTheme, setTheme } = useTheme();
  const [tab, setTab] = useState<"ACCOUNT" | "SAFETY" | "VEHICLE">("ACCOUNT");
  const [user, setUser] = useState<ProfileUser | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const [fullName, setFullName] = useState("");
  const [username, setUsername] = useState("");
  const [collegeIdNumber, setCollegeIdNumber] = useState("");
  const [phone, setPhone] = useState("");
  const [showPhonePrivacy, setShowPhonePrivacy] = useState(false);
  const [vehicleType, setVehicleType] = useState<
    "TWO_WHEELER" | "CAR" | "NONE"
  >("NONE");
  const [vehicleModel, setVehicleModel] = useState("");
  const [vehiclePlate, setVehiclePlate] = useState("");
  const [emergencyContactName, setEmergencyContactName] = useState("");
  const [emergencyContactPhone, setEmergencyContactPhone] = useState("");

  const [trustedContacts, setTrustedContacts] = useState<TrustedContactItem[]>(
    []
  );
  const [trustedBy, setTrustedBy] = useState<ReverseTrustedItem[]>([]);
  const [locPerm, setLocPerm] = useState<PermissionStatusValue>("prompt");
  const [notifPerm, setNotifPerm] = useState<PermissionStatusValue>("prompt");

  const [pendingIdUpload, setPendingIdUpload] = useState<string | null>(null);
  const [selectedFileMeta, setSelectedFileMeta] = useState<{
    name: string;
    sizeKb: number;
  } | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    let cancelled = false;
    async function load(): Promise<void> {
      try {
        const [res, contactsRes, locState, notifState] = await Promise.all([
          fetch("/api/profile", { cache: "no-store" }),
          fetch("/api/contacts", { cache: "no-store" }),
          getLocationPermissionState(),
          getNotificationPermissionState(),
        ]);
        if (cancelled) return;
        if (
          typeof window !== "undefined" &&
          window.location.hash === "#sos-circle"
        ) {
          setTab("SAFETY");
        }
        setLocPerm(locState);
        setNotifPerm(notifState);

        if (!res.ok) {
          setError("Sign in to manage your campus account.");
          return;
        }
        const data = (await res.json()) as { user: ProfileUser };
        const u = data.user;
        setUser(u);
        setFullName(u.fullName);
        setUsername(u.username ?? "");
        setCollegeIdNumber(u.collegeIdNumber ?? "");
        setPhone(u.phone ?? "");
        setShowPhonePrivacy(u.showPhonePrivacy);
        setVehicleType(u.vehicleType);
        setVehicleModel(u.vehicleModel ?? "");
        setVehiclePlate(u.vehiclePlate ?? "");
        setEmergencyContactName(u.emergencyContactName ?? "");
        setEmergencyContactPhone(u.emergencyContactPhone ?? "");

        if (contactsRes.ok) {
          const cData = (await contactsRes.json()) as {
            contacts?: TrustedContactItem[];
            trustedBy?: ReverseTrustedItem[];
          };
          setTrustedContacts(cData.contacts ?? []);
          setTrustedBy(cData.trustedBy ?? []);
        }
      } catch {
        if (!cancelled) setError("Could not load profile.");
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    void load();
    return () => {
      cancelled = true;
    };
  }, []);

  function handleIdFileChange(e: ChangeEvent<HTMLInputElement>): void {
    const file = e.target.files?.[0];
    if (!file) return;
    const allowedTypes = ["image/png", "image/jpeg", "image/webp"];
    if (!allowedTypes.includes(file.type)) {
      setError("Choose a PNG, JPEG, or WebP photo of your College ID.");
      return;
    }
    if (file.size > 500 * 1024) {
      setError("ID image must be 500 KB or smaller.");
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") {
        setPendingIdUpload(reader.result);
        setSelectedFileMeta({
          name: file.name,
          sizeKb: Math.max(1, Math.round(file.size / 1024)),
        });
        setError(null);
      }
    };
    reader.readAsDataURL(file);
  }

  async function handleSave(e: FormEvent): Promise<void> {
    e.preventDefault();
    setSaving(true);
    setMessage(null);
    setError(null);

    try {
      const res = await fetch("/api/profile", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          fullName,
          ...(username.trim() ? { username: username.trim() } : {}),
          collegeIdNumber: collegeIdNumber || null,
          phone: phone || null,
          showPhonePrivacy,
          vehicleType,
          vehicleModel: vehicleModel || null,
          vehiclePlate: vehiclePlate || null,
          emergencyContactName: emergencyContactName || null,
          emergencyContactPhone: emergencyContactPhone || null,
          ...(pendingIdUpload ? { idCardUrl: pendingIdUpload } : {}),
        }),
      });
      const data = (await res.json()) as { user?: ProfileUser; error?: string };
      if (!res.ok || !data.user) {
        setError(data.error ?? "Failed to update profile.");
        void hapticNotify("error");
        return;
      }
      setUser(data.user);
      setPendingIdUpload(null);
      setSelectedFileMeta(null);
      invalidateCurrentUserCache();
      void hapticNotify("success");
      setMessage(
        pendingIdUpload
          ? "Saved & submitted College ID for verification."
          : "Profile updated."
      );
    } catch {
      setError("Network error while saving profile.");
    } finally {
      setSaving(false);
    }
  }

  async function handleLogout(): Promise<void> {
    void hapticImpact("light");
    await fetch("/api/auth/logout", { method: "POST", credentials: "include" });
    invalidateCurrentUserCache();
    router.push("/");
    router.refresh();
  }

  if (loading) {
    return (
      <div className="space-y-3">
        <div className="h-24 animate-pulse rounded-[16px] bg-[var(--bg-surface)]" />
        <div className="h-56 animate-pulse rounded-[16px] bg-[var(--bg-surface)]" />
      </div>
    );
  }

  if (!user) {
    return (
      <div className="space-y-3 rounded-[16px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-8 text-center">
        <p className="text-sm font-semibold text-[var(--text-ink)]">
          {error ?? "Not signed in."}
        </p>
        <Link
          href="/login?next=/profile"
          className="btn-press inline-flex min-h-[44px] items-center justify-center rounded-full bg-[var(--primary)] px-6 text-xs font-semibold text-[var(--on-primary)]"
        >
          Sign in to continue
        </Link>
      </div>
    );
  }

  const previewImage = pendingIdUpload ?? user.idCardUrl;

  return (
    <div className="space-y-4">
      {/* Compact Monochrome Account Card */}
      <div className="flex items-center justify-between gap-3 rounded-[16px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4">
        <div className="flex min-w-0 items-center gap-3">
          <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-[var(--primary)] text-[15px] font-bold text-[var(--on-primary)]">
            {getInitials(user.fullName)}
          </div>
          <div className="min-w-0 space-y-0.5">
            <div className="flex items-center gap-2">
              <h1 className="truncate text-[16px] font-bold tracking-[-0.01em] text-[var(--text-ink)]">
                {user.fullName}
              </h1>
              {(user.rvceVerified || user.idVerificationStatus === "APPROVED") && (
                <span className="inline-flex shrink-0 items-center gap-1 rounded-full border border-[var(--border-subtle)] bg-[var(--bg-subtle)] px-2 py-0.5 text-[10px] font-semibold text-[var(--text-ink)]">
                  <span className="h-1.5 w-1.5 rounded-full bg-[var(--status-green)]" />
                  {user.rvceVerified ? "RVCE Verified" : "Verified"}
                </span>
              )}
            </div>
            <p className="flex items-center gap-1.5 truncate text-xs text-[var(--text-muted)]">
              <span className="font-mono">@{user.username ?? "student"}</span>
              <span>·</span>
              <span className="font-mono tabular-nums">
                ★ {user.totalRatings > 0 ? user.avgRating.toFixed(1) : "New"}
              </span>
            </p>
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-1.5">
          <button
            type="button"
            onClick={() =>
              setTheme(resolvedTheme === "dark" ? "light" : "dark")
            }
            aria-label="Toggle theme"
            className="btn-press flex h-10 w-10 items-center justify-center rounded-full border border-[var(--border-subtle)] bg-[var(--bg-subtle)] text-[var(--text-ink)]"
          >
            {resolvedTheme === "dark" ? (
              <Sun className="h-4 w-4" />
            ) : (
              <Moon className="h-4 w-4" />
            )}
          </button>
          <button
            type="button"
            onClick={() => void handleLogout()}
            aria-label="Sign out"
            className="btn-press flex h-10 w-10 items-center justify-center rounded-full border border-[var(--border-subtle)] bg-[var(--bg-subtle)] text-[var(--sos-red-text)]"
          >
            <LogOut className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* Monochrome Pill Segmented Tabs */}
      <div className="grid grid-cols-3 gap-1 rounded-full border border-[var(--border-subtle)] bg-[var(--bg-subtle)] p-1">
        {(
          [
            { id: "ACCOUNT", label: "Identity", icon: User },
            { id: "SAFETY", label: "SOS Circle", icon: ShieldAlert },
            { id: "VEHICLE", label: "Vehicle", icon: Car },
          ] as const
        ).map((item) => {
          const Icon = item.icon;
          const active = tab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                void hapticImpact("light");
                setTab(item.id);
              }}
              className={`flex min-h-[42px] items-center justify-center gap-1.5 rounded-full text-[12px] font-semibold transition-colors ${
                active
                  ? "bg-[var(--primary)] text-[var(--on-primary)]"
                  : "text-[var(--text-muted)] hover:text-[var(--text-ink)]"
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
              {item.label}
            </button>
          );
        })}
      </div>

      {message && (
        <div className="flex items-center gap-2 rounded-[12px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3.5 py-2.5 text-xs font-semibold text-[var(--text-ink)]">
          <span className="h-2 w-2 rounded-full bg-[var(--status-green)] shrink-0" />
          {message}
        </div>
      )}
      {error && (
        <div className="rounded-[12px] border border-[var(--sos-red)]/35 bg-[var(--sos-red-soft)] px-3.5 py-2.5 text-xs font-semibold text-[var(--sos-red-text)]">
          {error}
        </div>
      )}

      <form onSubmit={handleSave} className="space-y-4">
        {tab === "ACCOUNT" && (
          <div className="space-y-3 rounded-[16px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4">
            <div className="space-y-1">
              <label className="text-[12px] font-semibold text-[var(--text-muted)]">
                Full name
              </label>
              <input
                type="text"
                required
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                className="min-h-[44px] w-full rounded-[12px] border border-[var(--border-subtle)] bg-[var(--bg-subtle)] px-3 text-base text-[var(--text-ink)]"
              />
            </div>

            <div className="space-y-1">
              <label className="text-[12px] font-semibold text-[var(--text-muted)]">
                Peer @username (for SOS alerts)
              </label>
              <input
                type="text"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder="e.g. aarav_rvce"
                className="min-h-[44px] w-full rounded-[12px] border border-[var(--border-subtle)] bg-[var(--bg-subtle)] px-3 font-mono text-base text-[var(--text-ink)]"
              />
            </div>

            <div className="space-y-1">
              <label className="text-[12px] font-semibold text-[var(--text-muted)]">
                College ID / USN
              </label>
              <input
                type="text"
                value={collegeIdNumber}
                onChange={(e) => setCollegeIdNumber(e.target.value)}
                placeholder="e.g. 1RV23CS042"
                className="min-h-[44px] w-full rounded-[12px] border border-[var(--border-subtle)] bg-[var(--bg-subtle)] px-3 font-mono text-base text-[var(--text-ink)]"
              />
            </div>

            <div className="space-y-1">
              <label className="text-[12px] font-semibold text-[var(--text-muted)]">
                Phone number
              </label>
              <input
                type="tel"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="+91 98xxxxxxxx"
                className="min-h-[44px] w-full rounded-[12px] border border-[var(--border-subtle)] bg-[var(--bg-subtle)] px-3 text-base text-[var(--text-ink)]"
              />
              <label className="flex min-h-[44px] cursor-pointer items-center justify-between pt-1 text-[12px] text-[var(--text-muted)]">
                <span>Share phone with accepted co-riders</span>
                <input
                  type="checkbox"
                  checked={showPhonePrivacy}
                  onChange={(e) => setShowPhonePrivacy(e.target.checked)}
                  className="h-5 w-5 accent-[var(--primary)]"
                />
              </label>
            </div>

            {/* EROFS-safe Base64 College ID Verification Upload */}
            <div className="space-y-2 border-t border-[var(--border-subtle)] pt-3">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-[var(--text-ink)]">
                  College ID Card
                </span>
                <span className="font-mono text-[11px] font-semibold uppercase text-[var(--text-muted)]">
                  {user.rvceVerified
                    ? "RVCE VERIFIED"
                    : user.idVerificationStatus}
                </span>
              </div>
              {user.rvceVerified && (
                <p className="text-[11px] text-[var(--text-muted)]">
                  Automatically verified via your{" "}
                  <span className="font-mono">@rvce.edu.in</span> email address.
                </p>
              )}
              <input
                ref={fileInputRef}
                type="file"
                accept="image/png,image/jpeg,image/webp"
                onChange={handleIdFileChange}
                className="hidden"
              />
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="btn-press flex min-h-[46px] w-full items-center justify-center gap-2 rounded-[12px] border border-dashed border-[var(--border-subtle)] bg-[var(--bg-subtle)] text-xs font-semibold text-[var(--text-ink)]"
              >
                <ImagePlus className="h-4 w-4 text-[var(--primary)]" />
                {selectedFileMeta
                  ? `${selectedFileMeta.name} (${selectedFileMeta.sizeKb} KB)`
                  : "Upload College ID Photo (≤ 500 KB)"}
              </button>
              {previewImage && (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={previewImage}
                  alt="Uploaded College ID preview"
                  className="h-32 w-full rounded-[12px] border border-[var(--border-subtle)] object-cover"
                />
              )}
            </div>
          </div>
        )}

        {tab === "SAFETY" && (
          <EmergencyContactsSection
            trustedContacts={trustedContacts}
            trustedBy={trustedBy}
            onContactsChange={setTrustedContacts}
            locPerm={locPerm}
            notifPerm={notifPerm}
            emergencyContactName={emergencyContactName}
            emergencyContactPhone={emergencyContactPhone}
            onEmergencyNameChange={setEmergencyContactName}
            onEmergencyPhoneChange={setEmergencyContactPhone}
          />
        )}

        {tab === "VEHICLE" && (
          <div className="space-y-3 rounded-[16px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4">
            <div className="grid grid-cols-3 gap-2">
              {(
                [
                  { id: "NONE", label: "Rider only" },
                  { id: "TWO_WHEELER", label: "2-Wheeler" },
                  { id: "CAR", label: "Car" },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setVehicleType(opt.id)}
                  className={`min-h-[44px] rounded-full text-xs font-semibold ${
                    vehicleType === opt.id
                      ? "bg-[var(--primary)] text-[var(--on-primary)]"
                      : "border border-[var(--border-subtle)] bg-[var(--bg-subtle)] text-[var(--text-ink)]"
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            {vehicleType !== "NONE" && (
              <>
                <input
                  type="text"
                  value={vehicleModel}
                  onChange={(e) => setVehicleModel(e.target.value)}
                  placeholder="Model (e.g., Honda Activa 6G / Swift)"
                  className="min-h-[44px] w-full rounded-[12px] border border-[var(--border-subtle)] bg-[var(--bg-subtle)] px-3 text-base text-[var(--text-ink)]"
                />
                <input
                  type="text"
                  value={vehiclePlate}
                  onChange={(e) => setVehiclePlate(e.target.value.toUpperCase())}
                  placeholder="Plate (e.g., KA 05 MN 4182)"
                  className="min-h-[44px] w-full rounded-[12px] border border-[var(--border-subtle)] bg-[var(--bg-subtle)] px-3 font-mono text-base text-[var(--text-ink)]"
                />
              </>
            )}
          </div>
        )}

        <button
          type="submit"
          disabled={saving}
          className="btn-press flex min-h-[48px] w-full items-center justify-center gap-2 rounded-full bg-[var(--primary)] text-[14px] font-semibold text-[var(--on-primary)] hover:opacity-90 disabled:opacity-60"
        >
          <Save className="h-4 w-4" />
          {saving ? "Saving…" : "Save Changes"}
        </button>
      </form>
    </div>
  );
}
