// Pixel-art effects: dithered deep-library background, screen wipes, card de-pixelate reveals,
// milled-card bursts, the home-screen library, and the side-view mill on correct answers.
window.FX = (() => {
"use strict";
const PX = 2;                                   // one background art pixel = 2 CSS px
const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
const MANA = ["#f8f1d8", "#4aa3e8", "#b3a6cf", "#ec5a3c", "#3fae6a"];
const lerp = (a, b, t) => a + (b - a) * t;
const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const easeOut = t => 1 - (1 - t) ** 3, easeInOut = t => t < .5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2;
const hex = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
const mixA = (A, B, t) => A.map((v, i) => lerp(v, B[i], t));
const rgb = A => `rgb(${A.map(Math.round).join(",")})`;
const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5].map(v => (v + 0.5) / 16 - 0.5);
const SKY = [hex("#3a2b6b"), hex("#110b28"), hex("#18122e"), hex("#05040b")];
function canvas(w, h) { const c = document.createElement("canvas"); c.width = w; c.height = h; return c; }

/* ---------- background world ---------- */
const bg = document.getElementById("bg"), g = bg.getContext("2d");
const wipe = document.getElementById("wipe"), w = wipe.getContext("2d");
let W = 0, H = 0, motes = [], falling = [], dust = [], depth = 0, depthShown = 0, last = performance.now();
let sky = null, skyKey = "";
function size() {
  W = Math.ceil(innerWidth / PX); H = Math.ceil(innerHeight / PX);
  bg.width = W; bg.height = H; wipe.width = W; wipe.height = H; skyKey = "";
  motes = Array.from({ length: Math.round(W * H / 420) }, () => ({
    x: Math.random() * W, y: Math.random() * H, v: 2 + Math.random() * 7, c: MANA[Math.random() * 5 | 0],
    p: Math.random() * 6.28, big: Math.random() < 0.14 }));
  dust = Array.from({ length: Math.round(W * H / 900) }, () => ({ x: Math.random() * W, y: Math.random() * H, v: 0.6 + Math.random() * 1.4, p: Math.random() * 6.28 }));
}
// Dithered gradient (4x4 Bayer, 14 colour steps) — rebuilt only when the dive depth changes a notch.
function buildSky(d) {
  const key = W + "x" + H + ":" + Math.round(d * 30);
  if (key === skyKey) return; skyKey = key;
  sky = sky && sky.width === W && sky.height === H ? sky : canvas(W, H);
  const sc = sky.getContext("2d"), img = sc.createImageData(W, H), px = img.data;
  const top = mixA(SKY[0], SKY[1], d), bot = mixA(SKY[2], SKY[3], d), STEPS = 14;
  const pal = Array.from({ length: STEPS + 1 }, (_, i) => mixA(top, bot, i / STEPS));
  for (let y = 0; y < H; y++) {
    const t = (y / H) ** 0.85 * STEPS;
    for (let x = 0; x < W; x++) {
      const c = pal[clamp(Math.floor(t + BAYER[(y & 3) * 4 + (x & 3)] + 0.5), 0, STEPS)], i = (y * W + x) * 4;
      px[i] = c[0]; px[i + 1] = c[1]; px[i + 2] = c[2]; px[i + 3] = 255;
    }
  }
  sc.putImageData(img, 0, 0);
}
// a tiny 10x14 milled card, face up, in a random mana frame
const MINI = MANA.map(col => { const c = canvas(10, 14), x = c.getContext("2d");
  x.fillStyle = "#0c0805"; x.fillRect(1, 0, 8, 14); x.fillRect(0, 1, 10, 12);
  x.fillStyle = col; x.fillRect(1, 1, 8, 12);
  x.fillStyle = "#efe6d2"; x.fillRect(2, 2, 6, 1);
  x.fillStyle = "#6fb4d8"; x.fillRect(2, 4, 6, 3); x.fillStyle = "#4f8f5c"; x.fillRect(2, 6, 6, 1);
  x.fillStyle = "#e9dfc7"; x.fillRect(2, 8, 6, 4); x.fillStyle = "#9b8f78"; x.fillRect(3, 9, 4, 1); x.fillRect(3, 11, 3, 1);
  return c; });
function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000); last = now;
  depthShown += (depth - depthShown) * Math.min(1, dt * 2.2);           // smooth dive
  const d = Math.min(1, depthShown / 700);
  buildSky(d); g.drawImage(sky, 0, 0);
  // light shafts from the surface, fading as you sink
  if (d < 0.95) {
    g.save(); g.globalAlpha = 0.05 * (1 - d);
    for (let k = 0; k < 4; k++) {
      const x0 = ((k * 0.29 + now / 60000) % 1.3 - 0.15) * W, sw = W * (0.08 + 0.05 * Math.sin(now / 3000 + k));
      g.fillStyle = "#cbb8ff"; g.beginPath(); g.moveTo(x0, 0); g.lineTo(x0 + sw, 0); g.lineTo(x0 + sw * 0.4 + H * 0.35, H); g.lineTo(x0 - sw * 0.2 + H * 0.35, H); g.fill();
    }
    g.restore();
  }
  // strata: edges of milled cards drifting past as you sink
  const off = (depthShown * 1.6 + now / 1000 * 2.4) % 24;
  for (let y = -24; y < H + 24; y += 24) {
    const yy = Math.round(y - off + 24), row = Math.round((y + depthShown * 1.6) / 24);
    for (let x = ((row * 37) % 23) - 23; x < W; x += 23) {
      g.fillStyle = `rgba(239,230,210,${0.05 + d * 0.02})`; g.fillRect(x, yy, 12, 1);
      g.fillStyle = "rgba(0,0,0,.12)"; g.fillRect(x, yy + 1, 12, 1);
    }
  }
  // slow dust
  g.fillStyle = "rgba(203,184,255,.18)";
  for (const p of dust) { if (!reduce) { p.y -= p.v * dt; p.x += Math.sin(now / 2400 + p.p) * dt * 0.8; } if (p.y < 0) { p.y = H; p.x = Math.random() * W; } g.fillRect(Math.round(p.x), Math.round(p.y), 1, 1); }
  // rising mana motes; big ones are twinkling crosses
  for (const m of motes) {
    if (!reduce) { m.y -= m.v * dt; m.x += Math.sin(now / 900 + m.p) * dt * 2.2; }
    if (m.y < -3) { m.y = H + 3; m.x = Math.random() * W; }
    const x = Math.round(m.x), y = Math.round(m.y), tw = 0.5 + 0.5 * Math.sin(now / 320 + m.p * 3);
    g.fillStyle = m.c; g.globalAlpha = 0.35 + 0.55 * tw;
    g.fillRect(x, y, 1, 1);
    if (m.big) { g.globalAlpha = 0.25 + 0.45 * tw; g.fillRect(x - 1, y, 1, 1); g.fillRect(x + 1, y, 1, 1); g.fillRect(x, y - 1, 1, 1); g.fillRect(x, y + 1, 1, 1);
      if (tw > 0.85) { g.globalAlpha = 0.3; g.fillRect(x - 2, y, 1, 1); g.fillRect(x + 2, y, 1, 1); g.fillRect(x, y - 2, 1, 1); g.fillRect(x, y + 2, 1, 1); } }
  }
  g.globalAlpha = 1;
  // milled cards tumbling down, flipping smoothly
  for (let i = falling.length - 1; i >= 0; i--) {
    const c = falling[i]; c.vy += 120 * dt; c.vx *= 1 - dt * 0.6; c.x += c.vx * dt; c.y += c.vy * dt; c.f += dt * c.spin;
    if (c.y > H + 16) { falling.splice(i, 1); continue; }
    const cw = Math.max(1, Math.round(10 * Math.abs(Math.cos(c.f)))), x = Math.round(c.x - cw / 2), y = Math.round(c.y);
    g.fillStyle = "rgba(0,0,0,.25)"; g.fillRect(x + 1, y + 2, cw, 14);
    if (Math.cos(c.f) > 0) g.drawImage(c.img, x, y, cw, 14);
    else { g.fillStyle = "#0c0805"; g.fillRect(x, y, cw, 14); if (cw > 2) { g.fillStyle = "#5b3d2a"; g.fillRect(x + 1, y + 1, cw - 2, 12); g.fillStyle = "#c27a3e"; g.fillRect(x + (cw >> 1) - (cw > 5), y + 5, 1 + (cw > 5) * 2, 4); } }
  }
  requestAnimationFrame(frame);
}

