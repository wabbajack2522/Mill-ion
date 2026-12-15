(() => {
"use strict";
const SFX = window.SFX || { on: false, play() {}, answer() {}, toggle() { return false; }, test() {} };

/* ---------- config ---------- */
const API = "https://api.scryfall.com";
const BASE = "game:paper -is:funny -t:basic -t:token -t:emblem -layout:art_series";
const ROUND = 7, SECONDS = 30, PENALTY = 3, MAX_RANK = 32000;
const LAUNCH = new Date(2026, 11, 12); // Daily #1
const TIERS = [
  { name: "Staple",            pts: 10,  max: 0.03, color: "var(--t1)", hex: "#a07a52", emo: "🟫", note: "Everyone's first thought." },
  { name: "Common",            pts: 25,  max: 0.15, color: "var(--t2)", hex: "#c9ced4", emo: "⬜", note: "A solid, popular pick." },
  { name: "Uncommon",          pts: 45,  max: 0.35, color: "var(--t3)", hex: "#8fd0ff", emo: "🟦", note: "Getting into the binder." },
  { name: "Rare",              pts: 65,  max: 0.60, color: "var(--t4)", hex: "#f2c94c", emo: "🟨", note: "Most players wouldn't name this." },
  { name: "Mythic",            pts: 85,  max: 0.90, color: "var(--t5)", hex: "#ff7a3d", emo: "🟧", note: "Deep in the bulk box." },
  { name: "One in a Mill-ion", pts: 100, max: 2,    color: "var(--t6)", hex: "#c084ff", emo: "🟪", note: "Almost nobody plays this card." },
];
const RANKS = [[0,"Draft Chaff"],[150,"Kitchen-Table Mage"],[300,"FNM Regular"],[420,"Store Champion"],[520,"Pro Tour Hopeful"],[600,"Hall of Famer"],[670,"Planeswalker"]];

/* ---------- helpers ---------- */
const $ = s => document.querySelector(s);
const esc = s => String(s).replace(/[&<>"']/g, c => ({ "&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;" }[c]));
const store = {
  get(k, d) { try { const v = localStorage.getItem("million:" + k); return v ? JSON.parse(v) : d; } catch { return d; } },
  set(k, v) { try { localStorage.setItem("million:" + k, JSON.stringify(v)); } catch {} },
};
const todayKey = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,"0")}-${String(d.getDate()).padStart(2,"0")}`; };
const dayNumber = () => { const d = new Date(); d.setHours(0,0,0,0); return Math.round((d - LAUNCH) / 864e5) + 1; };
function rng(seed) { let a = 0; for (const c of seed) a = Math.imul(a ^ c.charCodeAt(0), 2654435761) >>> 0;
  return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
function pick(n, rand) { const idx = PROMPTS.map((_, i) => i);
  for (let i = idx.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [idx[i], idx[j]] = [idx[j], idx[i]]; }
  return idx.map(i => PROMPTS[i]); }
const tierFor = p => TIERS.find(t => p < t.max);
const imgOf = c => c.image_uris?.normal || c.card_faces?.[0]?.image_uris?.normal || "";

/* ---------- Scryfall (polite: ~10 req/s max) ---------- */
// Scryfall's limits: /cards/search and /cards/named allow 2 requests a second, everything else 10.
// A 429 locks us out for 30 s, so stay safely under: 520 ms between heavy calls, 110 ms otherwise.
// Answers are cached for the session so repeated lookups never hit the API twice.
const lastCall = { heavy: 0, light: 0 }, cache = new Map();
async function sf(path, signal, retried = false) {
  if (cache.has(path)) return cache.get(path);
  const lane = /^\/cards\/(search|named|random|collection)/.test(path) ? "heavy" : "light", gap = lane === "heavy" ? 520 : 110;
  const wait = Math.max(0, lastCall[lane] + gap - Date.now()); lastCall[lane] = Date.now() + wait;
  if (wait) await new Promise(r => setTimeout(r, wait));
  const res = await fetch(API + path, { signal: signal || AbortSignal.timeout(8000), headers: { Accept: "application/json" } });
  // a server hiccup: wait a moment and try once more (never retry a 429 — that only extends the lockout)
  if (res.status >= 500 && !retried) { await new Promise(r => setTimeout(r, 900)); return sf(path, signal, true); }
  const body = await res.json().catch(() => ({}));
  const out = { ok: res.ok, status: res.status, body };
  if (res.ok || res.status === 404) cache.set(path, out);
  return out;
}
const searchPath = (q, extra = "") => `/cards/search?unique=cards&order=edhrec&dir=asc&q=${encodeURIComponent(`(${q}) ${BASE} ${extra}`.trim())}`;

/* ---------- state ---------- */
let G = null; // current game
let timerId = null, acCtl = null, acTimer = null, acSel = -1;

// Back button (Android, browsers): return to the home screen instead of leaving the game.
let inApp = false;
function show(id, after) {
  if (id !== "home" && !inApp) { try { history.pushState({ mill: 1 }, ""); inApp = true; } catch {} }
  else if (id === "home" && inApp) { inApp = false; try { history.back(); } catch {} }
  const cur = document.querySelector(".screen.active");
  const swap = () => { document.querySelectorAll(".screen").forEach(s => s.classList.toggle("active", s.id === id)); window.scrollTo(0, 0); if (id === "home") FX.hero($("#hero")); after?.(); };
  cur?.id === id ? swap() : FX.transition(swap);
}
document.addEventListener("click", e => { const g = e.target.closest("[data-go]"); if (g) { if (g.dataset.go === "home") renderHome(); show(g.dataset.go); } });

/* ---------- home ---------- */
function renderHome() {
  const s = store.get("stats", { played: 0, best: 0, streak: 0, last: null });
  const daily = store.get("daily", {});
  const done = daily.key === todayKey();
  $("#btnDaily").textContent = done ? `Daily #${dayNumber()} — see result` : `Daily Dig #${dayNumber()}`;
  $("#stats").innerHTML = s.played ? `<div><b>${s.played}</b>digs</div><div><b>${s.best}</b>best</div><div><b>${s.streak}</b>daily streak</div>` : "";
}
$("#tierList").innerHTML = TIERS.map(t => `<div class="tier"><i style="background:${t.color}"></i>${t.name}<span>${t.pts} cards milled</span></div>`).join("");
$("#btnHow").onclick = () => show("how");
const paintSound = () => { $("#btnSound").textContent = !window.SFX ? "Sound unavailable (sfx.js missing)" : SFX.on ? "Sound: on" : "Sound: off"; $("#btnSound").setAttribute("aria-pressed", SFX.on); };
$("#btnSound").onclick = () => { if (SFX.toggle()) SFX.test(); paintSound(); }; paintSound();
$("#btnDaily").onclick = () => {
  const daily = store.get("daily", {});
  if (daily.key === todayKey()) { G = daily.game; renderEnd(); return; }
  start(true);
};
$("#btnEndless").onclick = () => start(false);
$("#btnAgain").onclick = () => start(false);
$("#btnQuit").onclick = () => { stopTimer(); G = null; FX.setDepth(0); renderHome(); show("home"); };

/* ---------- game flow ---------- */
// Daily Dig: every player gets the same 7 questions, and the days work through one shuffled order of ALL
// questions, so nothing repeats until every question has been used (456 questions → 65 days).
// Order questions by a hash of their own text, so adding a new question only slots it in:
// every other question keeps its place in the schedule.
function hashOf(s) { let h = 2166136261; for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619); return (h ^ h >>> 15) >>> 0; }
function stableOrder(seed) { return PROMPTS.map(p => [hashOf(seed + "|" + p.t), p]).sort((a, b) => a[0] - b[0]).map(x => x[1]); }
function cycleOrder(c, perCycle) {
  const order = stableOrder("mill-ion-daily-cycle-" + c);
  if (c === 0) return order;
  // questions from the last month of the previous cycle go to the back, so a question never returns within weeks
  const prev = cycleOrder(c - 1, perCycle), late = Math.min(30, Math.floor(perCycle / 2));
  const recent = new Set(prev.slice((perCycle - late) * ROUND, perCycle * ROUND));
  return order.filter(p => !recent.has(p)).concat(order.filter(p => recent.has(p)));
}
function dailyDeck(day) {
  const perCycle = Math.floor(PROMPTS.length / ROUND), d = Math.max(0, day - 1);
  const order = cycleOrder(Math.floor(d / perCycle), perCycle), at = (d % perCycle) * ROUND;
  return order.slice(at, at + ROUND).concat(order.slice(perCycle * ROUND), order.slice(at + ROUND, perCycle * ROUND));
}
// Endless Dig: random, but questions you've seen recently go to the back of the deck.
function endlessDeck() {
  const seen = new Set(store.get("seen", [])), deck = pick(0, Math.random);
  return deck.filter(p => !seen.has(p.t)).concat(deck.filter(p => seen.has(p.t)));
}
function remember(prompts) {
  const seen = store.get("seen", []).filter(t => !prompts.some(p => p.t === t)).concat(prompts.map(p => p.t));
  store.set("seen", seen.slice(-Math.max(ROUND, PROMPTS.length - 4 * ROUND)));
}
function start(daily) {
  const deck = daily ? dailyDeck(dayNumber()) : endlessDeck();
  G = { daily, day: dayNumber(), prompts: deck.slice(0, ROUND), spare: deck.slice(ROUND), i: 0, total: 0, results: [], used: new Set() };
  remember(G.prompts);
  FX.setDepth(0); show("game"); loadPrompt();
}

