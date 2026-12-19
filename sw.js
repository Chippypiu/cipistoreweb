/* CipiStore — service worker (PWA)
   Aturan:
   - HTML/CSS/JS: "jaringan dulu" (selalu coba versi terbaru; cache hanya cadangan saat offline) -> perubahan situs langsung terlihat.
   - Gambar/ikon/font: "cache dulu" (cepat, hemat kuota).
   - TIDAK pernah menyimpan: data Supabase/API, WhatsApp, permintaan selain GET, halaman invoice/lacak/admin (berisi data pesanan).
   Setiap kali mengubah daftar file di bawah, naikkan nomor VERSI. */
const VERSI = "cipistore-v2";
const SHELL = [
  "./", "index.html", "config.js", "manifest.json", "icon.png", "assets/icon-maskable-512.png",
  "assets/css/store.css", "assets/js/common.js", "assets/js/nav.js", "assets/js/store.js",
  "assets/icon-192.png", "assets/cipistore-logo.png", "assets/cipistore-mascot.webp", "assets/pattern-cipi.webp"
];
const PRIVAT = /\/(invoice|lacak|admin)(\/|\.html|$)/i;   // halaman berisi data pesanan: jangan di-cache

self.addEventListener("install", (e) => {
  e.waitUntil(
    caches.open(VERSI)
      .then((c) => Promise.all(SHELL.map((u) => c.add(u).catch(() => null))))   // satu file gagal tidak membatalkan instalasi
      .then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (e) => {
  e.waitUntil(
    caches.keys()
      .then((ks) => Promise.all(ks.filter((k) => k !== VERSI).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (e) => {
  const req = e.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;      // Supabase, jsDelivr, Google Fonts, WhatsApp: biarkan browser yang urus
  if (PRIVAT.test(url.pathname) || url.search.includes("t=")) return;   // halaman/aliran data pesanan: langsung ke jaringan

  const isDoc = req.mode === "navigate" || req.destination === "document" || /\.(html|css|js|json)$/i.test(url.pathname);
  if (isDoc) {
    // jaringan dulu, cache sebagai cadangan offline
    e.respondWith(
      fetch(req)
        .then((res) => { if (res && res.ok) { const salin = res.clone(); caches.open(VERSI).then((c) => c.put(req, salin)); } return res; })
        .catch(() => caches.match(req).then((r) => r || (req.mode === "navigate" ? caches.match("index.html") || caches.match("./") : Response.error())))
    );
    return;
  }
  // gambar/ikon/font lokal: cache dulu, lalu jaringan
  e.respondWith(
    caches.match(req).then((r) => r || fetch(req).then((res) => {
      if (res && res.ok) { const salin = res.clone(); caches.open(VERSI).then((c) => c.put(req, salin)); }
      return res;
    }))
  );
});
