"use client";

import { Capacitor } from "@capacitor/core";
import { LocalNotifications } from "@capacitor/local-notifications";
import { PushNotifications } from "@capacitor/push-notifications";
import {
  getLocationPermissionState,
  requestLocationPermission,
} from "@/lib/locationClient";

export type PermissionStatusValue =
  | "granted"
  | "denied"
  | "prompt"
  | "unsupported";

export { getLocationPermissionState, requestLocationPermission };

let swRegistrationPromise: Promise<ServiceWorkerRegistration | null> | null =
  null;
let nativeChannelReady = false;
let nativePushListenersBound = false;

function urlBase64ToUint8Array(base64String: string): Uint8Array<ArrayBuffer> {
  const padding = "=".repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, "+").replace(/_/g, "/");
  const rawData = window.atob(base64);
  const buffer = new ArrayBuffer(rawData.length);
  const outputArray = new Uint8Array(buffer);
  for (let i = 0; i < rawData.length; ++i) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

export function registerNotificationServiceWorker(): Promise<ServiceWorkerRegistration | null> {
  if (typeof window === "undefined" || !("serviceWorker" in navigator)) {
    return Promise.resolve(null);
  }
  if (!swRegistrationPromise) {
    swRegistrationPromise = navigator.serviceWorker
      .register("/sw.js", { scope: "/" })
      .catch(() => null);
  }
  return swRegistrationPromise;
}

async function ensureNativeAndroidChannels(): Promise<void> {
  if (nativeChannelReady || !Capacitor.isNativePlatform()) return;
  try {
    await LocalNotifications.createChannel({
      id: "sos_emergency_call",
      name: "Emergency SOS Calls",
      description: "High-priority incoming SOS call alerts from RideMate peers",
      importance: 5,
      visibility: 1,
      vibration: true,
      lights: true,
      lightColor: "#FF5A26",
    });
    await LocalNotifications.createChannel({
      id: "ridemate_general",
      name: "RideMate Trips & Messages",
      description: "Seat requests, ride approvals, and trip chat messages",
      importance: 4,
      visibility: 1,
      vibration: true,
    });
    await LocalNotifications.registerActionTypes({
      types: [
        {
          id: "SOS_CALL_ACTIONS",
          actions: [
            { id: "answer", title: "Answer & Locate", foreground: true },
            { id: "mute", title: "Decline", destructive: true },
          ],
        },
      ],
    });
    nativeChannelReady = true;
  } catch {
    // Ignore on non-supported webviews
  }
}

async function saveAndroidFcmToken(token: string): Promise<void> {
  if (!token || token.trim().length < 20) return;
  try {
    await fetch("/api/push/subscribe", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        platform: "ANDROID",
        token: token.trim(),
      }),
    });
  } catch {
    // Retry on next app resume
  }
}

export async function registerNativePushToken(): Promise<boolean> {
  if (typeof window === "undefined" || !Capacitor.isNativePlatform()) {
    return false;
  }

  try {
    await ensureNativeAndroidChannels();

    const perms = await PushNotifications.checkPermissions();
    if (perms.receive !== "granted") {
      return false;
    }

    if (!nativePushListenersBound) {
      nativePushListenersBound = true;

      await PushNotifications.addListener("registration", (token) => {
        void saveAndroidFcmToken(token.value);
      });

      await PushNotifications.addListener("registrationError", () => {
        // Expected when google-services.json is not yet provisioned in local dev APK
      });

      await PushNotifications.addListener(
        "pushNotificationReceived",
        (notification) => {
          const data = notification.data as
            | Record<string, string | undefined>
            | undefined;
          window.dispatchEvent(
            new CustomEvent("ridemate:push-received", { detail: data ?? {} })
          );
        }
      );

      await PushNotifications.addListener(
        "pushNotificationActionPerformed",
        (action) => {
          const data = action.notification.data as
            | Record<string, string | undefined>
            | undefined;
          window.dispatchEvent(
            new CustomEvent("ridemate:push-received", { detail: data ?? {} })
          );
          if (data?.url && typeof window !== "undefined") {
            if (window.location.pathname !== data.url) {
              window.location.assign(data.url);
            }
          }
        }
      );
    }

    await PushNotifications.register();
    return true;
  } catch {
    return false;
  }
}

export async function getNotificationPermissionState(): Promise<PermissionStatusValue> {
  if (typeof window === "undefined") return "unsupported";
  if (Capacitor.isNativePlatform()) {
    try {
      const [pushStatus, localStatus] = await Promise.all([
        PushNotifications.checkPermissions().catch(() => ({
          receive: "prompt" as const,
        })),
        LocalNotifications.checkPermissions().catch(() => ({
          display: "prompt" as const,
        })),
      ]);
      if (
        pushStatus.receive === "granted" ||
        localStatus.display === "granted"
      ) {
        return "granted";
      }
      if (pushStatus.receive === "denied" && localStatus.display === "denied") {
        return "denied";
      }
      return "prompt";
    } catch {
      return "prompt";
    }
  }
  if (!("Notification" in window)) {
    return "unsupported";
  }
  if (Notification.permission === "granted") return "granted";
  if (Notification.permission === "denied") return "denied";
  return "prompt";
}