async function loadPrompt() {
  const P = G.prompts[G.i];
  G.cur = { P, pool: null, total: 0, timeLeft: SECONDS, busy: false, done: false, locked: false };
  $("#btnSkip").disabled = false;
  $("#prog").innerHTML = G.prompts.map((_, k) => `<i class="${G.results[k]?.pts ? "hit" : k <= G.i ? "now" : ""}"></i>`).join("");
  FX.countTo($("#milled"), G.total);
  const pw = $(".promptwrap"); pw.classList.remove("enter"); void pw.offsetWidth; pw.classList.add("enter");
  $("#pnum").textContent = `Question ${G.i + 1} of ${ROUND}`;
  $("#promptText").textContent = P.t;
  $("#pool").textContent = "Shuffling the library…";
  $("#guess").placeholder = hintsAllowed() ? "Type a card name…" : "Type the full card name — no hints!";
  $("#guess").value = ""; closeSuggest(); hideOffer(); setFeedback(""); $("#peek").hidden = true;
  $("#timebar").style.transform = "scaleX(1)"; $("#timebar").classList.remove("low");
  const cur = G.cur;
  try {
    const r = await sf(searchPath(P.q));
    if (G?.cur !== cur) return;
    if (r.ok) { cur.pool = r.body.data || []; cur.total = r.body.total_cards || cur.pool.length; }
    else if ((r.status === 400 || r.status === 404) && G.spare.length) { G.prompts[G.i] = G.spare.shift(); return loadPrompt(); } // bad/empty prompt: swap it
  } catch {}
  if (G?.cur !== cur) return;
  $("#pool").textContent = cur.total ? `${cur.total.toLocaleString()} cards fit this question` : "Couldn't reach Scryfall — answers will still be checked.";
  startTimer(); $("#guess").focus();
}

