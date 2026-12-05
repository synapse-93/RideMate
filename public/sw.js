self.addEventListener("install", () => {
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(self.clients.claim());
});

self.addEventListener("push", (event) => {
  let payload = {
    type: "NOTIFICATION",
    title: "RideMate Alert",
    body: "Open RideMate for your latest campus ride update.",
    url: "/trips",
    sosEventId: "",
  };

  if (event.data) {
    try {
      const parsed = event.data.json();
      payload = { ...payload, ...parsed };
    } catch {
      payload.body = event.data.text() || payload.body;
    }
  }

  const isSosCall = payload.type === "SOS_CALL";
  const options = isSosCall
    ? {
        body: payload.body,
        tag: `ridemate-sos-${payload.sosEventId || "urgent"}`,
        renotify: true,
        requireInteraction: true,
        vibrate: [500, 180, 500, 180, 500, 800],
        icon: "/icons/icon-192.svg",
        badge: "/icons/icon-192.svg",
        actions: [
          { action: "answer", title: "Answer & Locate" },
          { action: "mute", title: "Decline" },
        ],
        data: {
          url: payload.url || "/trips",
          sosEventId: payload.sosEventId,
          type: payload.type,
        },
      }
    : {
        body: payload.body,
        tag: `ridemate-notif-${Date.now()}`,
        renotify: true,
        vibrate: [80],
        icon: "/icons/icon-192.svg",
        badge: "/icons/icon-192.svg",
        data: {
          url: payload.url || "/trips",
          type: payload.type,
        },
      };

  event.waitUntil(self.registration.showNotification(payload.title, options));
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();

  if (event.action === "mute") {
    return;
  }

  const targetUrl =
    (event.notification.data && event.notification.data.url) || "/";

  event.waitUntil(
    self.clients
      .matchAll({ type: "window", includeUncontrolled: true })
      .then((clientList) => {
        for (const client of clientList) {
          if ("focus" in client) {
            client.focus();
            if ("navigate" in client && typeof client.navigate === "function") {
              client.navigate(targetUrl);
            }
            return;
          }
        }
        if (self.clients.openWindow) {
          return self.clients.openWindow(targetUrl);
        }
      })
  );
});