export async function subscribeToWebPush(): Promise<boolean> {
  if (
    typeof window === "undefined" ||
    Capacitor.isNativePlatform() ||
    !("serviceWorker" in navigator) ||
    !("PushManager" in window) ||
    !("Notification" in window) ||
    Notification.permission !== "granted"
  ) {
    return false;
  }

  try {
    const reg = await registerNotificationServiceWorker();
    if (!reg) return false;

    const vapidRes = await fetch("/api/push/subscribe", { cache: "no-store" });
    if (!vapidRes.ok) return false;
    const vapidData = (await vapidRes.json()) as {
      publicKey?: string | null;
      configured?: boolean;
    };
    if (!vapidData.publicKey || !vapidData.configured) return false;

    let sub = await reg.pushManager.getSubscription();
    if (!sub) {
      sub = await reg.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(vapidData.publicKey),
      });
    }

    const subJson = sub.toJSON();
    if (!subJson.endpoint || !subJson.keys?.p256dh || !subJson.keys?.auth) {
      return false;
    }

    const saveRes = await fetch("/api/push/subscribe", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        platform: "WEB",
        endpoint: subJson.endpoint,
        keys: {
          p256dh: subJson.keys.p256dh,
          auth: subJson.keys.auth,
        },
      }),
    });
    return saveRes.ok;
  } catch {
    return false;
  }
}

export async function registerDevicePush(): Promise<boolean> {
  if (typeof window === "undefined") return false;
  if (Capacitor.isNativePlatform()) {
    return registerNativePushToken();
  }
  return subscribeToWebPush();
}

export async function requestNotificationPermission(): Promise<PermissionStatusValue> {
  if (typeof window === "undefined") return "unsupported";
  if (Capacitor.isNativePlatform()) {
    try {
      const [pushRes, localRes] = await Promise.all([
        PushNotifications.requestPermissions().catch(() => ({
          receive: "prompt" as const,
        })),
        LocalNotifications.requestPermissions().catch(() => ({
          display: "prompt" as const,
        })),
      ]);
      await ensureNativeAndroidChannels();
      if (pushRes.receive === "granted" || localRes.display === "granted") {
        void registerNativePushToken();
        return "granted";
      }
      if (pushRes.receive === "denied" && localRes.display === "denied") {
        return "denied";
      }
      return "prompt";
    } catch {
      return "prompt";
    }
  }

  if (!("Notification" in window)) {
    return "unsupported";
  }
  try {
    await registerNotificationServiceWorker();
    const res = await Notification.requestPermission();
    if (res === "granted") {
      void subscribeToWebPush();
      return "granted";
    }
    if (res === "denied") return "denied";
    return "prompt";
  } catch {
    return getNotificationPermissionState();
  }
}

export interface DeviceNotificationInput {
  title: string;
  body: string;
  url?: string;
  tag?: string;
  urgent?: boolean;
}

export async function showDeviceNotification({
  title,
  body,
  url = "/",
  tag,
  urgent = false,
}: DeviceNotificationInput): Promise<void> {
  if (typeof window === "undefined") return;

  if (Capacitor.isNativePlatform()) {
    try {
      await ensureNativeAndroidChannels();
      const id = Math.floor(Date.now() % 2_000_000_000);
      await LocalNotifications.schedule({
        notifications: [
          {
            id,
            title,
            body,
            channelId: urgent ? "sos_emergency_call" : "ridemate_general",
            actionTypeId: urgent ? "SOS_CALL_ACTIONS" : undefined,
            ongoing: urgent,
            autoCancel: !urgent,
            extra: { url },
          },
        ],
      });
      return;
    } catch {
      // Fallback to web notifications
    }
  }

  if (!("Notification" in window) || Notification.permission !== "granted") {
    return;
  }

  const options: NotificationOptions & {
    renotify?: boolean;
    vibrate?: number[];
    actions?: Array<{ action: string; title: string }>;
  } = {
    body,
    tag,
    renotify: urgent,
    icon: "/icons/icon-192.svg",
    badge: "/icons/icon-192.svg",
    requireInteraction: urgent,
    vibrate: urgent ? [500, 180, 500, 180, 500] : [80],
    data: { url },
    ...(urgent
      ? {
          actions: [
            { action: "answer", title: "Answer & Locate" },
            { action: "mute", title: "Decline" },
          ],
        }
      : {}),
  };

  try {
    const reg = await registerNotificationServiceWorker();
    if (reg && typeof reg.showNotification === "function") {
      await reg.showNotification(title, options);
      return;
    }
  } catch {
    // Fall through to window Notification
  }

  try {
    const notif = new Notification(title, options);
    notif.onclick = () => {
      window.focus();
      if (url) {
        window.location.assign(url);
      }
      notif.close();
    };
  } catch {
    // Some mobile browsers forbid direct Notification constructor
  }
}
