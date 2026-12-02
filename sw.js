// Fokus — service worker: aplikasi tetap terbuka walau sinyal jelek,
// dan selalu mengambil versi terbaru.
// - Halaman (index.html): ambil dari internet dulu (lewati cache browser 10 menit
//   milik GitHub Pages); kalau sinyal jelek/terputus, pakai salinan tersimpan.
// - File lain (ikon, manifest): pakai salinan tersimpan, perbarui di belakang layar.
const CACHE = 'fokus-v16';
const SHELL = ['./', './index.html', './manifest.webmanifest', './icon-192.png', './icon-512.png', './apple-touch-icon.png'];
const NET_TIMEOUT = 4000;

self.addEventListener('install', (e) => {
  // cache: 'reload' → jangan ambil dari cache HTTP browser (bisa masih versi lama)
  e.waitUntil(
    caches.open(CACHE)
      .then((c) => c.addAll(SHELL.map((u) => new Request(u, { cache: 'reload' }))))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

function fresh(req) {
  return fetch(req.url, { cache: 'no-cache', credentials: 'same-origin' });
}

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== self.location.origin) return;
  const isPage = req.mode === 'navigate' || /\/(index\.html)?(\?.*)?$/.test(new URL(req.url).pathname + new URL(req.url).search);

  if (isPage) {
    // Jaringan dulu, dengan batas waktu → salinan tersimpan bila lambat/terputus
    e.respondWith(
      caches.open(CACHE).then((cache) => {
        const net = fresh(req).then((res) => {
          if (res && res.ok) cache.put('./index.html', res.clone());
          return res;
        });
        const fallback = () => cache.match('./index.html').then((hit) => hit || net);
        const timeout = new Promise((resolve) => setTimeout(resolve, NET_TIMEOUT)).then(fallback);
        return Promise.race([net.catch(fallback), timeout]);
      })
    );
    return;
  }

  e.respondWith(
    caches.open(CACHE).then((cache) =>
      cache.match(req).then((hit) => {
        const net = fresh(req)
          .then((res) => { if (res && res.ok) cache.put(req, res.clone()); return res; })
          .catch(() => hit);
        return hit || net;
      })
    )
  );
});
