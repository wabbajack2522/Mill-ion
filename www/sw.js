// App shell cache so the game opens instantly and installs as an app.
// Card data always comes live from Scryfall; card images are cached as you see them.
const SHELL = "million-shell-v13", IMG = "million-img-v1";
const FILES = ["./", "index.html", "style.css", "app.js", "fx.js", "sfx.js", "sounds/card_draw.wav", "sounds/retro2.wav", "sounds/retro3.wav", "sounds/retro4.wav", "sounds/retro5.wav", "sounds/retro6.wav", "sounds/retro7.wav", "sounds/retro10.wav", "prompts.js", "manifest.webmanifest", "icons/icon.svg", "icons/icon-192.png", "icons/icon-512.png"];
self.addEventListener("install", e => { e.waitUntil(caches.open(SHELL).then(c => c.addAll(FILES))); self.skipWaiting(); });
self.addEventListener("activate", e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== SHELL && k !== IMG).map(k => caches.delete(k)))));
  self.clients.claim();
});
self.addEventListener("fetch", e => {
  const u = new URL(e.request.url);
  if (u.hostname === "api.scryfall.com") return; // always live
  if (u.hostname === "cards.scryfall.io") {
    e.respondWith(caches.open(IMG).then(async c => (await c.match(e.request)) || fetch(e.request).then(r => { c.put(e.request, r.clone()); return r; })));
    return;
  }
  if (u.origin === location.origin) {
    e.respondWith(fetch(e.request).then(r => { caches.open(SHELL).then(c => c.put(e.request, r.clone())); return r; }).catch(() => caches.match(e.request)));
  }
});
