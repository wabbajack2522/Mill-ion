// Pulls recent tournament decklists from TopDeck.gg and works out, per format, what share of decks
// play each card. Writes tools/play-data/<format>.topdeck.csv, then rebuilds www/data/popularity.json.
//
//   TOPDECK_API_KEY=your-key npm run topdeck
//
// Get a free key from TopDeck.gg's developer portal. Keep it out of www/ — it's only used here.
// TopDeck.gg's terms: any project using the API must show a visible credit and link back to TopDeck.gg.
// The game shows that credit automatically whenever popularity.json includes TopDeck data.

import { writeFile, mkdir } from "node:fs/promises";
import { execFileSync } from "node:child_process";

const KEY = process.env.TOPDECK_API_KEY;
const API = process.env.TOPDECK_API_URL || "https://topdeck.gg/api";
const DAYS = +(process.env.TOPDECK_DAYS || 90);          // how far back to look
const MIN_PLAYERS = +(process.env.TOPDECK_MIN_PLAYERS || 8);
const MIN_DECKS = 30;                                    // skip formats with too little data to trust
const GAP_MS = +(process.env.TOPDECK_GAP_MS ?? 13000);   // API allows 5 requests/minute

// TopDeck format names are case sensitive. Key = our format id, value = TopDeck's name.
const FORMATS = {
  standard: "Standard",
  pioneer: "Pioneer",
  modern: "Modern",
  legacy: "Legacy",
  vintage: "Vintage",
  pauper: "Pauper",
  premodern: "Premodern",
  cedh: "EDH",              // TopDeck's EDH events are overwhelmingly competitive EDH
};

if (!KEY) { console.error("Set TOPDECK_API_KEY first (free key from TopDeck.gg's developer portal)."); process.exit(1); }
const sleep = ms => new Promise(r => setTimeout(r, ms));

async function fetchFormat(name) {
  for (let attempt = 0; attempt < 3; attempt++) {
    const res = await fetch(`${API}/v2/tournaments`, {
      method: "POST",
      headers: { Authorization: KEY, "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify({ game: "Magic: The Gathering", format: name, last: DAYS, participantMin: MIN_PLAYERS, columns: ["decklist"] }),
    });
    if (res.status === 429) { console.warn("  rate limited, waiting 60s…"); await sleep(60000); continue; }
    if (res.status === 401 || res.status === 403) throw new Error(`TopDeck.gg refused the API key (${res.status}).`);
    if (!res.ok) throw new Error(`TopDeck.gg returned ${res.status}: ${(await res.text()).slice(0, 200)}`);
    return res.json();
  }
  throw new Error("Still rate limited after 3 tries — the daily read budget may be used up. Try again tomorrow.");
}

// "4 Lightning Bolt", "1x Sol Ring (CMM) 400 *F*", "Fire // Ice" → "fire"
const clean = n => String(n).replace(/\s+\([A-Z0-9]{2,6}\)\s*[\w-]*\s*$/i, "").replace(/\s*\*[A-Z]+\*\s*$/i, "")
  .split(" // ")[0].split(" / ")[0].trim().toLowerCase();
const SKIP_SECTIONS = /maybe|considering|token|attraction|sticker/i;

// Card names in one deck, from structured deckObj if present, otherwise the decklist text.
function deckCards(s) {
  const names = new Set();
  const obj = s.deckObj;
  if (obj && typeof obj === "object") {
    for (const [section, cards] of Object.entries(obj)) {
      if (SKIP_SECTIONS.test(section) || !cards || typeof cards !== "object") continue;
      if (Array.isArray(cards)) cards.forEach(c => { const n = typeof c === "string" ? c : c?.name; if (n) names.add(clean(n)); });
      else Object.entries(cards).forEach(([k, v]) => names.add(clean(v?.name || k)));
    }
    if (names.size) return names;
  }
  const text = s.decklist;
  if (typeof text !== "string" || /^https?:\/\//i.test(text.trim())) return names;   // URL-only decklists: skip
  let skip = false;
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim(); if (!line) continue;
    const head = line.match(/^~~(.+)~~$/) || line.match(/^\/\/\s*(.+)$/) || line.match(/^(sideboard|mainboard|commanders?|companion|maybeboard)\s*:?$/i);
    if (head) { skip = SKIP_SECTIONS.test(head[1]); continue; }
    if (skip) continue;
    const m = line.match(/^(\d+)\s*x?\s+(.+)$/i);
    names.add(clean(m ? m[2] : line));
  }
  return names;
}

await mkdir(new URL("./play-data/", import.meta.url), { recursive: true });
let first = true, wrote = 0;
for (const [id, name] of Object.entries(FORMATS)) {
  if (!first) await sleep(GAP_MS); first = false;
  process.stdout.write(`${name}: `);
  let events;
  try { events = await fetchFormat(name); } catch (e) { console.log(`skipped — ${e.message}`); if (/API key/.test(e.message)) process.exit(1); continue; }
  const counts = new Map(); let decks = 0;
  for (const ev of events || []) for (const s of ev.standings || []) {
    const cards = deckCards(s); if (!cards.size) continue;
    decks++; cards.forEach(c => counts.set(c, (counts.get(c) || 0) + 1));
  }
  if (decks < MIN_DECKS) { console.log(`only ${decks} decklists in ${events?.length || 0} events — not enough, skipped.`); continue; }
  const rows = [...counts].sort((a, b) => b[1] - a[1])
    .map(([c, n]) => `"${c.replace(/"/g, '""')}",${(n / decks * 100).toFixed(1)}%`);
  await writeFile(new URL(`./play-data/${id}.topdeck.csv`, import.meta.url), "Card,% of Decks\n" + rows.join("\n") + "\n");
  console.log(`${decks} decks from ${events.length} events, ${counts.size} cards.`); wrote++;
}
if (!wrote) { console.error("No format had enough decklists — nothing written."); process.exit(1); }

execFileSync(process.execPath, [new URL("./build-popularity.mjs", import.meta.url).pathname], { stdio: "inherit" });
