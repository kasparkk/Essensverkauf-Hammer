// Service Worker: hält alle Dateien der App vor, damit sie auch ohne Netz
// startet (Festplatz, Turnhalle, Funkloch).
//
// Bei JEDER Änderung an einer der Dateien unten CACHE_VERSION hochzählen,
// sonst bekommen installierte Apps die neue Fassung nie zu sehen.
const CACHE_VERSION = "essensverkauf-v2";

const APP_FILES = [
  "./",
  "index.html",
  "style.css",
  "app.js",
  "logo.svg",
  "icon.svg",
  "apple-touch-icon.png",
  "icon-192.png",
  "icon-512.png",
  "manifest.webmanifest",
];

self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(CACHE_VERSION).then((cache) => cache.addAll(APP_FILES)));
  // Kein skipWaiting() hier: die Seite fragt erst, ob jetzt aktualisiert
  // werden darf, damit niemand mitten im Kassieren neu geladen wird.
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE_VERSION).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("message", (event) => {
  if (event.data === "skip-waiting") self.skipWaiting();
});

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET" || new URL(request.url).origin !== self.location.origin) return;

  event.respondWith(
    caches.match(request, { ignoreSearch: true }).then((cached) => {
      if (cached) return cached;
      return fetch(request).catch(() => {
        // Ohne Netz: Seitenaufrufe bekommen die App-Startseite.
        if (request.mode === "navigate") return caches.match("index.html");
        return Response.error();
      });
    }),
  );
});
