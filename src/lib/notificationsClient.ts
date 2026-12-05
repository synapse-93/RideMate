"use client";

export type PermissionStatusValue =
  | "granted"
  | "denied"
  | "prompt"
  | "unsupported";

let swRegistrationPromise: Promise<ServiceWorkerRegistration | null> | null =
  null;

export function registerNotificationServiceWorker(): Promise<ServiceWorkerRegistration | null> {
  if (
    typeof window === "undefined" ||
    !("serviceWorker" in navigator)
  ) {
    return Promise.resolve(null);
  }
  if (!swRegistrationPromise) {
    swRegistrationPromise = navigator.serviceWorker
      .register("/sw.js", { scope: "/" })
      .catch(() => null);
  }
  return swRegistrationPromise;
}

export function getNotificationPermissionState(): PermissionStatusValue {
  if (typeof window === "undefined" || !("Notification" in window)) {
    return "unsupported";
  }
  if (Notification.permission === "granted") return "granted";
  if (Notification.permission === "denied") return "denied";
  return "prompt";
}

export async function requestNotificationPermission(): Promise<PermissionStatusValue> {
  if (typeof window === "undefined" || !("Notification" in window)) {
    return "unsupported";
  }
  try {
    await registerNotificationServiceWorker();
    const res = await Notification.requestPermission();
    if (res === "granted") return "granted";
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
  if (
    typeof window === "undefined" ||
    !("Notification" in window) ||
    Notification.permission !== "granted"
  ) {
    return;
  }

  const options: NotificationOptions = {
    body,
    tag,
    icon: "/icons/icon-192.svg",
    badge: "/icons/icon-192.svg",
    requireInteraction: urgent,
    data: { url },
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
    // Some mobile WebViews forbid direct Notification constructor
  }
}
