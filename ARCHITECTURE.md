# RideMate — System Architecture

## 1. Overview
**RideMate** is a zero-cost, mobile-first student carpooling web & Android hybrid application built with **Next.js 16 (App Router)**, **TypeScript (`strict: true`)**, **Tailwind CSS v4**, **PostgreSQL via Prisma ORM 7**, and **Capacitor 9**. All mapping, geocoding, and routing use free, open infrastructure (OpenStreetMap raster tiles, Nominatim search/reverse-geocoding, and public OSRM with graceful Haversine fallbacks). All measurements are strictly **metric** (`km`, `km/h`) and currency is **INR** (`₹`).

## 2. Project Structure
```text
.
├── .github/
│   └── workflows/
│       └── build-apk.yml              # GitHub Actions CI (JDK 21 + Node 24 -> RideMate-debug-apk)
├── android/                           # Capacitor 9 Android wrapper project (Gradle 9.8.2, AGP 9.4.1, SDK 37)
├── prisma/
│   ├── schema.prisma                  # Prisma 7 PostgreSQL schema (11 models)
│   └── seed.ts                        # Idempotent seed (5 @username demo users, 4 TrustedContacts, 4 rides)
├── public/
│   ├── manifest.json                  # PWA Web App Manifest
│   └── icons/                         # SVG PWA icons
├── src/
│   ├── middleware.ts                  # Edge-safe JWT route guard (jose only)
│   ├── app/
│   │   ├── layout.tsx                 # Root layout, Plus Jakarta Sans + JetBrains Mono, viewportFit: cover
│   │   ├── globals.css                # Warm Cream / Asphalt design tokens, OSM tile filters, CSS animations
│   │   ├── page.tsx                   # App Command Hub entry (renders HomeCommandHub)
│   │   ├── login/page.tsx             # Sign-in + one-click seeded @username demo accounts
│   │   ├── register/page.tsx          # College email + @username registration + instant verification code
│   │   ├── find/page.tsx              # Compact search bar, filters popover, Boarding-Pass transit cards
│   │   ├── offer/page.tsx             # Split map ride creator, seat pills, fair fuel split, reverse-pin
│   │   ├── trips/page.tsx             # Booked & Driving trips + quick Hold-to-SOS when IN_PROGRESS
│   │   ├── rides/[id]/page.tsx        # Ride pass, live tracking sim, 3s polling chat, Hold-to-SOS, reviews
│   │   ├── profile/page.tsx           # Digital Campus Pass, @username SOS contacts, vehicle, privacy, ID upload
│   │   ├── admin/page.tsx             # Admin College ID verification & safety report moderation
│   │   └── api/
│   │       ├── health/route.ts        # GET DB connectivity check (SELECT 1)
│   │       ├── geocode/route.ts       # GET Nominatim forward & reverse proxy (4s timeout + presets fallback)
│   │       ├── route/route.ts         # POST OSRM routing proxy (4s timeout + Haversine fallback)
│   │       ├── auth/                  # register, verify-otp, login, logout, me
│   │       ├── profile/route.ts       # GET/PATCH profile, @username & 500 KB Base64 ID upload
│   │       ├── users/search/route.ts  # GET student search by @username
│   │       ├── contacts/route.ts      # GET/POST/DELETE up to 3 TrustedContacts by @username
│   │       ├── admin/                 # ID verifications & report moderation queues
│   │       ├── rides/                 # CRUD, compatibility match engine, status transitions
│   │       ├── requests/              # Seat request, atomic accept/reject/cancel, demo payment toggle
│   │       ├── messages/route.ts      # Pre-booking & in-ride chat GET/POST
│   │       ├── notifications/route.ts # Unread alerts & mark-read
│   │       ├── reviews/route.ts       # Post-ride 1–5 star ratings + atomic avgRating recalculation
│   │       ├── reports/route.ts       # Safety report submission
│   │       └── sos/
│   │           ├── route.ts           # POST trigger SOS + fan-out SosAlertDelivery; PATCH resolve
│   │           ├── incoming/route.ts  # GET active unacknowledged alerts for polling overlay
│   │           └── [id]/
│   │               ├── route.ts       # GET live delivery receipts; PATCH resolve
│   │               └── ack/route.ts   # POST acknowledge alert + notify sender
│   ├── components/
│   │   ├── home/                      # HomeCommandHub
│   │   ├── layout/                    # ThemeProvider, AppShell (top/bottom nav, notification bell, audio unlock)
│   │   ├── map/                       # RideMap (dynamic ssr:false), RideMapClient, LocationAutocomplete
│   │   ├── sos/                       # IncomingSosCallOverlay (WhatsApp-call UI), HoldSosButton (2s hold)
│   │   └── ui/                        # ConfettiBurst
│   └── lib/
│       ├── prisma.ts                  # Prisma 7 singleton with @prisma/adapter-pg (max: 5 pool, SSL aware)
│       ├── jwt.ts                     # Edge-safe jose JWT signing & verification
│       ├── auth.ts                    # HttpOnly cookie helpers & getCurrentUser()
│       ├── username.ts                # @username normalization & regex validation
│       ├── geo.ts                     # Haversine (km), point-to-polyline distance, interpolation
│       ├── cost.ts                    # Metric fuel-cost estimator & per-seat INR (₹) split
│       ├── matching.ts                # Compatibility scorer & server-side women-only guard
│       ├── presets.ts                 # Bengaluru campus & metro quick-picks
│       ├── sosAudio.ts                # Web Audio API dual-tone ringtone + vibration loop
│       └── __tests__/                 # Vitest unit tests (geo, cost, matching)
├── capacitor.config.ts                # Capacitor Android wrapper config -> https://ridemate-rho.vercel.app
├── prisma.config.ts                   # Prisma 7 CLI datasource config
├── vercel.json                        # Vercel bom1 (Mumbai) region & 15s API maxDuration
├── .gitattributes                     # LF enforcement for android/gradlew and *.sh
├── APK_BUILD.md                       # Local & CI Android APK build instructions
├── ARCHITECTURE.md
├── AGENTS.md
├── CONTEXT.md
└── README.md
```

