/* TMC Chatz service worker: shows push notifications and opens the right chat when you tap one. */
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) => e.waitUntil(self.clients.claim()));

self.addEventListener("push", (event) => {
  let data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch {
    data = { title: "TMC Chatz", body: event.data ? event.data.text() : "" };
  }
  const options = {
    body: data.body || "",
    tag: data.tag || undefined,
    renotify: !!data.tag,
    icon: data.icon || "/icons/icon-192.png",
    badge: "/icons/favicon-48.png",
    data: { url: data.url || "/" },
    requireInteraction: data.kind === "call",
    vibrate: data.kind === "call" ? [300, 150, 300, 150, 300] : [120],
  };
  event.waitUntil(self.registration.showNotification(data.title || "TMC Chatz", options));
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const url = new URL(event.notification.data?.url || "/", self.location.origin).href;
  event.waitUntil((async () => {
    const tabs = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
    for (const tab of tabs) {
      if (new URL(tab.url).origin === self.location.origin) {
        await tab.focus();
        tab.postMessage({ type: "open", url });
        return;
      }
    }
    await self.clients.openWindow(url);
  })());
});
