// Minimal pass-through Service Worker for PWA installability.
// Intentionally avoids intercepting fetch requests so cross-origin video streams,
// Range requests, LiveKit WebSockets, and /api/ calls remain completely untouched.

self.addEventListener("install", () => {
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(self.clients.claim());
});
