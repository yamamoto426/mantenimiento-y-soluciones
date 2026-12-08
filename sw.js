const CACHE_NAME = "mantenimiento-shell-v4";
const CACHE_PREFIX = "mantenimiento-";
const APP_ASSETS = [
  "./",
  "./bienvenida.html",
  "./index.html",
  "./app-shell.html",
  "./app-shell.css",
  "./app-shell.js",
  "./admin.html",
  "./contratistas.html",
  "./manifest.json",
  "./icon-192.png",
  "./icon-512.png",
  "./icon-512-maskable.png"
];

self.addEventListener("install", event => {
  // Si un archivo falta, los demás se guardan igual: un solo 404 no debe impedir que la app se pueda instalar.
  event.waitUntil(
    caches.open(CACHE_NAME).then(cache => Promise.allSettled(APP_ASSETS.map(url => cache.add(url))))
  );
  self.skipWaiting();
});

self.addEventListener("activate", event => {
  event.waitUntil(
    caches.keys().then(keys =>
      Promise.all(
        keys
          .filter(k => k.startsWith(CACHE_PREFIX) && k !== CACHE_NAME)
          .map(k => caches.delete(k))
      )
    )
  );
  self.clients.claim();
});

/* Red primero para páginas propias; Firebase, mapas y otros orígenes van directo a la red. */
self.addEventListener("fetch", event => {
  const request = event.request;
  const url = new URL(request.url);
  if (request.method !== "GET" || url.origin !== self.location.origin) return;
  event.respondWith(
    fetch(request)
      .then(response => {
        if (response && response.ok) {
          const copy = response.clone();
          caches.open(CACHE_NAME).then(c => c.put(request, copy));
        }
        return response;
      })
      .catch(() => caches.match(request).then(cached => cached || caches.match("./bienvenida.html")))
  );
});
