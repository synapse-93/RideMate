# RideMate — Building the Android APK (Capacitor Wrapper)

RideMate ships with a zero-config Capacitor Android wrapper (`capacitor.config.ts`) that loads the live production deployment at `https://ridemate-rho.vercel.app` inside a native Android WebView with full safe-area, haptic vibration, geolocation, and Web Audio SOS call support.

## Prerequisites
- **Node.js 20+**
- **Android Studio** (with Android SDK Platform 34+ & Build Tools installed)
- **JDK 17+**

## 5-Step Local APK Build

1. **Install dependencies:**
   ```bash
   npm install
   ```

2. **Initialize the Android platform project (run once locally):**
   ```bash
   npx cap add android
   ```
   *(Optional: override the hosted URL for local testing via `CAPACITOR_SERVER_URL=https://your-preview.vercel.app`.)*

3. **Grant Android Geolocation & Vibration permissions:**
   Open `android/app/src/main/AndroidManifest.xml` and ensure these permissions are present inside `<manifest>`:
   ```xml
   <uses-permission android:name="android.permission.INTERNET" />
   <uses-permission android:name="android.permission.ACCESS_FINE_LOCATION" />
   <uses-permission android:name="android.permission.ACCESS_COARSE_LOCATION" />
   <uses-permission android:name="android.permission.VIBRATE" />
   ```

4. **Sync Capacitor config to Android:**
   ```bash
   npm run cap:sync
   ```

5. **Build `RideMate-debug.apk`:**
   - **Via CLI (Gradle):**
     ```bash
     cd android
     ./gradlew assembleDebug
     ```
     Output APK: `android/app/build/outputs/apk/debug/app-debug.apk` (rename to `RideMate-debug.apk`).
   - **Or via Android Studio:**
     Run `npm run cap:open`, then choose **Build -> Build Bundle(s) / APK(s) -> Build APK(s)**.
