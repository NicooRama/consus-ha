/* Service worker de Consus Home.
 * - Páginas (navegación): primero la red; sin conexión, la última versión guardada de la app.
 * - /assets/ (archivos con hash, no cambian nunca): primero la caché.
 * - Íconos, manifest y demás archivos estáticos: la caché al instante y se actualiza por detrás.
 * - /api/ (Home Assistant) y cualquier otro origen: no se tocan, siempre van directo a la red.
 * Para forzar una limpieza total, cambiá VERSION. */
const VERSION = 'v1';
const SHELL = `consus-shell-${VERSION}`;
const ASSETS = `consus-assets-${VERSION}`;
const MAX_ASSETS = 80;
const PRECACHE = ['/', '/manifest.webmanifest', '/favicon.svg', '/icon-192.png', '/icon-512.png'];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(SHELL).then((c) => c.addAll(PRECACHE)).then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith('consus-') && k !== SHELL && k !== ASSETS).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname.startsWith('/api/')) return;

  if (req.mode === 'navigate') {
    event.respondWith(networkFirstPage(req));
  } else if (url.pathname.startsWith('/assets/')) {
    event.respondWith(cacheFirst(req));
  } else {
    event.respondWith(staleWhileRevalidate(req));
  }
});

async function networkFirstPage(req) {
  const cache = await caches.open(SHELL);
  try {
    const res = await fetch(req);
    // La app es de una sola página: guardamos el HTML como "/" para cualquier ruta.
    if (res.ok && res.headers.get('content-type')?.includes('text/html')) cache.put('/', res.clone());
    return res;
  } catch (err) {
    const cached = await cache.match('/');
    if (cached) return cached;
    throw err;
  }
}

async function cacheFirst(req) {
  const cache = await caches.open(ASSETS);
  const cached = await cache.match(req);
  if (cached) return cached;
  const res = await fetch(req);
  if (res.ok) {
    await cache.put(req, res.clone());
    trim(cache);
  }
  return res;
}

async function staleWhileRevalidate(req) {
  const cache = await caches.open(SHELL);
  const cached = await cache.match(req);
  const fresh = fetch(req)
    .then((res) => {
      if (res.ok) cache.put(req, res.clone());
      return res;
    })
    .catch(() => cached);
  return cached || fresh;
}

/** Los builds viejos dejan archivos con hash que ya no se usan: borramos los más antiguos. */
async function trim(cache) {
  const keys = await cache.keys();
  for (let i = 0; i < keys.length - MAX_ASSETS; i++) await cache.delete(keys[i]);
}