## 3. Entity-Relationship Diagram (11 Models)

```mermaid
erDiagram
    User ||--o{ Ride : drives
    User ||--o{ RideRequest : requests
    User ||--o{ Message : sends
    User ||--o{ Message : receives
    User ||--o{ Review : writes
    User ||--o{ Review : receives
    User ||--o{ Report : files
    User ||--o{ Report : reported_in
    User ||--o{ SosEvent : triggers
    User ||--o{ SosAlertDelivery : receives_sos
    User ||--o{ TrustedContact : owns
    User ||--o{ TrustedContact : trusted_by
    User ||--o{ DeviceToken : registers
    User ||--o{ Notification : receives

    Ride ||--o{ RideRequest : has
    Ride ||--o{ Message : contains
    Ride ||--o{ Review : reviewed_on
    Ride ||--o{ Report : flagged_in
    Ride ||--o{ SosEvent : logs

    SosEvent ||--o{ SosAlertDelivery : fans_out

    User {
        string id PK
        string email UK
        string username UK
        string passwordHash
        string fullName
        string collegeIdNumber
        Gender gender
        Role role
        boolean emailVerified
        string idCardUrl
        IdVerificationStatus idVerificationStatus
        VehicleType vehicleType
        string vehicleModel
        string vehiclePlate
        boolean showPhonePrivacy
        string phone
        float avgRating
        int totalRatings
        string emergencyContactName
        string emergencyContactPhone
    }

    TrustedContact {
        string id PK
        string userId FK
        string contactUserId FK
        string relationLabel
        TrustedContactStatus status
        datetime createdAt
    }

    Ride {
        string id PK
        string driverId FK
        string originLabel
        float originLat
        float originLng
        string destLabel
        float destLat
        float destLng
        string routePolyline
        float distanceKm
        int estimatedDurationMin
        datetime departureTime
        int seatsTotal
        int seatsAvailable
        int costPerSeatInr
        boolean womenOnly
        RideStatus status
        string notes
    }

    RideRequest {
        string id PK
        string rideId FK
        string passengerId FK
        string pickupLabel
        float pickupLat
        float pickupLng
        RequestStatus status
        PaymentStatus paymentStatus
    }

    Message {
        string id PK
        string rideId FK
        string senderId FK
        string receiverId FK
        string body
        datetime createdAt
    }

    Review {
        string id PK
        string rideId FK
        string authorId FK
        string targetId FK
        int rating
        string comment
    }

    Report {
        string id PK
        string reporterId FK
        string reportedUserId FK
        string rideId FK
        string reason
        string details
        ReportStatus status
    }

    SosEvent {
        string id PK
        string rideId FK
        string userId FK
        float lat
        float lng
        float accuracyMeters
        string note
        SosStatus status
        boolean resolved
        datetime resolvedAt
        datetime createdAt
    }

    SosAlertDelivery {
        string id PK
        string sosEventId FK
        string recipientId FK
        AlertChannel channel
        AlertDeliveryStatus status
        datetime acknowledgedAt
        datetime createdAt
    }

    DeviceToken {
        string id PK
        string userId FK
        string token UK
        DevicePlatform platform
        datetime updatedAt
    }

    Notification {
        string id PK
        string userId FK
        string type
        string title
        string body
        boolean read
        string linkUrl
        datetime createdAt
    }
```

