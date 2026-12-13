// Builds www/data/popularity.json from constructed play-rate tables.
//
// Put one CSV per format in tools/play-data/, named <format>.csv or <format>.<source>.csv
// (modern.csv, pioneer.topdeck.csv ...). npm run topdeck writes the .topdeck.csv files for you.
// When several sources cover a format, a card keeps its highest share.
// Each needs a card-name column ("Card") and a play-rate column ("% of Decks"), which is the layout
// of MTGGoldfish's format-staples tables. Extra columns are ignored.
//
// MTGGoldfish's footer says its content may not be used or reproduced without consent, so get the
// site's OK (or use data you're licensed to use) before shipping a file built from their tables.
//
// Run:  npm run popularity

import { readdir, readFile, writeFile, mkdir } from "node:fs/promises";
import { join, basename, extname } from "node:path";

const IN = new URL("./play-data/", import.meta.url).pathname;
const OUT_DIR = new URL("../www/data/", import.meta.url).pathname;

function parseCSV(text) {
  const rows = []; let row = [], cell = "", q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) { if (c === '"' && text[i + 1] === '"') { cell += '"'; i++; } else if (c === '"') q = false; else cell += c; }
    else if (c === '"') q = true;
    else if (c === ",") { row.push(cell); cell = ""; }
    else if (c === "\n" || c === "\r") { if (c === "\r" && text[i + 1] === "\n") i++; row.push(cell); rows.push(row); row = []; cell = ""; }
    else cell += c;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  return rows.filter(r => r.some(x => x.trim()));
}

const files = (await readdir(IN)).filter(f => extname(f).toLowerCase() === ".csv");
if (!files.length) { console.error(`No CSVs in ${IN}. Add e.g. modern.csv with "Card" and "% of Decks" columns.`); process.exit(1); }

const cards = {}; const formats = new Set(); const sources = new Set();
for (const f of files) {
  const [fmt, src = "manual"] = basename(f, extname(f)).toLowerCase().split(".");
  const [head, ...rows] = parseCSV(await readFile(join(IN, f), "utf8"));
  const h = head.map(x => x.trim().toLowerCase());
  const ci = h.findIndex(x => x === "card" || x === "name" || x === "card name");
  const pi = h.findIndex(x => x.includes("% of decks") || x === "pct" || x === "percent" || x === "% decks");
  if (ci < 0 || pi < 0) { console.warn(`Skipping ${f}: need "Card" and "% of Decks" columns (found: ${head.join(", ")})`); continue; }
  let n = 0;
  for (const r of rows) {
    const name = (r[ci] || "").split(" // ")[0].trim().toLowerCase();
    const pct = parseFloat(String(r[pi] || "").replace("%", ""));
    if (!name || !isFinite(pct)) continue;
    (cards[name] ??= {})[fmt] = Math.max(cards[name][fmt] ?? 0, pct); n++;
  }
  formats.add(fmt); sources.add(src); console.log(`${fmt} (${src}): ${n} cards`);
}

await mkdir(OUT_DIR, { recursive: true });
const out = { updated: new Date().toISOString().slice(0, 10), formats: [...formats], sources: [...sources], cards };
await writeFile(join(OUT_DIR, "popularity.json"), JSON.stringify(out));
console.log(`Wrote www/data/popularity.json — ${Object.keys(cards).length} cards across ${formats.size} formats.`);
