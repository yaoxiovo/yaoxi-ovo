const CACHE_NAME = "yaoxi-home-v21-langcore-live2d";
const SHELL_CACHE = [
  "/",
  "/index.html",
  "/style.css?v=20-langcore-live2d",
  "/main.js?v=20-langcore-live2d",
  "/assets/live2d/susu-live2d-loader.js?v=5",
  "/assets/susu/mascot-happy-alpha.png",
  "/assets/susu/mascot-shy-alpha.png",
  "/assets/susu/mascot-sleepy-alpha.png",
  "/assets/susu/preview-wp-pc-1.webp",
  "/assets/susu/preview-wp-pc-2.webp",
  "/assets/susu/preview-wp-pc-3.webp",
  "/assets/susu/preview-intro-1.webp",
  "/assets/susu/preview-intro-2.webp",
  "/assets/susu/preview-intro-3.webp",
  "/assets/susu/preview-intro-4.webp",
  "/assets/susu/preview-intro-5.webp",
  "/assets/susu/preview-intro-6.webp",
  "/assets/susu/preview-wp-mobile-1.webp",
  "/assets/susu/preview-wp-mobile-2.webp",
  "/assets/susu/preview-wp-mobile-3.webp",
  "/assets/fonts/Inter-400-sub.woff2",
  "/assets/fonts/Inter-600-sub.woff2",
  "/assets/fonts/Inter-700-sub.woff2",
  "/assets/fonts/Outfit-500-sub.woff2",
  "/assets/fonts/Outfit-600-sub.woff2",
  "/assets/fonts/Outfit-700-sub.woff2",
  "/assets/fonts/remixicon-sub.woff2",
  "/favicon.jpg",
  "/site.webmanifest",
  "/robots.txt",
  "/sitemap.xml"
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(SHELL_CACHE))
  );
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((key) => key !== CACHE_NAME).map((key) => caches.delete(key)))
    )
  );
  self.clients.claim();
});

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") return;
  if (request.headers.has("range")) return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  if (request.mode === "navigate") {
    event.respondWith(networkFirst(request));
    return;
  }

  const isStaticAsset = /\.(?:css|js|json|png|jpg|jpeg|webp|avif|woff2|svg|ico|txt|xml)$/i.test(url.pathname);
  if (!isStaticAsset) return;

  event.respondWith(staleWhileRevalidate(request));
});

async function networkFirst(request) {
  const cache = await caches.open(CACHE_NAME);
  try {
    const response = await fetch(request);
    if (response && response.ok) {
      cache.put(request, response.clone());
    }
    return response;
  } catch (error) {
    const cached = await cache.match(request);
    if (cached) return cached;
    return cache.match("/index.html");
  }
}

async function staleWhileRevalidate(request) {
  const cache = await caches.open(CACHE_NAME);
  const cached = await cache.match(request);

  const networkFetch = fetch(request)
    .then((response) => {
      if (response && response.ok && response.type === "basic") {
        cache.put(request, response.clone());
      }
      return response;
    })
    .catch(() => null);

  if (cached) {
    networkFetch.catch(() => null);
    return cached;
  }

  const networkResponse = await networkFetch;
  if (networkResponse) return networkResponse;

  return new Response("Offline", {
    status: 503,
    statusText: "Service Unavailable",
    headers: { "content-type": "text/plain; charset=utf-8" }
  });
}