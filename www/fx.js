// Pixel-art effects: low-res background world, screen wipes, card de-pixelate reveals, milled-card bursts.
window.FX = (() => {
"use strict";
const PX = 4;                                   // one art pixel = 4 CSS px
const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
const MANA = ["#f8f1d8", "#4aa3e8", "#9a8fb0", "#ec5a3c", "#3fae6a"];
const lerp = (a, b, t) => a + (b - a) * t;
const hex = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
const mixA = (A, B, t) => A.map((v, i) => lerp(v, B[i], t));
const rgb = A => `rgb(${A.map(Math.round).join(",")})`;
const SKY = [hex("#33265e"), hex("#0d0920"), hex("#16112a"), hex("#040309")];

/* ---------- background world ---------- */
const bg = document.getElementById("bg"), g = bg.getContext("2d");
let W = 0, H = 0, motes = [], falling = [], depth = 0, depthShown = 0, last = performance.now();
function size() {
  W = Math.ceil(innerWidth / PX); H = Math.ceil(innerHeight / PX);
  bg.width = W; bg.height = H; wipe.width = W; wipe.height = H;
  motes = Array.from({ length: Math.round(W * H / 260) }, () => ({ x: Math.random() * W, y: Math.random() * H, v: 1.5 + Math.random() * 4, c: MANA[Math.random() * 5 | 0], p: Math.random() * 6 }));
}
function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000); last = now;
  depthShown += (depth - depthShown) * Math.min(1, dt * 2.5);           // smooth dive
  const d = Math.min(1, depthShown / 700);
  // banded water-column gradient (quantised = pixel look)
  const BANDS = 9;
  for (let y = 0; y < H; y++) {
    const t = Math.floor((y / H) * BANDS) / BANDS;
    g.fillStyle = rgb(mixA(mixA(SKY[0], SKY[1], d), mixA(SKY[2], SKY[3], d), t));
    g.fillRect(0, y, W, 1);
  }
  // strata: edges of milled cards scrolling past as you sink
  const off = (depthShown * 0.9 + now / 1000 * 1.2) % 12;
  g.fillStyle = `rgba(255,255,255,${0.035 + d * 0.02})`;
  for (let y = -12; y < H; y += 12) { const yy = Math.round(y - off + 12); for (let x = (yy / 12 & 1) * 3; x < W; x += 7) g.fillRect(x, yy, 4, 1); }
  // rising mana motes (twinkle on 2 frames)
  for (const m of motes) {
    if (!reduce) { m.y -= m.v * dt; m.x += Math.sin(now / 900 + m.p) * dt * 1.2; }
    if (m.y < -2) { m.y = H + 2; m.x = Math.random() * W; }
    g.fillStyle = m.c; g.globalAlpha = 0.45 + 0.35 * ((now / 400 + m.p) % 2 < 1);
    g.fillRect(Math.round(m.x), Math.round(m.y), 1, 1);
  }
  g.globalAlpha = 1;
  // milled cards tumbling down
  for (let i = falling.length - 1; i >= 0; i--) {
    const c = falling[i]; c.vy += 60 * dt; c.x += c.vx * dt; c.y += c.vy * dt; c.f += dt * 10;
    if (c.y > H + 8) { falling.splice(i, 1); continue; }
    const x = Math.round(c.x), y = Math.round(c.y), flat = (c.f | 0) % 4 === 1;   // 4-frame flip
    g.fillStyle = "#0c0805"; flat ? g.fillRect(x - 2, y, 5, 2) : g.fillRect(x - 1, y - 2, 4, 5);
    g.fillStyle = (c.f | 0) % 4 < 2 ? c.col : "#6b4a33";
    flat ? g.fillRect(x - 1, y, 3, 1) : g.fillRect(x, y - 1, 2, 3);
  }
  requestAnimationFrame(frame);
}

/* ---------- pixel screen wipe ---------- */
const wipe = document.getElementById("wipe"), w = wipe.getContext("2d");
let wiping = false;
function transition(swap) {
  if (reduce || wiping) { swap(); return; }
  wiping = true;
  const C = 6, cols = Math.ceil(W / C), rows = Math.ceil(H / C);
  const cells = []; for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) cells.push([c, r, (c + r) / (cols + rows) * 0.7 + Math.random() * 0.3]);
  const T = 170; let start = performance.now(), phase = 0;
  w.fillStyle = "#0a0716";
  (function step(now) {
    const p = Math.min(1, (now - start) / T);
    w.clearRect(0, 0, W, H);
    for (const [c, r, k] of cells) if (phase === 0 ? k <= p : k > p) w.fillRect(c * C, r * C, C, C);
    if (p < 1) return requestAnimationFrame(step);
    if (phase === 0) { phase = 1; swap(); start = performance.now(); return requestAnimationFrame(step); }
    w.clearRect(0, 0, W, H); wiping = false;
  })(start);
}