/* ---------- pixel screen wipe (diagonal, eased) ---------- */
let wiping = false;
function transition(swap) {
  if (reduce || wiping) { swap(); return; }
  wiping = true;
  const C = 6, cols = Math.ceil(W / C), rows = Math.ceil(H / C);
  const cells = []; for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) cells.push([c, r, (c + r) / (cols + rows) * 0.75 + Math.random() * 0.25]);
  const T = 190; let start = performance.now(), phase = 0;
  (function step(now) {
    const p = easeInOut(clamp((now - start) / T));
    w.clearRect(0, 0, W, H);
    for (const [c, r, k] of cells) {
      // each cell grows from its centre instead of popping in
      const a = phase === 0 ? clamp((p - k * 0.85) / 0.15) : 1 - clamp((p - k * 0.85) / 0.15);
      if (a <= 0) continue;
      const sz = Math.ceil(C * a), o = (C - sz) >> 1;
      w.fillStyle = (c + r) & 1 ? "#0b0818" : "#0e0a20"; w.fillRect(c * C + o, r * C + o, sz, sz);
    }
    if (now - start < T) return requestAnimationFrame(step);
    if (phase === 0) { phase = 1; swap(); start = performance.now(); return requestAnimationFrame(step); }
    w.clearRect(0, 0, W, H); wiping = false;
  })(start);
}

