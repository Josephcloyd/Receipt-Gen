/* Receipt Generator service worker: lets the app open and work with no internet.
 *
 * It only ever stores the app itself (the page, its scripts, styles, fonts and icons) from
 * this site. Receipts, logos and signatures never pass through it: they stay in the page.
 *
 * - The page: network first, so people online always get the latest version; the saved copy
 *   is used offline, or when the network takes too long (weak signal).
 * - /_next/static: cache first. File names change with every release, so this is never stale.
 * - Icons and the manifest: the saved copy, refreshed in the background.
 */
const CACHE = "receipt-generator-v1";
const PAGE = "/";
const SLOW_NETWORK_MS = 4000;
const STATIC_PREFIX = "/_next/static/";
const REFRESHED_PATHS = ["/icons/", "/manifest.webmanifest", "/icon.png", "/apple-icon.png"];

const isOwn = (url) => url.origin === self.location.origin;
const isStatic = (url) => url.pathname.startsWith(STATIC_PREFIX);
const isRefreshed = (url) => REFRESHED_PATHS.some((path) => url.pathname.startsWith(path));
const isStorable = (response) => response && response.ok && response.type === "basic";

async function store(request, response) {
  if (!isStorable(response)) return;
  const cache = await caches.open(CACHE);
  await cache.put(request, response);
}

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(CACHE)
      .then((cache) => cache.add(PAGE))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((key) => key !== CACHE).map((key) => caches.delete(key))))
      .then(() => self.clients.claim()),
  );
});

async function pageFromNetworkOrCache(request) {
  const cached = await caches.match(PAGE);
  const network = fetch(request).then(async (response) => {
    if (new URL(request.url).pathname === PAGE) await store(PAGE, response.clone());
    return response;
  });
  if (!cached) return network;
  const slow = new Promise((resolve) => setTimeout(() => resolve(cached), SLOW_NETWORK_MS));
  return Promise.race([network.catch(() => cached), slow]);
}

async function staticFromCacheOrNetwork(request) {
  const cached = await caches.match(request);
  if (cached) return cached;
  const response = await fetch(request);
  await store(request, response.clone());
  return response;
}

async function savedThenRefresh(request) {
  const cached = await caches.match(request);
  const refresh = fetch(request)
    .then(async (response) => {
      await store(request, response.clone());
      return response;
    })
    .catch(() => cached);
  return cached || refresh;
}

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (!isOwn(url)) return;

  if (request.mode === "navigate") {
    event.respondWith(pageFromNetworkOrCache(request));
  } else if (isStatic(url)) {
    event.respondWith(staticFromCacheOrNetwork(request));
  } else if (isRefreshed(url)) {
    event.respondWith(savedThenRefresh(request));
  }
});

/* Files the page loaded before this worker was in charge (the first visit), plus the fonts
 * its stylesheets point to, so a font that has not been used yet still works offline. */
async function warm(urls) {
  const cache = await caches.open(CACHE);
  const own = urls
    .map((href) => {
      try {
        return new URL(href, self.location.origin);
      } catch {
        return null;
      }
    })
    .filter((url) => url && isOwn(url) && (isStatic(url) || isRefreshed(url)));

  const fonts = [];
  for (const url of own) {
    if (!(await cache.match(url.href))) {
      const response = await fetch(url.href).catch(() => null);
      if (isStorable(response)) await cache.put(url.href, response.clone());
    }
    if (url.pathname.endsWith(".css")) {
      const css = await (await cache.match(url.href))?.text();
      for (const match of (css || "").matchAll(/url\(\s*["']?([^"')]+)["']?\s*\)/g)) {
        const font = new URL(match[1], url);
        if (isOwn(font) && isStatic(font)) fonts.push(font.href);
      }
    }
  }
  for (const href of fonts) {
    if (await cache.match(href)) continue;
    const response = await fetch(href).catch(() => null);
    if (isStorable(response)) await cache.put(href, response);
  }
}

self.addEventListener("message", (event) => {
  if (event.origin && event.origin !== self.location.origin) return;
  const data = event.data;
  if (data && data.type === "warm" && Array.isArray(data.urls)) {
    event.waitUntil(warm(data.urls.filter((url) => typeof url === "string")));
  }
});