/* ---------- card art: de-pixelate into view ---------- */
const cache = new Map();
function load(src) {
  if (!cache.has(src)) cache.set(src, new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = src; }));
  return cache.get(src);
}
async function reveal(cv, src, dur = 650) {
  const token = (cv._t = (cv._t || 0) + 1);
  const ctx = cv.getContext("2d");
  const dpr = Math.min(2, devicePixelRatio || 1);
  cv.width = Math.round(cv.clientWidth * dpr) || 300; cv.height = Math.round(cv.width * 680 / 488);
  ctx.fillStyle = "#0e0a1d"; ctx.fillRect(0, 0, cv.width, cv.height);
  let img; try { img = await load(src); } catch { return false; }
  if (cv._t !== token) return true;
  const tmp = document.createElement("canvas"), t = tmp.getContext("2d");
  const LEVELS = reduce ? [] : [5, 8, 12, 18, 27, 40, 60, 90];
  const t0 = performance.now();
  return new Promise(done => (function step(now) {
    if (cv._t !== token) return done(true);
    const k = Math.floor((now - t0) / dur * (LEVELS.length + 1));
    if (k >= LEVELS.length) { ctx.imageSmoothingEnabled = true; ctx.drawImage(img, 0, 0, cv.width, cv.height); return done(true); }
    const lw = LEVELS[k], lh = Math.round(lw * 680 / 488);
    tmp.width = lw; tmp.height = lh; t.drawImage(img, 0, 0, lw, lh);
    ctx.imageSmoothingEnabled = false; ctx.drawImage(tmp, 0, 0, cv.width, cv.height);
    requestAnimationFrame(step);
  })(t0));
}

/* ---------- numbers that count up ---------- */
function countTo(el, to, dur = 700) {
  const from = +el.textContent || 0; if (reduce || from === to) { el.textContent = to; return; }
  const t0 = performance.now();
  (function step(now) { const p = Math.min(1, (now - t0) / dur), e = 1 - (1 - p) ** 3;
    el.textContent = Math.round(lerp(from, to, e)); if (p < 1) requestAnimationFrame(step); })(t0);
}

/* ---------- home hero: a library being milled ---------- */
function cardBack(c, x, y) {             // 12x16 pixel card back
  c.fillStyle = "#0c0805"; c.fillRect(x + 1, y, 10, 16); c.fillRect(x, y + 1, 12, 14);
  c.fillStyle = "#5b3d2a"; c.fillRect(x + 1, y + 1, 10, 14);
  c.fillStyle = "#3a2516"; c.fillRect(x + 2, y + 2, 8, 12);
  c.fillStyle = "#a2582a"; c.fillRect(x + 4, y + 4, 4, 8); c.fillRect(x + 3, y + 5, 6, 6);
  c.fillStyle = "#e8a35b"; c.fillRect(x + 5, y + 6, 2, 4); c.fillRect(x + 4, y + 7, 4, 2);
}
function hero(cv) {
  const c = cv.getContext("2d"); cv.width = 56; cv.height = 40;
  (function step(now) {
    if (!cv.isConnected) return;
    c.clearRect(0, 0, 56, 40);
    c.fillStyle = "rgba(0,0,0,.35)"; c.fillRect(14, 36, 24, 2);
    for (let i = 0; i < 6; i++) cardBack(c, 20 - i % 2, 20 - i * 1);           // the stack
    if (!reduce) for (let k = 0; k < 2; k++) {                                  // two cards milling off in arcs
      const p = ((now / 1400) + k / 2) % 1, x = Math.round(20 + p * 34), y = Math.round(14 - Math.sin(p * Math.PI) * 12 + p * p * 22);
      if (p < 0.85) cardBack(c, x, y);
    }
    // sparkle above the stack (2-frame)
    c.fillStyle = MANA[(now / 500 | 0) % 5]; const s = (now / 250 | 0) % 2;
    c.fillRect(25, 8 - s, 1, 1); c.fillRect(24 + s, 9, 1, 1); c.fillRect(26 - s, 9, 1, 1); c.fillRect(25, 10 + s, 1, 1);
    requestAnimationFrame(step);
  })(performance.now());
}

/* ---------- api ---------- */
addEventListener("resize", size); size(); requestAnimationFrame(frame);
return {
  transition, reveal, countTo, hero, reduce, load,
  setDepth(v) { depth = v; },
  burst(n, col = "#efe6d2") { if (reduce) return;
    for (let i = 0; i < n; i++) falling.push({ x: W * (0.3 + Math.random() * 0.4), y: -4 - Math.random() * 20, vx: (Math.random() - 0.5) * 30, vy: Math.random() * 10, f: Math.random() * 4, col }); },
};
})();
