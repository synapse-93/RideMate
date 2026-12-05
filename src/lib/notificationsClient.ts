"use client";

import { Capacitor } from "@capacitor/core";
import { LocalNotifications } from "@capacitor/local-notifications";

export type PermissionStatusValue =
  | "granted"
  | "denied"
  | "prompt"
  | "unsupported";

let swRegistrationPromise: Promise<ServiceWorkerRegistration | null> | null =
  null;
let nativeChannelReady = false;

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

async function ensureNativeAndroidCallChannel(): Promise<void> {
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

export async function getNotificationPermissionState(): Promise<PermissionStatusValue> {
  if (typeof window === "undefined") return "unsupported";
  if (Capacitor.isNativePlatform()) {
    try {
      const status = await LocalNotifications.checkPermissions();
      if (status.display === "granted") return "granted";
      if (status.display === "denied") return "denied";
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

export async function requestNotificationPermission(): Promise<PermissionStatusValue> {
  if (typeof window === "undefined") return "unsupported";
  if (Capacitor.isNativePlatform()) {
    try {
      const res = await LocalNotifications.requestPermissions();
      await ensureNativeAndroidCallChannel();
      if (res.display === "granted") return "granted";
      if (res.display === "denied") return "denied";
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

export async function getLocationPermissionState(): Promise<PermissionStatusValue> {
  if (typeof navigator === "undefined" || !("geolocation" in navigator)) {
    return "unsupported";
  }
  if (!("permissions" in navigator)) {
    return "prompt";
  }
  try {
    const status = await navigator.permissions.query({
      name: "geolocation",
    });
    if (status.state === "granted") return "granted";
    if (status.state === "denied") return "denied";
    return "prompt";
  } catch {
    return "prompt";
  }
}

export function requestLocationPermission(): Promise<PermissionStatusValue> {
  if (typeof navigator === "undefined" || !("geolocation" in navigator)) {
    return Promise.resolve("unsupported");
  }
  return new Promise((resolve) => {
    let done = false;
    const timer = setTimeout(() => {
      if (!done) {
        done = true;
        resolve("prompt");
      }
    }, 6000);

    navigator.geolocation.getCurrentPosition(
      () => {
        if (done) return;
        done = true;
        clearTimeout(timer);
        resolve("granted");
      },
      (err) => {
        if (done) return;
        done = true;
        clearTimeout(timer);
        resolve(err.code === err.PERMISSION_DENIED ? "denied" : "prompt");
      },
      { enableHighAccuracy: true, timeout: 5500, maximumAge: 60_000 }
    );
  });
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
      await ensureNativeAndroidCallChannel();
      const id = Math.floor(Date.now() % 2_000_000_000);
      await LocalNotifications.schedule({
        notifications: [
          {
            id,
            title,
            body,
            channelId: urgent ? "sos_emergency_call" : "default",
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