function startTimer() {
  stopTimer();
  const cur = G.cur; let last = performance.now();
  const tick = now => {
    if (G?.cur !== cur || timerId === null) return;
    if (!cur.busy) cur.timeLeft -= (now - last) / 1000; last = now;
    paintTimer();
    if (cur.timeLeft <= 0) { stopTimer(); finishPrompt(null, "Time's up!"); return; }
    timerId = requestAnimationFrame(tick);
  };
  timerId = requestAnimationFrame(tick);
}
function paintTimer() { const f = Math.max(0, G.cur.timeLeft / SECONDS);
  $("#timebar").style.transform = `scaleX(${f})`; $("#timebar").classList.toggle("low", G.cur.timeLeft < 6); }
function stopTimer() { cancelAnimationFrame(timerId); timerId = null; }

function setFeedback(msg, cls = "") { const f = $("#feedback"); f.textContent = msg; f.className = "feedback " + cls; }
function peek(card, cap, kind = "miss") {
  const src = card && imgOf(card), f = $("#peek");
  if (!src) { f.hidden = true; return; }
  $("#peekCv").setAttribute("aria-label", card.name); $("#peekCap").textContent = cap;
  f.className = "peek " + kind; f.hidden = false; f.style.animation = "none"; void f.offsetWidth; f.style.animation = "";
  FX.reveal($("#peekCv"), src, 420);
}
const preload = src => Promise.race([FX.load(src).catch(() => {}), new Promise(r => setTimeout(r, 600))]);
// A rejected answer clears the box so the next guess starts fresh (the feedback line says what was wrong).
function clearGuess() { $("#guess").value = ""; closeSuggest(); acSel = -1; }
function penalize(msg) {
  setFeedback(msg, "bad"); clearGuess();
  G.cur.timeLeft -= PENALTY; paintTimer();
  const g = $("#guess"); g.classList.remove("shake"); void g.offsetWidth; g.classList.add("shake");
}

$("#guessForm").addEventListener("submit", e => {
  e.preventDefault();
  const items = [...$("#suggest").children];
  const name = acSel >= 0 && items[acSel] ? items[acSel].textContent : $("#guess").value.trim();
  if (name) guess(name, acSel >= 0);
});
// Pass is ignored while a guess is being checked or a correct card is being revealed.
$("#btnSkip").onclick = () => { const c = G?.cur; if (c && !c.done && !c.busy && !c.locked) { stopTimer(); finishPrompt(null, "Passed."); } };

