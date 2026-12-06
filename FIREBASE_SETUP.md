# Closed-App Android Push (FCM) Setup Guide

RideMate ships with full support for free-tier **Firebase Cloud Messaging (FCM HTTP v1)** so emergency `@username` SOS alerts and ride notifications wake Android devices even when the APK is backgrounded or force-closed.

All web builds, Vercel deploys, and Android APK CI builds pass cleanly **without** Firebase configured (push gracefully falls back to VAPID Web Push + foreground sync). Follow these 4 steps whenever you want live closed-app Android push:

## 1. Create a Free Firebase Project
1. Open [Firebase Console](https://console.firebase.google.com/) and create a project (Spark / Free tier — zero billing needed).
2. Click **Add app -> Android** and enter the exact Android package name:
   - `in.ridemate.campus`
3. Download **`google-services.json`**.

## 2. Place `google-services.json` for APK Builds
- **Local APK builds:** Copy `google-services.json` to `android/app/google-services.json` (this file is guarded in `android/app/build.gradle` — if present, Gradle automatically enables the Google Services plugin).
- **GitHub Actions CI (`.github/workflows/build-apk.yml`):** Base64-encode `google-services.json` and save it as a repository secret `GOOGLE_SERVICES_JSON_BASE64`, then decode it to `android/app/google-services.json` before `./gradlew assembleDebug`.

## 3. Add Server Credentials (Vercel / `.env`)
1. In Firebase Console -> **Project Settings -> Service accounts -> Generate new private key**, download the JSON key.
2. Add **either** option to your `.env` / Vercel Environment Variables:
   - **Option A (Single JSON or Base64 string):**
     ```env
     FIREBASE_SERVICE_ACCOUNT_JSON='{"project_id":"...","client_email":"...","private_key":"-----BEGIN PRIVATE KEY-----\n..."}'
     ```
   - **Option B (Split variables):**
     ```env
     FIREBASE_PROJECT_ID="your-project-id"
     FIREBASE_CLIENT_EMAIL="firebase-adminsdk-...@your-project-id.iam.gserviceaccount.com"
     FIREBASE_PRIVATE_KEY="-----BEGIN PRIVATE KEY-----\n...\n-----END PRIVATE KEY-----\n"
     ```

## 4. Verify Live Delivery
1. Check `GET /api/push/subscribe` — `fcmConfigured: true` confirms server credentials are valid.
2. Install the built APK, sign in, and allow Notifications. RideMate automatically registers the device FCM token via `POST /api/push/subscribe` (`platform: "ANDROID"`).
3. Close the APK completely and trigger a **Test SOS Call** or Hold-to-SOS alert from a second account targeting your `@username`. Android receives the high-priority `data` payload in `RideMateFirebaseMessagingService`, wakes the lockscreen via `USE_FULL_SCREEN_INTENT`, and rings with the device ringtone.
