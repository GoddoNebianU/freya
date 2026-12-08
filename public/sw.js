/*
 * Freya service worker
 *
 * 策略：
 *   - 应用外壳（index.html）：network-first，离线回退到缓存
 *   - /api/data、/api/todos：network-first，离线回退到最近一次数据（只读浏览）
 *   - 静态资源（assets/*、图标、manifest）：stale-while-revalidate
 * 写入策略变更时递增 VERSION，旧缓存会在 activate 时清理。
 */
const VERSION = 'v2';
const SHELL_CACHE = `freya-shell-${VERSION}`;
const DATA_CACHE = `freya-data-${VERSION}`;
const ASSET_CACHE = `freya-assets-${VERSION}`;
const CACHE_PREFIX = 'freya-';
const LEGACY_CACHE_PREFIX = 'notebook-';
const MAX_ASSETS = 120;
const AUTH_BYPASS_PARAM = '__auth';

const SHELL_URLS = ['/'];
const ASSET_URLS = [
  '/manifest.webmanifest',
  '/icon.svg',
  '/favicon.ico',
  '/icons/icon-192.png',
  '/icons/icon-512.png',
  '/icons/maskable-512.png',
  '/icons/apple-touch-icon.png',
];

const offlineResponse = () =>
  new Response('离线，且没有可用的缓存。', {
    status: 503,
    headers: { 'Content-Type': 'text/plain; charset=utf-8' },
  });

const fetchWithTimeout = (request, ms) => {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), ms);
  return fetch(request, { signal: controller.signal }).finally(() => clearTimeout(timer));
};

const trimCache = async (cache, max) => {
  const keys = await cache.keys();
  if (keys.length <= max) return;
  await Promise.all(keys.slice(0, keys.length - max).map((key) => cache.delete(key)));
};

self.addEventListener('install', (event) => {
  event.waitUntil(
    (async () => {
      const [shell, assets] = await Promise.all([caches.open(SHELL_CACHE), caches.open(ASSET_CACHE)]);
      await Promise.allSettled([
        ...SHELL_URLS.map((url) => shell.add(new Request(url, { cache: 'reload' }))),
        ...ASSET_URLS.map((url) => assets.add(new Request(url, { cache: 'reload' }))),
      ]);

      const index = await shell.match('/');
      if (index) {
        const html = await index.text();
        const buildAssets = [...html.matchAll(/(?:src|href)="(\/assets\/[^"]+)"/g)].map((match) => match[1]);
        await Promise.allSettled(
          [...new Set(buildAssets)].map((url) => assets.add(new Request(url, { cache: 'reload' }))),
        );
      }

      await self.skipWaiting();
    })(),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      const keys = await caches.keys();
      await Promise.all(
        keys
          .filter(
            (key) =>
              (key.startsWith(CACHE_PREFIX) || key.startsWith(LEGACY_CACHE_PREFIX)) &&
              key !== SHELL_CACHE &&
              key !== DATA_CACHE &&
              key !== ASSET_CACHE,
          )
          .map((key) => caches.delete(key)),
      );
      await self.clients.claim();
    })(),
  );
});

async function networkFirst(event, request, cacheName, timeout) {
  const cache = await caches.open(cacheName);
  if (!self.navigator.onLine) return (await cache.match(request)) || offlineResponse();
  try {
    const response = await fetchWithTimeout(request, timeout);
    if (response.ok) event.waitUntil(cache.put(request, response.clone()));
    return response;
  } catch {
    return (await cache.match(request)) || offlineResponse();
  }
}

async function navigate(event, request) {
  const cache = await caches.open(SHELL_CACHE);
  if (!self.navigator.onLine) {
    return (await cache.match(request)) || (await cache.match('/')) || offlineResponse();
  }
  try {
    const response = await fetchWithTimeout(request, 5000);
    if (response.status === 401) {
      const bypass = new URL(request.url);
      bypass.searchParams.set(AUTH_BYPASS_PARAM, '1');
      return Response.redirect(bypass.href, 302);
    }
    if (response.ok) {
      event.waitUntil(cache.put(request, response.clone()));
      event.waitUntil(cache.put('/', response.clone()));
    }
    return response;
  } catch {
    return (await cache.match(request)) || (await cache.match('/')) || offlineResponse();
  }
}

async function staleWhileRevalidate(event, request, cacheName) {
  const cache = await caches.open(cacheName);
  const cached = await cache.match(request);
  const update = fetch(request)
    .then(async (response) => {
      if (response.ok) {
        await cache.put(request, response.clone());
        await trimCache(cache, MAX_ASSETS);
      }
      return response;
    })
    .catch(() => undefined);

  if (cached) {
    event.waitUntil(update);
    return cached;
  }
  return (await update) || offlineResponse();
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  // Service Worker 自身永远走网络，避免旧代码被缓存锁死
  if (url.pathname === '/sw.js') return;

  if (url.pathname.startsWith('/api/')) {
    // 写请求（POST/PATCH/DELETE）已在上面放行；这里只缓存只读的 GET 数据
    if (url.pathname === '/api/data' || url.pathname === '/api/todos') {
      event.respondWith(networkFirst(event, request, DATA_CACHE, 6000));
    }
    return;
  }

  if (request.mode === 'navigate') {
    if (url.searchParams.has(AUTH_BYPASS_PARAM) && self.navigator.onLine) return;
    event.respondWith(navigate(event, request));
    return;
  }

  event.respondWith(staleWhileRevalidate(event, request, ASSET_CACHE));
});
