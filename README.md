# Mill-ion — rare-answer Magic: The Gathering trivia

A Krillion-style game: 7 prompts, 25 seconds each, name any real Magic card that fits.
Popular staples mill only 10 cards; deep cuts mill up to 100 ("One in a Mill-ion").

- Every paper Magic card counts. Answers are checked live against Scryfall's API.
- Obscurity = where your card sits among all valid answers, ranked by EDHREC popularity.
- Wrong card = −3 seconds. Same card can't be used twice in one dig.
- Daily Dig (same 7 prompts for everyone, seeded by date, streaks) + Endless Dig.
- Share button produces an emoji grid, Wordle-style.

## Run it on the web
It's plain HTML/CSS/JS in `www/` — no build step.

    npm install
    npm run dev          # http://localhost:5173

To publish, upload the `www/` folder to any static host (GitHub Pages, Netlify, Cloudflare Pages, Vercel).
It must be served over https (or localhost) for the app install + offline shell to work.

## Install as a phone app (quickest)
Open the hosted site on your phone → Share → "Add to Home Screen" (iOS) or the Install prompt (Android).
It runs full-screen with its own icon (it's a PWA).

## Build real App Store / Play Store apps (Capacitor)
    npm install
    npx cap add android        # needs Android Studio
    npx cap add ios            # needs a Mac with Xcode
    npm run android            # or: npm run ios

Change `appId` in `capacitor.config.json` to your own reverse-domain id before publishing.
After editing anything in `www/`, run `npx cap sync`.

## Adding prompts
Edit `www/prompts.js`. Each prompt is just a Scryfall search (https://scryfall.com/docs/syntax):

    { t: "A Goblin with haste", q: "t:goblin kw:haste" },

Tip: test the `q` on scryfall.com first; aim for prompts with 40+ matching cards.
If a prompt ever returns nothing or errors, the game swaps in a spare automatically.

## Notes
- Scryfall asks apps to keep under ~10 requests/sec; the game spaces calls 100 ms apart.
- Magic card names, images and text are © Wizards of the Coast. This is unofficial fan content under the
  WotC Fan Content Policy — keep it free to play if you publish it.

## How rarity is decided
A card is only as obscure as it is **where it's played the most**:

1. **EDHREC (Commander):** every card's EDHREC rank comes live through Scryfall. Your card's position among
   all valid answers for the prompt, ranked by EDHREC, sets its tier.
2. **Tournament play rates (optional, from TopDeck.gg):** if `www/data/popularity.json` exists, a card's best share of decks
   in any format caps its obscurity:

   | Share of decks in its best format | Treated as at most |
   |---|---|
   | 20%+ | Staple |
   | 8–20% | Common |
   | 3–8% | Uncommon |
   | 1–3% | Rare |
   | under 1% | Mythic |

   So Thoughtseize counts as obvious even though Commander players rarely run it.

### Tournament data from TopDeck.gg (recommended)
TopDeck.gg has a free, official API with decklists from recent tournaments in every format.

1. Get a free API key from TopDeck.gg's developer portal.
2. Run:

       TOPDECK_API_KEY=your-key npm run topdeck

   This pulls the last 90 days of events (8+ players) for Standard, Pioneer, Modern, Legacy, Vintage,
   Pauper, Premodern and EDH (TopDeck's EDH events are mostly cEDH), works out what % of decks play each
   card, writes `tools/play-data/<format>.topdeck.csv`, and rebuilds `www/data/popularity.json`.
   The API allows 5 requests a minute, so a full run takes about 2 minutes.
3. Re-deploy `www/`. Formats with fewer than 30 decklists are skipped so thin data can't skew scores.

Options (environment variables): `TOPDECK_DAYS` (default 90), `TOPDECK_MIN_PLAYERS` (default 8).
TopDeck format names are case-sensitive. If a format always comes back empty, check its exact
name on TopDeck.gg and fix it in the `FORMATS` list at the top of `tools/fetch-topdeck.mjs`.

**Keep your key private.** It's only used by the script, never shipped in the app.
**Credit is required:** TopDeck.gg's terms ask every project using the API to show a visible credit and
link. The game adds "Tournament data from TopDeck.gg" to its footer automatically whenever the data is in use.

**Auto-refresh:** if the project is on GitHub, `.github/workflows/refresh-popularity.yml` reruns this every
Monday. Add your key as a repository secret named `TOPDECK_API_KEY` and it commits fresh data each week.

### Penny Dreadful rank
Every Scryfall card also carries its Penny Dreadful (budget Magic Online format) rank. A top-25 Penny card
can't score above Common, a top-100 card above Uncommon, a top-300 card above Rare.

### Other CSV sources (MTGGoldfish etc.)
You can also drop your own tables into `tools/play-data/` as `<format>.csv` (or `<format>.<source>.csv`)
with `Card` and `% of Decks` columns, then run `npm run popularity`. When several sources cover a format,
each card keeps its highest share. MTGGoldfish has no public API and its footer says its content may not be
used or reproduced without consent, so ask them first before publishing with their numbers.