/* ---------- spelling help ---------- */
const norm = x => x.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]/g, "");
const faces = nm => nm.includes(" // ") ? [nm, ...nm.split(" // ")] : [nm];
function dist(a, b) {                       // Damerau-Levenshtein (adjacent swaps count as 1)
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)]);
  for (let j = 1; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++) {
    const c = a[i - 1] === b[j - 1] ? 0 : 1;
    d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + c);
    if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
  }
  return d[a.length][b.length];
}
const gap = (input, nm) => Math.min(...faces(nm).map(f => dist(norm(input), norm(f))));
const allowed = input => Math.min(3, Math.max(1, Math.round(norm(input).length * 0.2)));   // "extremely close"
const isExact = (input, nm) => faces(nm).some(f => norm(f) === norm(input));

// Correctly spelled cards that are a typo away from `input` AND fit the current prompt.
async function closeFits(input, fuzzyCard, cur) {
  const cands = new Map();                              // name -> card object (if we have one)
  const add = (nm, obj) => { if (!cands.get(nm)) cands.set(nm, obj || null); };
  (cur.pool || []).forEach(c => add(c.name, c));
  if (fuzzyCard) add(fuzzyCard.name, fuzzyCard);
  const heads = new Set([input, input.slice(0, Math.max(3, Math.ceil(input.length / 2)))]);
  for (const h of heads) { try { const a = await sf(`/cards/autocomplete?q=${encodeURIComponent(h)}`); (a.body.data || []).forEach(nm => add(nm)); } catch {} }
  const lim = allowed(input);
  const close = [...cands].map(([nm, obj]) => ({ nm, obj, d: gap(input, nm) })).filter(x => x.d <= lim).sort((a, b) => a.d - b.d).slice(0, 8);
  if (!close.length) return [];
  const poolIds = new Set((cur.pool || []).map(c => c.oracle_id));
  const fits = close.filter(x => x.obj && poolIds.has(x.obj.oracle_id)).map(x => ({ card: x.obj, d: x.d }));
  const unknown = close.filter(x => !(x.obj && poolIds.has(x.obj.oracle_id)));
  if (unknown.length) {
    const q = unknown.map(x => `!"${x.nm.split(" // ")[0].replace(/"/g, "")}"`).join(" or ");
    const r = await sf(searchPath(cur.P.q, `(${q})`));
    if (r.ok) for (const c of r.body.data || []) fits.push({ card: c, d: gap(input, c.name) });
  }
  const seen = new Set();
  return fits.sort((a, b) => a.d - b.d).map(x => x.card)
    .filter(c => !G.used.has(c.oracle_id || c.name) && !seen.has(c.oracle_id) && seen.add(c.oracle_id)).slice(0, 3);
}

function offer(cards) {
  $("#dymList").innerHTML = cards.map((c, k) => `<button type="button" data-k="${k}">${esc(c.name)}</button>`).join("");
  $("#dymList").onclick = e => { const b = e.target.closest("button"); if (b) accept(G.cur, cards[+b.dataset.k]); };
  $("#dym").hidden = false;
  setFeedback("Close! Tap the right spelling.", "");
  peek(cards[0], "Did you mean this?", "ask");
}
const hideOffer = () => { $("#dym").hidden = true; $("#dymList").innerHTML = ""; };

async function accept(cur, hit) {
  if (G?.cur !== cur || cur.done || cur.locked) return;
  cur.locked = true; $("#btnSkip").disabled = true;           // the answer is in — nothing can undo it now
  hideOffer(); stopTimer(); closeSuggest(); setFeedback(`${hit.name}!`, "good");
  SFX.answer(TIERS.indexOf(tierFor(obscurity(hit, cur))));     // the tier's sound, then a beat before the mill
  await Promise.all([preload(imgOf(hit)), new Promise(r => setTimeout(r, 520))]);
  if (G?.cur === cur) finishPrompt(hit);
}

// A guess typed while another is still being checked waits its turn instead of being dropped.
async function guess(name, picked = false) {
  const cur = G?.cur; if (!cur || cur.done) return;
  if (cur.busy) { cur.pending = [name, picked]; setFeedback("Checking the Oracle…"); return; }
  await checkGuess(cur, name, picked);
  if (cur.pending && !cur.done && G?.cur === cur && !cur.busy) { const [n, p] = cur.pending; cur.pending = null; guess(n, p); }
}

