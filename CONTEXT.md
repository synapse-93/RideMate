# RideMate — Implementation Context & Feature Checklist

Track progress across all phases. Features marked **[Demo Simulation]** are DB-backed and explicitly badged in the UI.

## Phase 1: Specs, Scaffold, Schema & Seed
- [x] **01.** Mobile-first PWA shell (Warm Cream/Asphalt theme, desktop top nav, mobile bottom nav, `manifest.json`)
- [x] **02.** Metric fuel-cost estimator & per-seat INR (`₹`) split (`src/lib/cost.ts`)
- [x] **03.** Pure Haversine & point-to-polyline distance engine in `km` (`src/lib/geo.ts`)

## Phase 2: Auth, Verification, Maps & Matching Engine
- [x] **04.** Student registration with college email domain allowlist & `@username` validation
- [x] **05.** Instant 6-digit email verification code (shown in UI demo banner)
- [x] **06.** Login & logout with HttpOnly JWT cookie (`jose` + `bcryptjs`)
- [x] **07.** Edge-safe route protection middleware (`src/lib/jwt.ts`) & `getCurrentUser()`
- [x] **08.** Digital Campus Pass profile & `@username` Trusted SOS Contacts (`/profile`)
- [x] **09.** Vehicle details management (`TWO_WHEELER | CAR | NONE`, model, plate)
- [x] **10.** Phone number privacy toggle (`showPhonePrivacy`)
- [x] **11.** Optional College ID card image upload (500 KB max Base64 data URL → `PENDING`)
- [x] **12.** Admin ID verification queue & Verified Student badge (`/admin`)
- [x] **13.** Interactive SSR-safe Leaflet + OpenStreetMap component (`RideMap` with CSS light/dark styling)
- [x] **14.** Debounced & cached Nominatim forward/reverse geocoding (`/api/geocode`) + Bengaluru campus quick-picks
- [x] **15.** OSRM routing proxy (`/api/route`) with road polyline, `km`, `min` & Haversine fallback
- [x] **16.** Offer Ride workflow (`/offer`) with map pins, auto-route, seat pills, and fair fuel split
- [x] **17.** Find Ride search filters (origin, destination, ±60 min time window, pickup radius `km`, women-only)
- [x] **18.** Compatibility-ranked matching engine (`/api/rides/match`)
- [x] **19.** Server-side enforced women-only ride creation, discovery & booking guard

## Phase 3: Ride Lifecycle, Chat, SOS Calling, Capacitor & QA
- [x] **20.** Seat request with custom pickup point & atomic accept/reject/cancel transaction
- [x] **21.** Ride lifecycle state machine (`OPEN -> CONFIRMED -> IN_PROGRESS -> COMPLETED / CANCELLED`)
- [x] **22.** Pre-booking & in-ride chat between driver and riders (3-second polling `GET/POST` + optimistic UI)
- [x] **23.** Notification bell with unread counter & dropdown
- [x] **24.** Post-ride 1–5 star ratings & reviews with atomic `avgRating` recalculation + User/ride reporting & Admin queue
- [x] **25.** **[Demo Simulation]** Live GPS vehicle marker animation along route with progress & ETA (`min`)
- [x] **26.** **[Demo Simulation]** 2-second Hold-to-SOS trigger, WhatsApp-call incoming SOS overlay with Web Audio ringtone, live acknowledgment receipts, and optional payment settlement toggle (`UNPAID` / `SIMULATED_PAID`)
- [x] **27.** Capacitor 9 Android wrapper (`android/`, `capacitor.config.ts`) & GitHub Actions APK pipeline (`.github/workflows/build-apk.yml`)

---
*Status: All core web, safety, and Android hybrid features complete & verified.*
