const CACHE_NAME = "mantenimiento-soluciones-v9";
const ASSETS = [
  "./",
  "./bienvenida.html",
  "./index.html",
  "./app-shell.html",
  "./app-shell.css",
  "./app-shell.js",
  "./orden-servicio.js",
  "./orden-servicio.css",
  "./appcheck.js",
  "./contratistas.html",
  "./admin.html",
  "./manifest.json",
  "./logo-mantenimiento.png",
  "./icon-192.png",
  "./icon-512.png",
  "./icon-512-maskable.png"
];

self.addEventListener("install", (event) => {
  self.skipWaiting();
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(ASSETS)).catch(() => {})
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)))
    ).then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (event) => {
  if (event.request.method !== "GET") return;
  const url = new URL(event.request.url);
  if (url.origin !== location.origin) return;

  event.respondWith(
    fetch(event.request)
      .then((response) => {
        const clone = response.clone();
        caches.open(CACHE_NAME).then((cache) => cache.put(event.request, clone));
        return response;
      })
      .catch(() => caches.match(event.request))
  );
});
