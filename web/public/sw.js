/*
 * Privacy-preserving App Shell Service Worker for Worker Grievance Case Wallet.
 *
 * Security & privacy rules enforced strictly:
 * 1. NEVER cache `/api/*` requests, private case data, recordings, transcripts, or evidence files.
 * 2. NEVER perform background audio uploads or consent-bypassing synchronization.
 * 3. Cache ONLY static app-shell assets (`/`, `/index.html`, manifest, icons, static Vite JS/CSS).
 */

const SHELL_CACHE = "wgw-app-shell-v1";
const PRECACHE_URLS = [
  "/",
  "/index.html",
  "/manifest.webmanifest",
  "/icons/icon.svg",
  "/icons/icon-192.png",
  "/icons/icon-512.png",
  "/icons/apple-touch-icon.png",
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(SHELL_CACHE).then((cache) => cache.addAll(PRECACHE_URLS))
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((key) => key !== SHELL_CACHE)
            .map((staleKey) => caches.delete(staleKey))
        )
      )
      .then(() => self.clients.claim())
  );
});

self.addEventListener("message", (event) => {
  if (event.data && event.data.type === "SKIP_WAITING") {
    self.skipWaiting();
  }
});

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") {
    return;
  }

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) {
    return;
  }

  // Strictly bypass caching for ALL API and dynamic case/audio/evidence routes.
  if (url.pathname.startsWith("/api/")) {
    return;
  }

  // Navigation requests: network-first for fresh HTML shell, fallback to cached index.html offline.
  if (request.mode === "navigate") {
    event.respondWith(
      fetch(request)
        .then((response) => {
          if (response.ok) {
            const copy = response.clone();
            caches.open(SHELL_CACHE).then((cache) => cache.put("/index.html", copy));
          }
          return response;
        })
        .catch(() => caches.match("/index.html"))
    );
    return;
  }

  // Same-origin static assets (JS/CSS/icons/manifest): network-first with static shell cache fallback.
  event.respondWith(
    fetch(request)
      .then((response) => {
        if (response.ok) {
          const copy = response.clone();
          caches.open(SHELL_CACHE).then((cache) => cache.put(request, copy));
        }
        return response;
      })
      .catch(() => caches.match(request))
  );
});
