const CACHE_NAME = 'pata-parcel-__SW_VERSION__';
const STATIC_ASSETS = [
  '/',
  '/manifest.json',
];

// Install: precache core shell; wait for user click to activate if an older SW is controlling
self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(STATIC_ASSETS))
  );
  if (!self.registration.active) {
    self.skipWaiting();
  }
});

// Allow the UI banner ("Click to Install") to activate the waiting service worker
self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'SKIP_WAITING') {
    self.skipWaiting();
  }
});

// Activate: clean old caches
self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((cacheNames) =>
      Promise.all(
        cacheNames
          .filter((name) => name !== CACHE_NAME)
          .map((name) => caches.delete(name))
      )
    )
  );
  self.clients.claim();
});

// Fetch: network-first for navigation; never stale-cache hashed JS/CSS bundles
self.addEventListener('fetch', (event) => {
  const { request } = event;
  const url = new URL(request.url);

  // Skip non-GET requests and sw.js itself
  if (request.method !== 'GET') return;
  if (url.pathname === '/sw.js') return;

  // Skip Supabase API calls (always go to network)
  if (url.hostname.includes('supabase')) return;

  // For navigation requests: network-first with cache fallback
  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request)
        .then((response) => {
          const clone = response.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(request, clone));
          return response;
        })
        .catch(() => caches.match(request).then((res) => res || caches.match('/')))
    );
    return;
  }

  // For static images/icons/fonts only: stale-while-revalidate
  // (Hashed .js and .css bundles are handled by Vite + HTTP cache so updates apply immediately)
  if (url.pathname.match(/\.(png|jpg|jpeg|svg|webp|woff2?)$/)) {
    event.respondWith(
      caches.match(request).then((cached) => {
        const fetchPromise = fetch(request).then((response) => {
          const clone = response.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(request, clone));
          return response;
        });
        return cached || fetchPromise;
      })
    );
  }
});