async function checkGuess(cur, name, picked) {
  cur.busy = true; cur.pending = null; closeSuggest(); hideOffer(); $("#peek").hidden = true; setFeedback("Checking the Oracle…");
  try {
    // Fast path for a correctly spelled answer: it's among the most-played answers already loaded (no request),
    // or one exact-name search confirms it fits (one request). Typos and misses take the slower path below.
    let hit = cur.pool?.find(c => isExact(name, c.name));
    if (!hit) {
      const s = await sf(searchPath(cur.P.q, `!"${name.replace(/"/g, "")}"`));
      if (G?.cur !== cur || cur.done) return;
      if (s.ok && s.body.data?.length) hit = s.body.data.find(c => isExact(name, c.name)) || s.body.data[0];
      else if (s.status !== 404) throw new Error("scryfall " + s.status);
    }
    if (hit) {
      cur.busy = false;
      if (G.used.has(hit.oracle_id || hit.name)) { peek(hit, "Already played"); return penalize(`You already played ${hit.name} this dig.`); }
      return accept(cur, hit);
    }
    const n = await sf(`/cards/named?fuzzy=${encodeURIComponent(name)}`);
    if (G?.cur !== cur || cur.done) return;
    if (!n.ok && n.status !== 404) throw new Error("scryfall " + n.status);   // not the player's fault: no penalty
    let card = n.ok ? n.body : null;
    // Not an exact name? Offer correctly spelled cards that fit instead of guessing for the player.
    if (!picked && !(card && isExact(name, card.name))) {
      const fits = await closeFits(name, card, cur);
      if (G?.cur !== cur || cur.done) return;
      if (fits.length) { cur.busy = false; return offer(fits); }
      if (!card || gap(name, card.name) > allowed(name)) {
        cur.busy = false;
        return penalize(/too many/i.test(n.body?.details || "") ? "Too many cards match — be more specific." : `No card called “${name}”.`);
      }
      // otherwise it's clearly a typo of `card`, which doesn't fit — fall through to the normal miss
    }
    if (!card) { cur.busy = false; return penalize(`No card called “${name}”.`); }
    if (G.used.has(card.oracle_id || card.name)) { cur.busy = false; peek(card, "Already played"); return penalize(`You already played ${card.name} this dig.`); }
    hit = cur.pool?.find(c => c.oracle_id && c.oracle_id === card.oracle_id);
    if (!hit) {
      const id = card.oracle_id ? `oracleid:${card.oracle_id}` : `!"${card.name}"`;
      const s = await sf(searchPath(cur.P.q, id));
      if (G?.cur !== cur || cur.done) return;
      if (s.ok && s.body.data?.length) hit = s.body.data[0];
      else if (s.status !== 404) throw new Error("search failed");
    }
    cur.busy = false;
    if (!hit && card.oracle_id) {
      // Not a fit — but is it even a paper card? Arena/Alchemy-only cards never count; say so without a penalty.
      cur.busy = true;
      const paper = await sf(`/cards/search?unique=cards&q=${encodeURIComponent(`oracleid:${card.oracle_id} game:paper`)}`).catch(() => null);
      cur.busy = false;
      if (G?.cur !== cur || cur.done) return;
      if (paper && paper.status === 404) { peek(card, "Arena only"); clearGuess(); return setFeedback(`${card.name} is a digital-only (MTG Arena) card. Only cards printed on paper count. No time lost.`, "bad"); }
    }
    if (!hit) { peek(card, "Doesn't fit"); return penalize(`${card.name} doesn't fit. −${PENALTY}s`); }
    accept(cur, hit);
  } catch {
    if (G?.cur === cur) { cur.busy = false; setFeedback("Network hiccup — try again.", "bad"); }
  }
}

/* ---------- popularity: EDHREC (Commander) + constructed play data ---------- */
// EDHREC rank arrives on every Scryfall card. Constructed play rates (e.g. MTGGoldfish format staples)
// are optional: tools/build-popularity.mjs turns them into data/popularity.json, loaded here if present.
let POP = null;
fetch("data/popularity.json").then(r => r.ok ? r.json() : null).then(j => {
  POP = j;
  if (j?.sources?.includes("topdeck")) {   // TopDeck.gg's API terms require a visible credit + link
    $("#credit").insertAdjacentHTML("beforeend", ' Tournament data from <a href="https://topdeck.gg" target="_blank" rel="noopener">TopDeck.gg</a>.');
    const fm = (j.formats || []).map(f => FORMAT_NAMES[f] || f);
    $("#srcFormats").textContent = fm.length > 1 ? fm.slice(0, -1).join(", ") + " and " + fm[fm.length - 1] : fm[0] || "several formats";
    $("#srcDate").textContent = j.updated ? new Date(j.updated + "T12:00:00").toLocaleDateString(undefined, { year: "numeric", month: "long", day: "numeric" }) : "recently";
    ["#srcTopdeck", "#credTopdeckT", "#credTopdeck"].forEach(s => { $(s).hidden = false; });
  }
}).catch(() => {});
const FORMAT_NAMES = { standard: "Standard", pioneer: "Pioneer", modern: "Modern", legacy: "Legacy", vintage: "Vintage", pauper: "Pauper", premodern: "Premodern", historic: "Historic", timeless: "Timeless", cedh: "cEDH" };