/* ---------- card art: de-pixelate into view ---------- */
const cache = new Map();
function load(src) {
  if (!cache.has(src)) cache.set(src, new Promise((res, rej) => {
    const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = src;
    setTimeout(() => rej(new Error("slow")), 12000);        // give up eventually so the name shows instead
  }).catch(e => { cache.delete(src); throw e; }));
  return cache.get(src);
}
async function reveal(cv, src, dur = 720) {
  const token = (cv._t = (cv._t || 0) + 1);
  const ctx = cv.getContext("2d");
  const dpr = Math.min(2, devicePixelRatio || 1);
  cv.width = Math.round(cv.clientWidth * dpr) || 300; cv.height = Math.round(cv.width * 680 / 488);
  ctx.fillStyle = "#0e0a1d"; ctx.fillRect(0, 0, cv.width, cv.height);
  ctx.fillStyle = "#b2a8d4"; ctx.textAlign = "center"; ctx.font = `${Math.round(cv.width / 14)}px "MillNum", "Pixelify Sans", monospace`;
  ctx.fillText("Summoning…", cv.width / 2, cv.height / 2);
  let img; try { img = await load(src); } catch { return false; }
  if (cv._t !== token) return true;
  const tmp = canvas(1, 1), t = tmp.getContext("2d");
  const LEVELS = reduce ? [] : [4, 6, 8, 11, 15, 20, 27, 36, 48, 64, 86, 116, 156];
  const t0 = performance.now();
  return new Promise(done => (function step(now) {
    if (cv._t !== token) return done(true);
    const p = clamp((now - t0) / dur), k = Math.floor(easeOut(p) * (LEVELS.length + 1));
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
  (function step(now) { const p = clamp((now - t0) / dur), e = easeOut(p);
    el.textContent = Math.round(lerp(from, to, e)); if (p < 1) requestAnimationFrame(step); })(t0);
}

/* ---------- detailed card back sprite (used by the home-screen library) ---------- */
function cardBackSprite(cw, ch) {
  const c = canvas(cw, ch), x = c.getContext("2d");
  x.fillStyle = "#0c0805"; x.fillRect(1, 0, cw - 2, ch); x.fillRect(0, 1, cw, ch - 2);
  x.fillStyle = "#6b4a33"; x.fillRect(1, 1, cw - 2, ch - 2);                          // border
  x.fillStyle = "#8a6446"; x.fillRect(1, 1, cw - 2, 1); x.fillRect(1, 1, 1, ch - 2);  // bevel light
  x.fillStyle = "#3d2717"; x.fillRect(cw - 2, 2, 1, ch - 3); x.fillRect(2, ch - 2, cw - 3, 1);
  x.fillStyle = "#2e1d11"; x.fillRect(3, 3, cw - 6, ch - 6);                          // panel
  for (let y = 0; y < ch; y++) for (let xx = 0; xx < cw; xx++) {
    const dx = (xx + 0.5 - cw / 2) / (cw * 0.36), dy = (y + 0.5 - ch / 2) / (ch * 0.37), r = dx * dx + dy * dy;
    if (r >= 1) continue;
    const ring = r < 0.12 ? "#f6c27a" : r < 0.2 ? "#e8a35b" : r < 0.36 ? "#c27a3e" : r < 0.55 ? "#9a5a2e" : r < 0.78 ? "#74452a" : "#5a341f";
    x.fillStyle = ring; x.fillRect(xx, y, 1, 1);
  }
  // swirl highlights on the oval
  x.fillStyle = "#ffe3ad"; x.fillRect(Math.round(cw / 2) - 2, Math.round(ch / 2) - 3, 2, 1); x.fillRect(Math.round(cw / 2) - 3, Math.round(ch / 2) - 2, 1, 2);
  // corner pips in the five colours
  [[4, 4], [cw - 5, 4], [4, ch - 5], [cw - 5, ch - 5]].forEach(([a, b], i) => { x.fillStyle = MANA[i + 1]; x.fillRect(a, b, 1, 1); });
  return c;
}

/* ---------- bending a card sprite: draw it in 1px columns with a curl ---------- */
// bend > 0 curls the right-hand (leading) edge up; the left edge stays put.
function drawBent(c, img, bend) {
  const iw = img.width, ih = img.height;
  if (Math.abs(bend) < 0.3) { c.drawImage(img, -iw / 2, -ih / 2); return; }
  for (let x = 0; x < iw; x++) { const u = x / (iw - 1), dy = -bend * u * u + bend * 0.35 * u;
    c.drawImage(img, x, 0, 1, ih, -iw / 2 + x, -ih / 2 + Math.round(dy), 1, ih); }
}
// peel curl as a card is pulled off (peaks early), then a springy wobble
const bendAt = p => 7 * Math.sin(clamp(p / 0.2) * Math.PI / 2) * Math.exp(-Math.max(0, p - 0.2) * 7) + 2.2 * Math.sin(p * 24) * Math.exp(-p * 4) * clamp(p / 0.12);

/* ---------- home hero: a library with cards being milled off the top ---------- */
function hero(cv) {
  if (cv._running) return; cv._running = true;               // one loop at a time; it sleeps while the home screen is hidden
  const HW = 112, HH = 80, c = cv.getContext("2d"); cv.width = HW; cv.height = HH;
  const BACK = cardBackSprite(24, 34), FACE = MANA.map(col => { const f = canvas(24, 34), x = f.getContext("2d");
    x.fillStyle = "#0c0805"; x.fillRect(1, 0, 22, 34); x.fillRect(0, 1, 24, 32); x.fillStyle = col; x.fillRect(1, 1, 22, 32);
    x.fillStyle = "#efe6d2"; x.fillRect(3, 3, 18, 3); x.fillStyle = "#6fb4d8"; x.fillRect(3, 7, 18, 9); x.fillStyle = "#4f8f5c"; x.fillRect(3, 13, 18, 3);
    x.fillStyle = "#e9dfc7"; x.fillRect(3, 18, 18, 13); x.fillStyle = "#9b8f78"; for (let y = 20; y < 30; y += 3) x.fillRect(5, y, 13 - (y % 4), 1);
    return f; });
  const sparks = [];
  c.imageSmoothingEnabled = false;
  (function step(now) {
    if (!cv.isConnected || !cv.offsetParent || document.hidden) { cv._running = false; return; }
    c.clearRect(0, 0, HW, HH);
    const sx = 44, sy = 34;                                               // top card position
    c.fillStyle = "rgba(0,0,0,.35)"; c.fillRect(sx - 3, sy + 42, 30, 2); c.fillRect(sx - 1, sy + 44, 26, 1);
    for (let i = 8; i >= 1; i--) {                                        // page edges of the stack
      c.fillStyle = i % 2 ? "#cdbf9f" : "#a8997a"; c.fillRect(sx + 1, sy + 33 + i, 22, 1);
      c.fillStyle = "#5d5141"; c.fillRect(sx, sy + 33 + i, 1, 1); c.fillRect(sx + 23, sy + 33 + i, 1, 1);
    }
    c.drawImage(BACK, sx, sy);
    if (!reduce) for (let k = 0; k < 2; k++) {                            // cards arcing off, flipping face-up
      const p = ((now / 1700) + k / 2) % 1, e = easeInOut(Math.min(1, p / 0.85));
      if (p > 0.85) continue;
      const x = sx + e * 50, y = sy - Math.sin(e * Math.PI) * 24 + e * e * 10, flip = Math.cos(e * Math.PI);
      c.save(); c.translate(Math.round(x + 12), Math.round(y + 17)); c.rotate(e * 0.9); c.scale(Math.max(0.06, Math.abs(flip)), 1);
      drawBent(c, flip > 0 ? BACK : FACE[k * 2 % 5], bendAt(p / 0.85) * (flip > 0 ? 1 : -1)); c.restore();
      if (Math.random() < 0.25) sparks.push({ x: x + 12, y: y + 17, t0: now, c: MANA[Math.random() * 5 | 0] });
    }
    for (let i = sparks.length - 1; i >= 0; i--) {                         // sparkle trail
      const s = sparks[i], a = (now - s.t0) / 600; if (a > 1) { sparks.splice(i, 1); continue; }
      c.globalAlpha = 1 - a; c.fillStyle = s.c; c.fillRect(Math.round(s.x), Math.round(s.y - a * 6), 1, 1); c.globalAlpha = 1;
    }
    requestAnimationFrame(step);
  })(performance.now());
}

/* ---------- the mill: side view of the library, edges peel off until the answer is on top ---------- */
const CW = 72, CH = 100;                                 // card size in art pixels (matches the reveal card)
let millCv = null;
// n cards sit above the answer. Seen edge-on, each card is a one-pixel line.
function mill(cardEl, n, onCount, done) {
  if (reduce || !n) { done(null); return () => {}; }
  if (!millCv) { millCv = document.createElement("canvas"); millCv.id = "millCv"; document.body.appendChild(millCv); }
  const r = cardEl.getBoundingClientRect(), s = r.width / CW;
  const MW = Math.ceil(innerWidth / s), MH = Math.ceil(innerHeight / s), ox = Math.round(r.left / s), oy = r.top / s;
  millCv.width = MW; millCv.height = MH; millCv.hidden = false;
  const c = millCv.getContext("2d");
  const BELOW = 14, base = Math.round(oy + CH - 8), ansY = base - BELOW - 1;
  const tone = Array.from({ length: n + BELOW + 2 }, () => ["#e4d9bd", "#d6caa9", "#cbbd9b", "#ddd1b3"][Math.random() * 4 | 0]);
  let above = n, milled = 0, next = performance.now() + 180, gap = 190, flying = [], puffs = [], sparks = [], endAt = 0, finished = false;
  const finish = () => { if (finished) return; finished = true; millCv.hidden = true; done((ansY - oy) * s); };
  const px = (x, y, col) => { c.fillStyle = col; c.fillRect(Math.round(x), Math.round(y), 1, 1); };
  function edge(y, col, k) {                                            // one card seen side-on
    c.fillStyle = col; c.fillRect(ox + 2, y, CW - 4, 1);
    c.fillStyle = "#8d8068"; c.fillRect(ox + 1, y, 1, 1); c.fillStyle = "#6a5e4b"; c.fillRect(ox, y, 1, 1);         // rounded, shaded ends
    c.fillStyle = "#f3ead3"; c.fillRect(ox + CW - 2, y, 1, 1); c.fillStyle = "#7d7060"; c.fillRect(ox + CW - 1, y, 1, 1);
    if (k % 7 === 3) { c.fillStyle = "rgba(0,0,0,.08)"; c.fillRect(ox + 8 + (k * 13) % 40, y, 10, 1); }              // wear
  }
  (function step(now) {
    if (finished) return;
    if (above > 0 && now >= next) {                                      // peel the top card off
      const y = ansY - above, dir = Math.random() < 0.8 ? 1 : -1;
      flying.push({ t0: now, y, dir, tilt: 0.3 + Math.random() * 0.45, dur: 430 + Math.random() * 120 });
      for (let k = 0; k < 4; k++) puffs.push({ x: ox + (dir > 0 ? CW - 4 : 4) + (Math.random() - 0.5) * 6, y: y - 1, vx: dir * (6 + Math.random() * 14), vy: -6 - Math.random() * 10, t0: now });
      above--; milled++; onCount(milled);
      gap = Math.max(38, gap * 0.87); next = now + gap;
      if (!above) endAt = now + 320;
    }
    c.clearRect(0, 0, MW, MH);
    // soft shadow under the deck
    for (let k = 0; k < 4; k++) { c.fillStyle = `rgba(0,0,0,${0.32 - k * 0.07})`; c.fillRect(ox - 3 - k * 2, base + 1 + k, CW + 6 + k * 4, 1); }
    // the library under the answer, darkening toward the bottom
    for (let k = 0; k < BELOW; k++) { edge(base - k, tone[k], k); c.fillStyle = `rgba(20,12,30,${0.03 * (BELOW - k) / 2})`; c.fillRect(ox, base - k, CW, 1); }
    // the answer: a glowing gold edge
    const lift = endAt && now > endAt ? easeOut(clamp((now - endAt) / 160)) * 5 : 0;
    const ay = Math.round(ansY - lift), pulse = 0.5 + 0.5 * Math.sin(now / 140);
    c.fillStyle = `rgba(242,201,76,${0.10 + 0.10 * pulse})`; c.fillRect(ox - 3, ay - 3, CW + 6, 7);
    c.fillStyle = `rgba(255,224,138,${0.18 + 0.15 * pulse})`; c.fillRect(ox - 1, ay - 1, CW + 2, 3);
    c.fillStyle = "#f2c94c"; c.fillRect(ox + 1, ay, CW - 2, 1);
    c.fillStyle = `rgba(255,248,214,${0.5 + 0.5 * pulse})`; c.fillRect(ox + 4 + Math.round((now / 9) % (CW - 12)), ay, 4, 1);  // glint sweeping along it
    px(ox, ay, "#a8842a"); px(ox + CW - 1, ay, "#a8842a");
    if (Math.random() < 0.35) sparks.push({ x: ox + Math.random() * CW, y: ay, t0: now, v: 8 + Math.random() * 14 });
    // cards still on top of it (the top one catches the light)
    for (let k = 1; k <= above; k++) edge(ansY - k, k === above ? "#f3ead3" : tone[BELOW + k], BELOW + k);
    if (above) { c.fillStyle = "rgba(255,255,255,.25)"; c.fillRect(ox + 2, ansY - above, CW - 4, 1); }
    // gold sparks drifting up from the answer
    for (let i = sparks.length - 1; i >= 0; i--) {
      const sp = sparks[i], a = (now - sp.t0) / 700; if (a > 1) { sparks.splice(i, 1); continue; }
      c.globalAlpha = 1 - a; px(sp.x + Math.sin(a * 6 + sp.x) * 1.5, sp.y - 2 - a * sp.v, a < 0.4 ? "#fff3c4" : "#f2c94c"); c.globalAlpha = 1;
    }
    // paper dust where a card peels off
    for (let i = puffs.length - 1; i >= 0; i--) {
      const pf = puffs[i], a = (now - pf.t0) / 380; if (a > 1) { puffs.splice(i, 1); continue; }
      c.globalAlpha = 0.7 * (1 - a); px(pf.x + pf.vx * a, pf.y + pf.vy * a + 14 * a * a, "#efe6d2"); c.globalAlpha = 1;
    }
    // milled cards: edges lifting off, tilting and tumbling away
    for (let i = flying.length - 1; i >= 0; i--) {
      const f = flying[i], p = (now - f.t0) / f.dur;
      if (p >= 1) { flying.splice(i, 1); continue; }
      // the card slides off more slowly at first: its leading end peels up while the rest is still on the deck
      const e = easeInOut(clamp((p - 0.12) / 0.88)), cx = ox + CW / 2 + f.dir * e * (CW * 0.95);
      const cy = f.y - Math.sin(Math.min(1, p * 1.3) * Math.PI) * 18 + p * p * 44;
      const a = f.dir * f.tilt * easeInOut(p), ca = Math.cos(a), sa = Math.sin(a);
      // bend: a peel curl that peaks as it comes free, then springs back with a damped wobble
      const peel = 12 * Math.sin(clamp(p / 0.22) * Math.PI / 2) * Math.exp(-Math.max(0, p - 0.22) * 9);
      const wobble = 3.2 * Math.sin(p * 26) * Math.exp(-p * 3.2) * clamp(p / 0.15);
      const flutter = 1.4 * Math.sin(p * 15 + f.tilt * 9) * clamp((p - 0.3) / 0.2);
      c.globalAlpha = p > 0.65 ? 1 - (p - 0.65) / 0.35 : 1;
      let prev = null;
      for (let k = -CW / 2; k < CW / 2; k++) {
        const u = (k + CW / 2) / (CW - 1), lead = f.dir > 0 ? u : 1 - u;     // 0 = trailing end, 1 = leading end
        const bend = -peel * lead * lead - wobble * (lead - 0.5) * (lead - 0.5) * 4 + flutter * (1 - (2 * u - 1) ** 2);
        const x = cx + k * ca - sa * bend, y = cy + k * sa + ca * bend;
        const end = k < -CW / 2 + 2 || k > CW / 2 - 3, col = end ? "#8d8068" : (bend < -3 ? "#fff8e6" : "#efe6d2");
        px(x, y, col);
        if (prev && Math.abs(Math.round(y) - Math.round(prev)) > 1) px(x, (y + prev) / 2, col);   // keep the curve unbroken
        if (!end && (k & 3) === 0) px(x - sa, y + ca, "rgba(0,0,0,.25)");                          // underside shadow
        prev = y;
      }
      c.globalAlpha = 1;
    }
    if (endAt && now > endAt + 170 && !flying.length) return finish();
    requestAnimationFrame(step);
  })(performance.now());
  return finish;                                                          // call to skip ahead
}

/* ---------- api ---------- */
addEventListener("resize", size); size(); requestAnimationFrame(frame);
return {
  transition, reveal, countTo, hero, reduce, load, mill,
  setDepth(v) { depth = v; },
  burst(n, col = "#efe6d2") { if (reduce) return;
    const img = MINI[Math.max(0, MANA.indexOf(col))] || MINI[Math.random() * 5 | 0];
    for (let i = 0; i < n; i++) falling.push({ x: W * (0.25 + Math.random() * 0.5), y: -16 - Math.random() * 50, vx: (Math.random() - 0.5) * 70, vy: Math.random() * 20,
      f: Math.random() * 6.28, spin: 5 + Math.random() * 6, img: MINI[Math.random() * 5 | 0] || img }); },
};
})();
