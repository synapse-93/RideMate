import type { LatLng } from "./geo";

export function shortPlace(label: string): string {
  const first = label.split(",")[0]?.trim();
  return first || label;
}

export function getInitials(name: string, fallback = "RM"): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return fallback;
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

export function formatFallbackPin(coords: LatLng): string {
  const latDir = coords.lat >= 0 ? "N" : "S";
  const lngDir = coords.lng >= 0 ? "E" : "W";
  return `Custom Pin (${Math.abs(coords.lat).toFixed(2)}°${latDir}, ${Math.abs(
    coords.lng
  ).toFixed(2)}°${lngDir})`;
}

export function formatRelativeTime(iso: string): string {
  const diffSec = Math.max(
    0,
    Math.floor((Date.now() - new Date(iso).getTime()) / 1000)
  );
  if (diffSec < 45) return "just now";
  const mins = Math.floor(diffSec / 60);
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  return new Date(iso).toLocaleDateString("en-IN", {
    day: "numeric",
    month: "short",
  });
}

/**
 * Deterministic 4-digit Rapido/Uber-style boarding PIN derived from an ID.
 */
export function deriveBoardingPin(seedId: string): string {
  let hash = 2166136261;
  for (let i = 0; i < seedId.length; i++) {
    hash ^= seedId.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  const code = 1000 + (Math.abs(hash) % 9000);
  return String(code);
}

export function getBengaluruGreeting(date = new Date()): {
  headline: string;
  subline: string;
} {
  const hour = date.getHours();
  if (hour >= 5 && hour < 12) {
    return {
      headline: "Morning lecture rush?",
      subline: "Catch a verified student seat before Bengaluru traffic peaks.",
    };
  }
  if (hour >= 12 && hour < 17) {
    return {
      headline: "Midday campus hop.",
      subline: "Split fuel directly with verified students heading your way.",
    };
  }
  if (hour >= 17 && hour < 21) {
    return {
      headline: "Evening ride home.",
      subline: "Skip surge auto fares — ride with classmates from your gate.",
    };
  }
  return {
    headline: "Late commute safely.",
    subline: "Verified campus peers, live route tracking, and 2s Hold SOS.",
  };
}