function constructedPlay(card) {           // best format for this card: { fmt, pct } or null
  const e = POP?.cards?.[card.name.split(" // ")[0].toLowerCase()];
  if (!e) return null;
  let best = null;
  for (const [fmt, pct] of Object.entries(e)) if (!best || pct > best.pct) best = { fmt, pct };
  return best;
}
// Share of decks → obscurity. A card in 20%+ of a format's decks is as obvious as it gets.
const constructedObscurity = pct => pct >= 20 ? 0.01 : pct >= 8 ? 0.08 : pct >= 3 ? 0.25 : pct >= 1 ? 0.45 : 0.65;

function edhrecObscurity(card, cur) {
  const pool = cur.pool || [], N = cur.total || pool.length;
  const idx = pool.findIndex(c => c.oracle_id === card.oracle_id);
  if (card.edhrec_rank == null) return 0.99;
  if (idx >= 0 && N) return idx / N;
  if (!pool.length || !N) return Math.min(0.99, card.edhrec_rank / MAX_RANK);
  const lastRank = pool[pool.length - 1].edhrec_rank ?? MAX_RANK;
  const head = pool.length / N;
  const tail = Math.min(1, Math.max(0, (card.edhrec_rank - lastRank) / Math.max(1, MAX_RANK - lastRank)));
  return Math.min(0.99, head + (1 - head) * tail);
}

// Penny Dreadful (budget Magic Online format) rank comes free on every Scryfall card. A small format,
// so it only nudges: a top-25 Penny card can't score above Common.
const pennyObscurity = r => r == null ? 1 : r <= 25 ? 0.12 : r <= 100 ? 0.3 : r <= 300 ? 0.5 : 1;

// A card is only as obscure as it is in the place it's MOST played.
function obscurity(card, cur) {
  const cp = constructedPlay(card);
  return Math.min(edhrecObscurity(card, cur), cp ? constructedObscurity(cp.pct) : 1, pennyObscurity(card.penny_rank));
}

function popularityLine(card) {
  const bits = [];
  if (card.edhrec_rank != null) bits.push(`EDHREC rank #${card.edhrec_rank.toLocaleString()}`);
  else bits.push("Not ranked on EDHREC");
  const cp = constructedPlay(card);
  if (cp) bits.push(`in ${cp.pct < 1 ? "<1" : Math.round(cp.pct)}% of ${FORMAT_NAMES[cp.fmt] || cp.fmt} decks`);
  if (card.penny_rank != null && card.penny_rank <= 300) bits.push(`Penny Dreadful #${card.penny_rank}`);
  return bits.join(" · ");
}

