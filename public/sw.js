/*
 * TMC Chatz service worker.
 *  - Push notifications: show them, and open the right chat when you tap one.
 *  - Offline & fast start: keeps a copy of the app itself (the "shell") so it opens straight away,
 *    even with no connection, and checks for a newer copy in the background each time it opens.
 *    Pictures you've already seen are kept too, so saved chats still show them offline.
 * Chat data and live messages never go through here (they use /api and the WebSocket).
 */
const SHELL = "tmc-shell-v1";
const MEDIA = "tmc-media-v1";
const MAX_MEDIA = 400; // pictures kept for offline (oldest go first)
const MAX_MEDIA_BYTES = 5 * 1024 * 1024; // bigger files aren't kept
const SHELL_FILES = [
  "/", "/app.js", "/style.css", "/newlook.css", "/identity.css", "/theme.js", "/i18n.js", "/icons.js", "/changelog.json",
  "/icons/logo.svg", "/icons/icon-192.png", "/icons/favicon-48.png",
  "/fonts/inter-latin-wght-normal.woff2", "/fonts/inter-latin-wght-italic.woff2", "/fonts/sora-latin-wght-normal.woff2",
  "/fonts/jetbrains-mono-latin-wght-normal.woff2",
];
const isShell = (url) => url.origin === self.location.origin && (SHELL_FILES.includes(url.pathname) || url.pathname.startsWith("/fonts/") || url.pathname.startsWith("/icons/"));

self.addEventListener("install", (event) => {
  self.skipWaiting();
  // best effort: one missing file shouldn't stop the rest being kept
  event.waitUntil(caches.open(SHELL).then((c) => Promise.all(SHELL_FILES.map((f) => c.add(new Request(f, { cache: "reload" })).catch(() => {})))));
});
self.addEventListener("activate", (event) => {
  event.waitUntil((async () => {
    for (const k of await caches.keys()) if (k.startsWith("tmc-") && k !== SHELL && k !== MEDIA) await caches.delete(k);
    await self.clients.claim();
  })());
});

/** fetch the newest shell; true if anything changed */
let refreshing = null;
function refreshShell() {
  refreshing ||= (async () => {
    const cache = await caches.open(SHELL);
    let changed = false;
    await Promise.all(SHELL_FILES.map(async (f) => {
      try {
        const res = await fetch(new Request(f, { cache: "no-cache" }));
        if (!res.ok) return;
        const old = await cache.match(f);
        const tag = (r) => r && (r.headers.get("etag") || `${r.headers.get("last-modified")}|${r.headers.get("content-length")}`);
        if (!old || tag(old) !== tag(res)) {
          if (old) changed = true;
          await cache.put(f, res);
        }
      } catch { /* offline: keep what we have */ }
    }));
    return changed;
  })().finally(() => { refreshing = null; });
  return refreshing;
}
async function tellClients(msg) {
  for (const c of await self.clients.matchAll({ type: "window" })) c.postMessage(msg);
}

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  // pictures and files: they never change once uploaded, so keep a copy
  if (url.pathname.startsWith("/api/media/") && !req.headers.has("range")) {
    event.respondWith((async () => {
      const cache = await caches.open(MEDIA);
      const hit = await cache.match(req, { ignoreSearch: true });
      if (hit) return hit;
      const res = await fetch(req);
      const size = Number(res.headers.get("content-length") || 0);
      if (res.ok && res.status === 200 && size && size <= MAX_MEDIA_BYTES && /^image\//.test(res.headers.get("content-type") || "")) {
        event.waitUntil((async () => {
          await cache.put(req, res.clone());
          const keys = await cache.keys();
          for (const k of keys.slice(0, Math.max(0, keys.length - MAX_MEDIA))) await cache.delete(k);
        })());
      }
      return res;
    })());
    return;
  }
  if (url.pathname.startsWith("/api/") || url.pathname.startsWith("/download")) return; // always live

  // language files: the newest when online, the kept copy when not
  if (url.origin === self.location.origin && url.pathname.startsWith("/i18n/")) {
    event.respondWith((async () => {
      const cache = await caches.open(SHELL);
      try {
        const res = await fetch(req);
        if (res.ok) event.waitUntil(cache.put(url.pathname, res.clone()));
        return res;
      } catch (e) {
        const hit = await cache.match(url.pathname);
        if (hit) return hit;
        throw e;
      }
    })());
    return;
  }

  // the app itself: straight from the copy, then check for a newer one in the background
  const isApp = req.mode === "navigate" && (url.pathname === "/" || url.pathname === "/index.html");
  if (isApp || (req.mode !== "navigate" && isShell(url))) {
    const key = isApp ? "/" : url.pathname;
    event.respondWith((async () => {
      const cache = await caches.open(SHELL);
      const hit = await cache.match(key);
      if (hit) {
        if (isApp) event.waitUntil(refreshShell().then((changed) => changed && tellClients({ type: "shell-updated" })));
        return hit;
      }
      const res = await fetch(req);
      if (res.ok) event.waitUntil(cache.put(key, res.clone()));
      return res;
    })());
  }
});

// the page asks for the newest copy before it reloads for an update
self.addEventListener("message", (event) => {
  if (event.data?.type === "refresh-shell") {
    event.waitUntil(refreshShell().then((changed) => event.source?.postMessage({ type: "shell-refreshed", changed })));
  }
});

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
