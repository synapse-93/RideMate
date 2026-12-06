# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

Verified Bengaluru college students commuting between campuses, PGs/hostels, and metro hubs (acting as either peer riders looking for affordable shared seats or student vehicle owners splitting fuel costs). Campus admin reviewers also access `/admin` to verify uploaded student IDs and review safety reports.

## Product Purpose

RideMate makes peer-to-peer student carpooling safe, predictable, and affordable — splitting real fuel costs (`₹/seat`, zero surge) among verified peers along Bengaluru campus corridors while giving riders and their trusted emergency contacts reliable live-trip coordination and WhatsApp-style SOS alerts.

## Positioning

Unlike commercial cab or bike-taxi aggregators (Uber, Rapido) that charge dynamic fares for strangers, RideMate is a closed-trust campus peer network: verified college IDs, server-enforced Women-Only rides, transparent per-seat fuel-split estimates, and peer-username emergency SOS alerting — built end-to-end with zero paid third-party APIs.

## Operating Context

- Shipped as a mobile-first Next.js 16 web PWA wrapped inside a Capacitor 9 Android APK (`in.ridemate.campus`, built via GitHub Actions).
- Used on phones one-handed during hurried morning/evening commutes in bright outdoor sun or dim evening streets, often on intermittent mobile data.
- Closed-app emergency safety requires native Android FCM background push with lockscreen/full-screen SOS alerting, plus graceful web/PWA fallback.
- Evaluators and student testers sign in via demo/student accounts and test GPS pickup, booking, ride chat, SOS calls, and trusted-contact alerts on real Android phones.

## Capabilities and Constraints

- **Metric & INR only:** Distances in `km`, speeds in `km/h`, fares in `INR` (`₹`).
- **Zero paid APIs:** OpenFreeMap vector tiles (MapLibre GL, OSM data), Nominatim geocoding (forward & `/api/geocode/reverse` with Bengaluru campus presets fallback), public OSRM routing with Haversine fallback, VAPID Web Push, and free-tier FCM HTTP v1. Never Google Maps, Mapbox, Twilio, Pusher, Clerk, or Stripe.
- **Database & Security Invariants:** Prisma 7 (`prisma@7` + `@prisma/adapter-pg` + PostgreSQL), Zod validation on every API route, HttpOnly `jose` JWT auth + `bcryptjs`, server-side Women-Only visibility & booking enforcement, atomic `prisma.$transaction(...)` seat accounting, and EROFS-safe base64 uploads (zero `fs.writeFile` in `src/app/api/**`).
- **Demo Simulation Disclosure:** Simulated Live GPS tracking, Simulated SOS test calls, and Simulated Payment Settlement MUST always display a clear `"Demo Simulation"` badge.
- **Graceful Native Degradation:** Web builds and Android CI (`./gradlew assembleDebug`) must pass cleanly even when optional Firebase credentials (`google-services.json`, `FIREBASE_SERVICE_ACCOUNT_JSON`) are not yet provisioned.

## Brand Commitments

- Brand name: **RideMate** (Bengaluru student campus carpooling).
- Visual identity: **Midnight Transit** — Porcelain White (`#F8FAFC`) / Deep Midnight Navy (`#0B1220`) paired with Electric Cobalt (`#2563EB`) routes and Emerald (`#10B981`) verified trust signals.
- Logo: Custom **Split-Route Pin Monogram** (`src/components/brand/RideMateLogo.tsx`, PWA SVG icons, and Android adaptive launcher vector).
- Voice: Plain, everyday student language — zero clutter, zero marketing fluff, clear labels on every button.

## Evidence on Hand

- Seeded Bengaluru campus corridors, presets (`src/lib/presets.ts`), and demo student/admin accounts in `prisma/seed.ts`.
- Working backend REST APIs under `src/app/api/**` and unit tests under `src/lib/__tests__/**`.
- Do not fabricate external press logos, fake student testimonials, or fake live driver counts.

## Product Principles

1. **Map-first spatial clarity:** On map routes (`/`, `/offer`, `/rides/[id]`), the live map owns the viewport behind a 2-detent draggable bottom sheet and at most two floating top controls.
2. **One-tap GPS before typing:** Default pickup to the student's live location ("Use my current location") with fast Bengaluru campus/metro presets as backup.
3. **Trust before price:** Lead every ride card with student identity, verified college status, women-only safety signal, and transparent `₹/seat` fuel split in at most three scannable lines.
4. **Real safety, honest simulation:** Real closed-app FCM/Web Push and username-based SOS alerts wherever configured; explicit `"Demo Simulation"` badges wherever a capability is simulated.
5. **Thumb-zone ergonomics & native feel:** 44px+ touch targets, 16px+ inputs, safe-area insets, hardware haptics, and crisp vector maps over bloated web forms.

## Accessibility & Inclusion

- Minimum 44×44px interactive touch targets and 16px+ form input text to prevent mobile Safari/WebView auto-zoom.
- Respect `prefers-reduced-motion`, high contrast across light and dark modes, and full keyboard/screen-reader accessibility for drawers, sheets, and emergency alerts.
