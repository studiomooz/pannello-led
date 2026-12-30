// Prima la rete, così gli aggiornamenti arrivano subito; senza rete usa l'ultima copia.
const CACHE = "pannello-led";
const FILES = ["./", "style.css", "manifest.webmanifest", "icon-192.png", ...["app", "ble", "protocol", "codec", "render", "font", "animations", "games", "weather", "dial", "clock", "trip", "solo", "bots", "mix"].map((n) => `js/${n}.js`)];
self.addEventListener("install", (e) => { self.skipWaiting(); e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES))); });
self.addEventListener("activate", (e) => e.waitUntil(self.clients.claim()));
self.addEventListener("fetch", (e) => {
  if (e.request.method !== "GET" || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith(fetch(e.request).then((r) => { if (r.ok) { const copy = r.clone(); caches.open(CACHE).then((c) => c.put(e.request, copy)); } return r; })
    .catch(() => caches.match(e.request, { ignoreSearch: true }).then((r) => r || Response.error())));
});
