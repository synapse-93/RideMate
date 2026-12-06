---
name: capacitor-native-bridge
description: Route hardware capabilities (GPS, background push, haptics, status bar) through Capacitor native plugins with web fallbacks instead of fragile WebView-only APIs.
---
# Capacitor Native Bridge
- Never call raw `navigator.geolocation` or assume Web Push works when the Android app is closed.
- Centralize native calls in `src/lib/*Client.ts` wrappers using `@capacitor/geolocation`, `@capacitor/push-notifications`, `@capacitor/haptics`, and `@capacitor/status-bar` with graceful web fallbacks.
- For closed-app SOS/ride alerts on Android, wire Firebase Cloud Messaging (FCM, free tier) with high-priority `data` payloads (`platform: "ANDROID"` in `DeviceToken`) and Android full-screen intent support for SOS calls; eliminate aggressive 2.5s/5s polling loops where push covers it.
