const CACHE_NAME = "axon-client-static-v1";
const BRAND_ASSETS = ["/axon-client-icon.svg", "/axon-client-icon-192.png", "/axon-client-icon-512.png"];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) => cache.addAll(BRAND_ASSETS).catch(() => undefined))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((key) => key.startsWith("axon-client-") && key !== CACHE_NAME)
            .map((key) => caches.delete(key))
        )
      )
      .then(() => self.clients.claim())
  );
});

// Pushes contain generic copy only. Private app data is never cached by this worker.
self.addEventListener("push", (event) => {
  let payload = {};
  try {
    payload = event.data ? event.data.json() : {};
  } catch {
    payload = { title: "Axon Client", body: "Você tem uma nova atualização no portal." };
  }

  const title = typeof payload.title === "string" ? payload.title : "Axon Client";
  const body = typeof payload.body === "string" ? payload.body : "Há uma atualização importante no seu portal.";
  const tag = typeof payload.tag === "string" ? payload.tag : "axon-client-notification";
  const targetUrl = typeof payload.url === "string" && payload.url.startsWith("/axon-client")
    ? payload.url
    : "/axon-client";

  event.waitUntil(
    self.registration.showNotification(title, {
      body,
      icon: "/axon-client-icon-192.png",
      badge: "/axon-client-icon-192.png",
      tag,
      renotify: false,
      data: { url: targetUrl }
    })
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const requested = event.notification.data && typeof event.notification.data.url === "string"
    ? event.notification.data.url
    : "/axon-client";
  const safePath = requested.startsWith("/axon-client") ? requested : "/axon-client";
  const destination = new URL(safePath, self.location.origin).href;

  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((windows) => {
      for (const client of windows) {
        if (new URL(client.url).origin === self.location.origin) {
          if ("navigate" in client) void client.navigate(destination);
          return client.focus();
        }
      }
      return self.clients.openWindow(destination);
    })
  );
});

// Only public brand assets are cached. Authenticated HTML, client data,
// messages, reports and documents are deliberately excluded.
self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET") return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin || !BRAND_ASSETS.includes(url.pathname)) return;

  event.respondWith(caches.match(request).then((cached) => cached || fetch(request)));
});