## 4. Ride & SOS Lifecycle Flows

```mermaid
stateDiagram-v2
    [*] --> OPEN : Driver publishes ride
    OPEN --> CONFIRMED : Driver confirms riders
    OPEN --> IN_PROGRESS : Driver starts trip
    OPEN --> CANCELLED : Driver cancels
    CONFIRMED --> IN_PROGRESS : Driver starts trip
    CONFIRMED --> CANCELLED : Driver cancels
    IN_PROGRESS --> COMPLETED : Driver completes trip
    IN_PROGRESS --> CANCELLED : Emergency abort
    COMPLETED --> [*]
    CANCELLED --> [*]
```

```mermaid
sequenceDiagram
    participant S as Sender (Hold 2s SOS)
    participant API as /api/sos & DB
    participant R as Trusted @username / Co-Riders
    S->>API: POST /api/sos (lat, lng, accuracyMeters, rideId?)
    API->>API: Create SosEvent + SosAlertDelivery + Notifications
    R->>API: Poll GET /api/sos/incoming (2.5s)
    API-->>R: Unacknowledged alert -> Full-screen SOS Call + Web Audio Ringtone
    R->>API: POST /api/sos/[id]/ack
    API-->>R: Show Live Emergency Location Sheet + Google Maps link
    S->>API: Poll GET /api/sos/[id] (3s)
    API-->>S: Live receipt ("Ringing..." -> "Acknowledged at HH:MM")
```

## 5. Matching Algorithm (`/api/rides/match`)
1. **Hard Filters (Server-Side):**
   - `OPEN` or `CONFIRMED` rides with `seatsAvailable >= 1`.
   - **Women-Only Guard:** Non-female or unauthenticated users never receive `womenOnly: true` rides at either DB query or scoring layers.
   - Time window filter: `|ride.departureTime - desiredTime| <= windowMinutes` (default `±60 min`).
2. **Weighted Compatibility Score (`0–100`):**
   - Pickup-to-route distance (`45%`), destination proximity (`35%`), departure time alignment (`20%`).

## 6. Real vs. Simulated Scope Matrix

| Category | Features | Implementation |
| :--- | :--- | :--- |
| **Real (DB-Backed)** | `@username` onboarding, college email allowlist, instant demo verification code, HttpOnly JWT auth, Edge middleware, Digital Campus Pass profile, `@username` Trusted SOS Contacts (up to 3), WhatsApp-call incoming SOS overlay + Web Audio ringtone + live acknowledgment receipts, Admin ID & report queues, OSM/Leaflet maps, Nominatim search/reverse-geocode, OSRM routing + Haversine fallback, offer/find/match, server-enforced women-only rides, atomic seat transactions, ride state machine, 3s polling ride chat, notifications, fuel split (`₹`/`km`), ratings & reviews, safety reporting, Capacitor 9 Android wrapper. | PostgreSQL via Prisma 7, Zod validation, atomic transactions, server-side authorization. |
| **Simulated (Badged "Demo Simulation")** | 1. Live GPS marker animation along route & ETA (`min`).<br>2. Emergency/SOS trigger using browser geolocation or simulated route coordinates.<br>3. Optional payment settlement toggle (`UNPAID` / `SIMULATED_PAID`). | Persisted in PostgreSQL (`SosEvent`, `SosAlertDelivery`, `RideRequest.paymentStatus`) and explicitly badged **"Demo Simulation"** in the UI. |