function finishPrompt(card, why = "") {
  const cur = G.cur; if (cur.done) return; cur.done = true; closeSuggest();
  if (!card) SFX.answer(-1);                                   // passed or out of time
  let res = { prompt: cur.P.t, card: null, tier: null, pts: 0 };
  if (card) {
    const t = tierFor(obscurity(card, cur));
    res = { prompt: cur.P.t, card: { name: card.name, img: imgOf(card), url: card.scryfall_uri, oid: card.oracle_id }, tier: TIERS.indexOf(t), pts: t.pts };
    G.used.add(card.oracle_id || card.name); G.total += t.pts;
  }
  G.results.push(res);
  // reveal
  $("#rPrompt").textContent = cur.P.t;
  const cv = $("#rCv"), shown = res.card || (cur.pool?.[0] ? { name: cur.pool[0].name, img: imgOf(cur.pool[0]) } : null);
  cv.hidden = !shown?.img; $("#rNone").hidden = !!shown?.img;
  if (shown?.img) cv.setAttribute("aria-label", shown.name);
  else $("#rNone").textContent = res.card ? res.card.name : why || "No card";
  const b = $("#rBadge");
  if (res.card) { const t = TIERS[res.tier]; b.textContent = t.name; b.style.color = t.color; b.hidden = false;
    $("#rPts").innerHTML = `<b>${esc(res.card.name)}</b> milled <b>${t.pts}</b> cards`; $("#rNote").textContent = `${t.note} ${popularityLine(card)}.`; }
  else { b.hidden = true; $("#rPts").textContent = why || "No card";
    $("#rNote").textContent = cur.pool?.[0] ? `0 cards milled. The obvious pick was ${cur.pool[0].name}.` : "0 cards milled."; }
  const top = (cur.pool || []).slice(0, 3);
  $("#rTop").innerHTML = top.length ? top.map(c => `<a href="${esc(c.scryfall_uri)}" target="_blank" rel="noopener">${esc(c.name)}</a>`).join(", ") : "Unavailable";
  $("#btnNext").textContent = G.i + 1 < ROUND ? "Next question" : "See results";
  ["#rCard", "#rBadge"].forEach(sel => { const el = $(sel); el.style.animation = "none"; void el.offsetWidth; el.style.animation = ""; });
  const showArt = () => { if (shown?.img) FX.reveal(cv, shown.img).then(ok => { if (!ok) { cv.hidden = true; $("#rNone").hidden = false; $("#rNone").textContent = shown.name; } }); };
  if (!res.pts) { show("reveal", showArt); return; }
  // Correct answer: mill cards off the top of the library until we reach it — deeper cuts dig deeper.
  const rv = $("#reveal"), ptsHTML = $("#rPts").innerHTML;
  rv.classList.add("milling"); $("#rPts").textContent = "Milling…";
  show("reveal", () => {
    showArt();                                                     // art loads behind the library
    skipMill = FX.mill($("#rCard"), MILL_COUNT[res.tier], k => { $("#rPts").textContent = `Milling… ${k}`; SFX.play("mill", k); }, originY => {
      skipMill = null; rv.classList.remove("milling"); $("#rPts").innerHTML = ptsHTML;
      ["#rCard", "#rBadge", "#rPts"].forEach(sel => { const el = $(sel); el.style.animation = "none"; void el.offsetWidth; el.style.animation = ""; });
      // the answer flips up toward you, hinged on its edge in the deck
      const rc = $("#rCard"); rc.style.transformOrigin = `50% ${originY ?? rc.clientHeight}px`;
      rc.classList.remove("flipup"); void rc.offsetWidth; rc.classList.add("flipup");
      FX.burst(Math.round(res.pts / 4), TIERS[res.tier].hex); FX.setDepth(G.total);
    });
  });
}
const MILL_COUNT = [3, 6, 10, 16, 24, 32];   // cards milled per tier: Staple … One in a Mill-ion
let skipMill = null;
$("#reveal").addEventListener("click", () => skipMill?.());   // tap to skip ahead

$("#btnNext").onclick = () => {
  G.i++;
  if (G.i < ROUND) { show("game"); loadPrompt(); return; }
  const game = { daily: G.daily, day: G.day, total: G.total, results: G.results };
  const s = store.get("stats", { played: 0, best: 0, streak: 0, last: null });
  s.played++; s.best = Math.max(s.best, G.total);
  if (G.daily) {
    const y = new Date(); y.setDate(y.getDate() - 1);
    const yKey = `${y.getFullYear()}-${String(y.getMonth()+1).padStart(2,"0")}-${String(y.getDate()).padStart(2,"0")}`;
    s.streak = s.last === yKey ? s.streak + 1 : 1; s.last = todayKey();
    store.set("daily", { key: todayKey(), game });
  }
  store.set("stats", s);
  G = game; renderEnd();
};

/* ---------- end of game: your seven answers, held as a fanned hand ---------- */
const HAND_HINT = "Tap a card to see its question";
function dealHand() {
  const hand = $("#eHand"), n = G.results.length, mid = (n - 1) / 2;
  hand.innerHTML = G.results.map((r, k) => {
    const t = r.tier != null ? TIERS[r.tier] : null;
    const face = r.card?.img
      ? `<img src="${esc(r.card.img)}" alt="" draggable="false" decoding="async">`
      : `<span class="hback"><i>?</i><small>${r.card ? esc(r.card.name) : "Passed"}</small></span>`;
    const label = `Question ${k + 1}: ${r.card ? r.card.name : "passed"}, ${r.pts} points`;
    return `<button class="hcard${r.card ? "" : " miss"}" data-k="${k}" style="--o:${k - mid};--d:${k};z-index:${k + 1}" aria-label="${esc(label)}"><span class="hface">${face}<b class="hpts" style="background:${t ? t.color : "var(--line)"}">${r.pts}</b></span></button>`;
  }).join("");
  // a card image that fails to load turns face-down, with its name on the back
  hand.querySelectorAll("img").forEach(img => img.addEventListener("error", () => {
    const k = +img.closest(".hcard").dataset.k;
    img.outerHTML = `<span class="hback"><i>?</i><small>${esc(G.results[k].card.name)}</small></span>`;
  }, { once: true }));
  $("#eCap").textContent = HAND_HINT;
  // each card snaps into the hand with the card-draw sound
  dealHand.timers?.forEach(clearTimeout);
  dealHand.timers = G.results.map((_, k) => setTimeout(() => SFX.play("mill", k), 350 + k * 90));
}
function pickCard(k) {
  const cards = [...$("#eHand").children], on = cards[k]?.classList.contains("on");
  cards.forEach(c => c.classList.remove("on"));
  if (on || k == null) { $("#eCap").textContent = HAND_HINT; return; }
  cards[k].classList.add("on");
  const r = G.results[k], t = r.tier != null ? TIERS[r.tier] : null;
  $("#eCap").innerHTML = `<span>Q${k + 1} · ${esc(r.prompt)}</span>` + (r.card
    ? `<a href="${esc(r.card.url || "#")}" target="_blank" rel="noopener">${esc(r.card.name)}</a> <b style="color:${t.color}">${esc(t.name)} +${r.pts}</b>`
    : `<b>Passed · 0</b>`);
}
$("#eHand").addEventListener("click", e => { const c = e.target.closest(".hcard"); if (c) pickCard(+c.dataset.k); });

