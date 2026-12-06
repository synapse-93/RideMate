---
world: wayfinding-cartography-signage-midnight-transit-diagram
seed: 523b6fb8123d4244
---

# RideMate Design System — Midnight Transit

## Color Tokens

| Role | Light Mode | Dark Mode | CSS Variable |
| --- | --- | --- | --- |
| Canvas | `#F8FAFC` (Porcelain White) | `#0B1220` (Deep Midnight Navy) | `--bg-canvas` |
| Surface | `#FFFFFF` | `#111A2E` (Midnight Enamel) | `--bg-surface` |
| Subtle Control Well | `#F1F5F9` | `#18233C` | `--bg-subtle` |
| Border Hairline | `#E2E8F0` | `#24324F` | `--border-subtle` |
| Primary Ink | `#0B1220` | `#F8FAFC` | `--text-ink` |
| Secondary Muted Ink | `#475569` | `#94A3B8` | `--text-muted` |
| Primary Route & CTA | `#2563EB` (Electric Cobalt) | `#3B82F6` (Luminous Cobalt) | `--accent-signal` |
| Primary Hover/Active | `#1D4ED8` | `#2563EB` | `--accent-signal-hover` |
| Verified Student / Pickup | `#059669` (Emerald) | `#10B981` | `--verified-green` |
| Emergency SOS | `#DC2626` (Crimson) | `#EF4444` | Tailwind `rose-600` |

## Typography

- **UI Sans:** `Manrope` (`--font-sans-ui`, weights 400–800) — clean transit signage legibility on mobile.
- **Data / Monospace:** `JetBrains Mono` (`--font-jetbrains`, tabular numerals for `₹` fares, `km`, boarding PINs, and `@username` handles).
- **Input Floor:** Minimum `16px` (`text-base`) on all `<input>`, `<select>`, and `<textarea>` elements to prevent mobile auto-zoom.

## Brand Mark

- **Split-Route Pin Monogram** ([RideMateLogo.tsx](file:///c:/Users/adise/Documents/DTL_project/src/components/brand/RideMateLogo.tsx)): Geometric `R` formed by a continuous transit curve connecting an Emerald origin pin and an Electric Cobalt destination branch on a Midnight Navy gradient squircle. Shared identically across web favicon (`src/app/icon.svg`), PWA icons (`public/icons/icon-*.svg`), and Android adaptive launcher (`ic_launcher_ridemate_foreground.xml`).

## Spatial & Component Grammar

- **Phone Frame:** Strict `max-w-[430px]` mobile-first canvas with `env(safe-area-inset-*)` padding and 44px+ touch targets.
- **Map Screens (`/`, `/offer`, `/rides/[id]`):** Full-bleed MapLibre GL vector map (OpenFreeMap `liberty` light / `dark` dark with automatic OSM raster fallback), max 2 floating top controls, 1 Recenter-to-GPS FAB, and a 2-detent draggable `BottomSheet` with bottom-sheet-aware `fitBounds` padding.
- **Pin Grammar:** Emerald circular dot = origin/start; Midnight rounded square with Cobalt core = destination; Electric Cobalt 4.5px cased line = road route.
- **Ride Cards:** Strictly 3 scannable lines (Driver + Verified + `₹/seat`, Route + Time/`km`, Seats + Vehicle + Women-only).
