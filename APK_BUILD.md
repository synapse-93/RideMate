# RideMate — Building the Android APK (Capacitor 9)

RideMate includes an initialized Capacitor 9 Android project (`android/`) configured via `capacitor.config.ts` to wrap the live deployment at `https://ridemate-rho.vercel.app` with safe-area support, geolocation, haptic vibration, and Web Audio SOS calling.

## Option A: Download Prebuilt APK from GitHub Actions
Every push to `android/**`, `capacitor.config.ts`, or `.github/workflows/build-apk.yml` automatically builds `app-debug.apk`:
- Latest verified run: [GitHub Actions Run #47547820056](https://github.com/synapse-93/RideMate/actions/runs/47547820056)
- Workflow history: [Build RideMate APK](https://github.com/synapse-93/RideMate/actions/workflows/build-apk.yml)

---

## Option B: Build Locally (Android Studio / Gradle)

### Prerequisites
- **Node.js 24+** (required by `@capacitor/cli@9.0.0`)
- **JDK 21** (required by AGP `9.4.1` and `@capacitor/android@9.0.0`)
- **Android Studio** (with Android SDK Platform 37 & Build Tools)

### Steps
1. **Install dependencies:**
   ```bash
   npm install
   ```
2. **Sync Capacitor assets & config:**
   ```bash
   npm run cap:sync
   ```
   *(Optional: override the hosted URL during testing with `CAPACITOR_SERVER_URL=https://your-preview.vercel.app`.)*
3. **Verify permissions in `android/app/src/main/AndroidManifest.xml`:**
   `INTERNET`, `ACCESS_FINE_LOCATION`, `ACCESS_COARSE_LOCATION`, and `VIBRATE` are already declared above `<application>`.
4. **Build `app-debug.apk`:**
   - **CLI (Gradle):**
     ```bash
     cd android
     ./gradlew assembleDebug
     ```
     Output APK: `android/app/build/outputs/apk/debug/app-debug.apk`
   - **Or Android Studio:**
     Run `npm run cap:open`, then select **Build → Build Bundle(s) / APK(s) → Build APK(s)**.