function renderEnd() {
  $("#eTitle").textContent = G.daily ? `Daily Dig #${G.day}` : "Endless Dig";
  $("#eTotal").textContent = 0;
  $("#eRank").textContent = [...RANKS].reverse().find(([min]) => G.total >= min)[1];
  dealHand();
  $("#shareMsg").textContent = "";
  show("end", () => { FX.setDepth(G.total); FX.countTo($("#eTotal"), G.total, 1100); });
}

$("#btnShare").onclick = async () => {
  const grid = G.results.map(r => r.tier != null ? TIERS[r.tier].emo : "❌").join("");
  const text = `Mill-ion ${G.daily ? "#" + G.day : "(Endless)"} — ${G.total} cards milled\n${grid}\n${location.origin.startsWith("http") ? location.origin + location.pathname : ""}`.trim();
  try {
    if (navigator.share) { await navigator.share({ text }); return; }
    await navigator.clipboard.writeText(text); $("#shareMsg").textContent = "Copied to clipboard!";
  } catch { $("#shareMsg").textContent = text; }
};

/* ---------- autocomplete ---------- */
function closeSuggest() { $("#suggest").classList.remove("open"); $("#suggest").innerHTML = ""; acSel = -1; acCtl?.abort(); clearTimeout(acTimer); }
function paintSel() { [...$("#suggest").children].forEach((li, k) => li.setAttribute("aria-selected", k === acSel)); }
// Prompts about a card's NAME would be given away by the suggestion list, so it's off for those.
const hintsAllowed = () => !(G?.cur?.P && /\bname:/i.test(G.cur.P.q));
$("#guess").addEventListener("input", () => {
  if (!$("#dym").hidden) { hideOffer(); $("#peek").hidden = true; setFeedback(""); }
  const q = $("#guess").value.trim(); clearTimeout(acTimer); acCtl?.abort(); acSel = -1;
  if (q.length < 2 || !hintsAllowed()) { $("#suggest").classList.remove("open"); return; }
  acTimer = setTimeout(async () => {
    acCtl = new AbortController();
    try {
      const r = await fetch(`${API}/cards/autocomplete?q=${encodeURIComponent(q)}`, { signal: acCtl.signal });
      const names = ((await r.json()).data || []).slice(0, 6);
      if ($("#guess").value.trim() !== q) return;
      $("#suggest").innerHTML = names.map(n => `<li role="option">${esc(n)}</li>`).join("");
      $("#suggest").classList.toggle("open", names.length > 0);
    } catch {}
  }, 180);
});
$("#guess").addEventListener("keydown", e => {
  const n = $("#suggest").children.length; if (!n) return;
  if (e.key === "ArrowDown") { e.preventDefault(); acSel = (acSel + 1) % n; paintSel(); }
  else if (e.key === "ArrowUp") { e.preventDefault(); acSel = (acSel - 1 + n) % n; paintSel(); }
  else if (e.key === "Escape") closeSuggest();
});
$("#suggest").addEventListener("pointerdown", e => e.preventDefault());   // keep the keyboard open
$("#suggest").addEventListener("click", e => {
  const li = e.target.closest("li"); if (!li) return;
  $("#guess").value = li.textContent; guess(li.textContent, true);
});
$("#guess").addEventListener("blur", () => setTimeout(() => $("#suggest").classList.remove("open"), 150));

addEventListener("popstate", () => {
  if (!inApp) return; inApp = false;
  skipMill?.(); stopTimer(); G = null; FX.setDepth(0); renderHome(); show("home");
});

/* ---------- boot ---------- */
renderHome(); FX.hero($("#hero"));
document.addEventListener("visibilitychange", () => { if (!document.hidden && $("#home").classList.contains("active")) FX.hero($("#hero")); });
if ("serviceWorker" in navigator && location.protocol.startsWith("http")) navigator.serviceWorker.register("sw.js").catch(() => {});
})();
