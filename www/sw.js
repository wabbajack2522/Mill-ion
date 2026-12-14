// App shell cache so the game opens instantly, works offline and installs as an app.
// Always tries the network first (bypassing the browser's 10-minute HTTP cache) so a new upload
// shows up on the next launch; the cache is only the offline fallback.
// Card data always comes live from Scryfall; card images are cached as you see them.
const VERSION = 21;
const SHELL = "million-shell-v" + VERSION, IMG = "million-img-v1";
const FILES = ["./", "index.html", "style.css", "app.js", "fx.js", "sfx.js", "prompts.js", "manifest.webmanifest",
  "millnum.woff2", "millnum-bold.woff2", "millnum-big.woff2",
  "icon.svg", "icon-192.png", "icon-512.png",
  "card_draw.wav", "retro2.wav", "retro3.wav", "retro4.wav", "retro5.wav",
  "retro6.wav", "retro7.wav", "retro10.wav"];
self.addEventListener("install", e => {
  // add files one by one so a single missing file can't stop the update installing
  e.waitUntil(caches.open(SHELL).then(c => Promise.all(FILES.map(f => c.add(new Request(f, { cache: "reload" })).catch(() => {})))));
  self.skipWaiting();
});
self.addEventListener("activate", e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== SHELL && k !== IMG).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener("fetch", e => {
  if (e.request.method !== "GET") return;
  const u = new URL(e.request.url);
  if (u.hostname === "api.scryfall.com") return; // always live
  if (u.hostname === "cards.scryfall.io") {
    e.respondWith(caches.open(IMG).then(async c => (await c.match(e.request)) || fetch(e.request).then(r => { c.put(e.request, r.clone()).catch(() => {}); return r; })));
    return;
  }
  if (u.origin !== location.origin) return;
  const live = e.request.mode === "navigate" ? fetch(e.request) : fetch(new Request(e.request.url, { cache: "no-cache" }));
  e.respondWith(live.then(r => {
    if (r.ok && r.status === 200) { const copy = r.clone(); caches.open(SHELL).then(c => c.put(e.request, copy)).catch(() => {}); }
    return r;
  }).catch(() => caches.match(e.request, { ignoreSearch: true })));
});
