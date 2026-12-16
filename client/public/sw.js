const CACHE_NAME = "jalsuraksha-v1";
const APP_SHELL_URLS = [
  "/",
  "/index.html",
  "/pwa/manifest.json",
  "/pwa/icon.svg"
];

function isCacheableRequest(request) {
  if (request.method !== "GET") {
    return false;
  }
  const requestUrl = new URL(request.url);
  if (requestUrl.origin !== self.location.origin) {
    return false;
  }
  // Skip API calls so live water safety readings are never stale.
  if (requestUrl.pathname.startsWith("/api/")) {
    return false;
  }
  return true;
}

async function cacheAppShell() {
  const cache = await caches.open(CACHE_NAME);
  await cache.addAll(APP_SHELL_URLS);
}

async function removeOldCaches() {
  const keys = await caches.keys();
  const deletions = keys
    .filter(function (key) {
      return key !== CACHE_NAME;
    })
    .map(function (key) {
      return caches.delete(key);
    });
  await Promise.all(deletions);
}

async function fetchWithCacheFallback(request) {
  try {
    const networkResponse = await fetch(request);
    if (networkResponse && networkResponse.ok) {
      const cache = await caches.open(CACHE_NAME);
      cache.put(request, networkResponse.clone());
    }
    return networkResponse;
  } catch (err) {
    const cachedResponse = await caches.match(request);
    if (cachedResponse) {
      return cachedResponse;
    }
    if (request.mode === "navigate") {
      return caches.match("/index.html");
    }
    throw err;
  }
}

self.addEventListener("install", function (event) {
  event.waitUntil(cacheAppShell());
  self.skipWaiting();
});

self.addEventListener("activate", function (event) {
  event.waitUntil(removeOldCaches());
  self.clients.claim();
});

self.addEventListener("fetch", function (event) {
  if (!isCacheableRequest(event.request)) {
    return;
  }
  event.respondWith(fetchWithCacheFallback(event.request));
});
