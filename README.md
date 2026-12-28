# ✨ Summon Bot — Telegram Serverless

A waifu/character collector bot that runs **entirely on Telegram's own
Serverless platform (`tgcloud`)** — plain JavaScript V8 isolates on Telegram
infrastructure, built-in SQLite, no servers, no containers, no polling, no
webhook to babysit. Telegram delivers updates straight to your deployed
handlers.

> Official docs: <https://core.telegram.org/bots/serverless>

## UI — the Nyxa look

The bot panels and the Mini App share one visual language, taken from the
Fiona / Waifu web UI:

- **Palette** — deep plum canvas (`#0c0d13`), lavender accent (`#d8c3ef`),
  gold for prices, rose for highlights.
- **Type** — Playfair Display for headings, DM Sans for body copy, tracked
  uppercase eyebrows above every section.
- **Surfaces** — 1px hairline borders, 12–15px radii, glass top bar and tab
  bar, soft plum glow behind the hero card.
- **Bot cards** — every rich panel opens with an eyebrow + `## ✨ Title`
  heading, uses spark-framed progress bars (`✨●●●○○○✨ 3/6`) and blockquote
  callouts. Helpers live in `tgcloud/lib/rich.js` (`sansBold`, `eyebrow`,
  `sparkBar`, `cardHeading`, `note`).
- **Every command surface** — `say()` in `tgcloud/lib/core.js` upgrades any
  panel that opens with a markdown heading or a `<blockquote><b>…</b></blockquote>`
  title into a rich message, so `/collection`, `/shop`, `/market`, `/inv`,
  `/sips`, `/auction`, `/marketlist` and the rest all render as cards with
  automatic HTML fallback.

## Deploy (your login, one-time setup)

You deploy with **your own** Telegram/BotFather identity — this repo contains
code only, never credentials.

1. **Enable Serverless on your bot**
   - Open [@BotFather](https://t.me/BotFather) → your bot → **Bot Settings →
     Serverless** → turn it **on**.
   - Copy the **CLI Access token** it shows (looks like `app123456:<secret>`).
     This is *separate* from the Bot API token — the platform holds that one
     for you; your code never sees it.
2. **Link this folder**
   ```bash
   npm install
   npx tgcloud login        # paste the CLI token from step 1
   ```
   (CI alternative: set env `TGCLOUD_TOKEN=app<id>:<secret>` instead of login.)
3. **Push the code** (modules + schedules + Mini App static, atomically)
   ```bash
   npm run deploy           # = tgcloud push
   ```
4. **Create the database tables** — push never touches the DB:
   ```bash
   npm run migrate          # = tgcloud migrate  (apply tgcloud/schema.js)
   ```
5. **Sync the webhook + command menu** (optional but recommended):
   ```bash
   npm run webhook          # tgcloud webhook sync — platform manages allowed_updates from your handlers
   ```
   Then message your bot `/synccommands` as owner (see below), or just push —
   commands also work without menu registration.
6. **Owner**: the default owner is `OWNER_ID` in `tgcloud/lib/config.js`
   (currently `6265999542`). Change it any time from the bot with `/settings`
   or `/setowner <id>`; a value saved in the DB overrides the default.
7. **Mini App**: after the first push, your album app is live at
   `https://app<app_id>.tgcloud.ai/` (shown by `tgcloud status`).
   Attach it in @BotFather → your bot → **Bot Settings → Menu Button** (or
   `/setwebapp <url>` as owner if your app id host differs).

That's it — the bot is live. No domain, no TLS, no keep-alive.

### Handy CLI

| Command | What |
| --- | --- |
| `npx tgcloud status` | offline diff vs last deploy |
| `npx tgcloud diff` | line diff vs last deploy |
| `npx tgcloud run handlers/message '{"chat":{"id":1,"type":"private"},"from":{"id":1,"first_name":"T"},"text":"/ping"}'` | execute a module in the cloud without deploying (runs your *local* code server-side; `console.*` prints back) |
| `npx tgcloud tasks` | queue + schedules |
| `npx tgcloud push [files...]` | deploy only changed paths |

## How it works

```
Telegram update ─▶ tgcloud/handlers/message.js ─▶ tgcloud/lib/router.js
                 └ tgcloud/handlers/callback_query.js ─▶ tgcloud/lib/callbacks.js
                              plain-text chat ─▶ catch engine / spawn counter
                              successful_payment ─▶ premium fulfilment (idempotent)
Mini App ────────▶ tgcloud/endpoints/*.js  (platform-verified initData)
Schedule */5 ────▶ tgcloud/tasks/settle.js (auction settlement + purge)
All state ───────▶ tgcloud/lib/store.js (SQLite via sdk/db raw SQL)
Game rules ──────▶ tgcloud/lib/services.js (+ game.js, seed.js) — framework-free
```

- **Layout** (only `.js` under `tgcloud/` is deployed):
  `schema.js` (21 tables), `lib/` (shared code), `handlers/` (one file per
  update type), `endpoints/` (Mini App JSON API), `tasks/` (background work).
- **Idempotency**: every update id is recorded in `processed_updates`;
  Telegram redeliveries are dropped. Stars charge ids are honoured once.
- **No timers exist on tgcloud** — delayed work uses tasks/schedules
  (auction settlement runs on a `*/5 * * * *` cron schedule).
- **No secrets in code**: owner id, log channel, support/Mini-App URLs and
  premium-emoji ids live in the DB `meta` table. The owner edits them with
  `/settings` (tap a setting) or `/set <key> <value>`; `/setemoji` still handles
  premium-emoji ids. The Bot API token never touches
  this repo.
- **Owner tools (owner-only, not in the command menu)**: `/settings`, `/set`,
  `/sudopowers`, `/grantpremium`, `/revokepremium`, `/premiumstatus`,
  `/premiumstats`, `/inspect`, `/adjust`, `/health`. Wizards (`/grantpremium`,
  `/adjust`, `/inspect`, `/updatechar`, `/addchar`) hold chat state for a few
  minutes and are cancelled with the on-screen button or `/cancel`.
- **Data-leak hygiene**: `/export` and all owner panels are owner-only and
  gated in code; Mini App endpoints use platform-verified `ctx.initData.user`
  (invalid signatures never reach your code); errors returned to users are
  generic. Group catch-guessing never reveals names except via the paid hint.

## Rich UI & premium emoji

- **Rich messages (Bot API 10.x)**: `/start`, `/top`, `/stats` in private
  chats render as rich markdown (headings, tables) via `sendRichMessage`,
  with automatic fallback to a classic HTML message on any failure.
- **Premium (custom) emoji**: inline button icons (`icon_custom_emoji_id`)
  and `<tg-emoji>` text spans when the **bot owner's account has Telegram
  Premium**. Configure ids with `/setemoji <key> <id>`
  (keys: `crown, gem, cards, wallet, hammer, dice, gift, star` for the Summon
  panels and `ai, secretary, doctor` for the assistant keyboards).
  Get an id by forwarding a premium emoji from your own pack to a raw-data
  bot. **Invalid ids fail the whole send**, so the bot validates ids and
  auto-retries once with plain emoji — users always see the normal emoji
  fallback. In groups/channels without Premium it simply renders the
  fallback emoji.

## Game summary

18 rarities (common 15k … limited 2M), 53 seeded characters across 10 series,
chat spawns every ~100 messages — text, photos, stickers, videos and GIFs all
count (type the exact name to catch; catch pays +40🪙), daily/streaks, weighted
`/spin`, weekly payouts, quests, badges, shop (Premium −10%), player market,
escrowed auctions with anti-snipe, gifts, card trades, wishlist alerts,
`/hclaim` quota claims with owner-tunable rarity weights (premium draws high
rarities only), `/nguess` quiz, series **set bonuses** (`/sets`), album
**value** (`/value`), the dice **jackpot** (`/jackpot roll`: 16+ wins 2,000🪙),
gear warfare — `/market` bombs/shields/tickets, `/bomb`, `/steal`,
`/skipticket`, `/inv` — a Stars wallet (`/exchange`, `/bio`, referrals pay
1,000🪙 + 25⭐), character pins, an onboarding `/tour`, redeem `SUMMON-…`
codes (legacy `FIONA-…` codes still work), and Stars premium tiers
(Silver 60⭐ / Gold 120⭐ / Diamond 240⭐ per 30 days) with quota, odds and
coin-multiplier perks. Seasonal rarities flood spawns in their season (up to ×6), owner-run
**event multipliers** boost all coin payouts, group leaderboards
(`/ctop`, `/topgroups`, `/rank`) rank the community, `/sips` adds paginated
catalogue search, and the Mini App gains a **Rewards tab** (spin, free
claims, weekly, dice jackpot, gear shop and Stars exchange in-app).
Owner tooling mirrors the original bot: claim weights,
group blocklists, `/kill` moderation, `/removeall` resets, sudo lists, and
daily auto-backups to the owner's DM.

Full command list: [COMMANDS.md](./COMMANDS.md).

## Development

The pure game engine also lives in TypeScript under `src/` (identical logic,
unit-tested); `tgcloud/lib/{game,services,seed,i18n,types}.js` are its
compiled counterparts for the tgcloud runtime (regenerate with
`npx tsc src/game.ts src/services.ts src/seed.ts src/store/types.ts src/i18n.ts --outDir tgcloud/lib --module ESNext --target ES2022 --moduleResolution bundler --skipLibCheck` and fix the `./store/types.js` → `./types.js` import).

```bash
npm test          # vitest — game rules + services + rich UI + Waifu plugins (114 tests)
npx tsc --noEmit  # typecheck the TS engine
npx tgcloud status
node scripts/audit-imports.mjs   # cross-module import/export audit
```

The assistant, post, secretary and owner tools are covered by
`tests/waifu.integration.test.ts`, which runs the ported SQL against a real
in-memory SQLite database via a `sdk/db` stub.

## Platform limits to know

- Plain JavaScript only — no npm imports, no filesystem, no `setTimeout`.
- No foreign keys in SQLite (integrity enforced in `store.js`/`services.js`).
- Tasks: max 24h ahead, ≤10 enqueues per run, at-most-once (retry by
  self-enqueueing with a cursor).
- `push` never applies DB changes; `migrate` is a separate, reviewed step.
- BotFather owns the webhook: use `tgcloud webhook sync` after adding handlers.

## History

**Removed later:** WordSeek, the fun & social reactions and couples, the font
styler, the sticker tools, the plugin manager, and the AFK, Stickers and
Feature Plugins help pages. The code is deleted. Their database tables
(`wordseek_*`, `fun_requests`) are still in the schema and were not dropped, so
existing data is kept; drop them manually if you no longer need it.

v3.7.0 — **Fiona / Waifu plugin suite ported in full.** The whole Waifu
feature set now runs on the tgcloud runtime: WordSeek puzzles, the consent-first
fun & social reactions and couple cards, the 34-style Unicode font styler, the
sticker tools, and the AI assistant (with group automation, a chatbot control
centre and a post composer). Every one of the **218 command tokens** in Fiona's
`waifu/` tree is now covered — verified mechanically, zero missing. See
[Round 8](#round-8-v370-fiona--waifu-plugin-suite) below.

v3.6.0 — Nyxa UI pass: Mini App restyled in the Fiona / Waifu palette
(deep plum, lavender accent, Playfair Display + DM Sans, glass bars, rarity
gradient cards), new rich-panel builders for `/collection`, `/shop`,
`/market`, `/inv`, `/sips`, `/auction`, `/marketlist` and `/commands`, and
`say()` now upgrades every titled panel to a rich message.

v3.5.0 — FINAL round: Fiona Waifu audit confirmed 100% (237/237 waifu command tokens; only the impossible music voice-chat half, /eval, and Pillow image cards excluded) + full Rich-message UI upgrade across all main commands. Details in the Round 7 section below.

v3.4.0 — everything-better pass, mainly the bot: unified 10% selling everywhere (legacy 40% button exploit closed), ❄️ Streak Freeze item, duplicate/milestone catch bonuses, typo rescue, anti-flood throttle, persistent cooldowns, 🎮 Games panels, richer profile/group/owner panels, Mini App sell-spare. Details in the Round 6 section below.

v3.3.0 — "better than ever" pass on top of parity: every remaining Fiona
command ported (`/sips`, `/ctop`, `/TopGroups`, `/auctionstats`, `/add`,
`/maxupdate`, `/findani`, `/rdelete`, `/transferall` + `/backtransfer`,
`/event`, `/listbackups`, plus all aliases), seasonal spawn windows,
lifetime group leaderboards, and a much richer Mini App (Rewards tab with
six new serverless endpoints). One deliberate omission: Fiona's owner-only
`/eval` (arbitrary code execution) is not ported — too dangerous to ship.

v3.1.0 — Fiona ("Nyxa") parity pass: all waifu economy systems and owner
tools from `Beasgohan-code/Fiona` ported onto the tgcloud build (18 rarities,
gear market, dice jackpot, quota hclaim, Stars wallet, pins, blocklists,
scheduled backups, `/kill`, `/removeall`). The Fiona music half (MTProto
voice-chat streaming) cannot run on the Bot API Serverless runtime and is the
only part intentionally left out.

v3.0.0 — rewritten for Telegram's official Serverless (`tgcloud`); renamed to
**Summon Bot**; rich messages; premium emoji with fallback; jackpot, set
bonuses, album value, referrals. The previous Cloudflare Workers build
(grammY + D1) was replaced — Telegram Serverless is the target platform.

## Round 8 (v3.7.0): Fiona / Waifu plugin suite

The original bot's Waifu side is not one file but a set of plugins — `fun`,
`wordseek`, `stickers`, `chatbot`, the font styler and the owner plugin
manager. They are now ported onto the tgcloud runtime, keeping the same
commands, the same flows and the same buttons.

- **🔍 WordSeek** (`tgcloud/lib/wordseek.js`) — 4/5/6-letter puzzles, the
  same answer banks and level curve (easy → medium after 3 solves → hard
  after 7), duplicate-safe 🟩🟨🟥 feedback, 30-guess cap, `max(1, 30 −
  guesses − 5×hints)` scoring, per-group difficulty progression, leaderboards
  (today/week/month/year/all, chat or global, optional length filter) and a
  suggestion queue the owner reviews in private.
- **🎉 Fun & social** (`tgcloud/lib/fun.js`) — consent-first `/hug` `/kiss`
  `/cuddle` invitations with Accept / Pass / Withdraw buttons (only the
  recipient can answer), the seven reaction commands, the 20 SFW image
  categories, and the couple-of-the-day cards. Pair picks are seeded with
  SHA-256 exactly like Fiona, so the same chat and day always produce the
  same couple and the same 50–100 compatibility score.
- **🔤 Font styler** (`tgcloud/lib/fonts.js`) — all 34 styles with the same
  glyph tables (verified byte-for-byte against `unit/font_styles.py`),
  aliases, 9-per-page picker, 30-minute preview lifetime, owner-only preview.
- **🏷️ Sticker tools** (`tgcloud/lib/stickers.js`) — ID and info cards with an
  **Open sticker pack** button, original-file export (WebP/TGS/WebM — the
  serverless runtime has no rasteriser, so PNG conversion is the one thing
  that cannot be reproduced), quote cards and meme captions.
- **🤖 Assistant** (`tgcloud/lib/ai.js`) — `/ask` `/chat` `/agent`, optional
  private memory, the Telegram identity card, the owner-configured provider
  (`/aiapi`), a **Chatbot · Control center** and **Automation · Control
  center** with live buttons, group automation (rename / re-describe / set
  the group photo from chat) and Fiona's post composer (draft the text or
  let the AI write it, attach an image, lay out buttons, pick a
  destination, preview it and publish behind an explicit confirmation —
  the author and the bot must both be admins of the target).
- **💬 Secretary** (`/secretary`) — the same private control panel as Fiona:
  groups on/off, Telegram Business DMs, 10-minute memory, eight reply tones,
  eight reply languages, typing indicator, reply quoting, two-step quick
  replies, counters and a test chat. `/secretary on` makes the bot answer
  your DMs; quick replies are matched case- and whitespace-insensitively.

**Deliberately not reproduced (impossible on Telegram Serverless):** the
Pillow-rendered PNG sticker export and image post cards (no rasteriser — the
original file and rich-text cards are used instead), the MTProto music
voice-chat half, and owner `/eval` (arbitrary code execution).

**Tests:** 181 passing (72 existing + 109 new), including a boot smoke test
that imports every one of the 54 runtime modules. **Deploy:** `tgcloud push`
then `tgcloud migrate` — the new plugin tables ship in `tgcloud/schema.js`.

## Round 7 (v3.5.0 — FINAL): Fiona audit confirmation + Rich UI upgrade

### ✅ Fiona Waifu audit — confirmed complete
Every waifu command token in Fiona/Nyxa (`waifu/aoiwaifu`, extracted mechanically from its handlers) exists in Summon Bot — **237 command tokens, zero missing** (re-verified this round after the `/pinfo` split). Feature parity includes: spawns/catches/hints, shop, market listings, gear items (bomb/steal/shields/tickets/magnet/xp/freeze), escrowed auctions + history/stats, trades/gifts/payments, `/hclaim` quotas + weights, sets, achievements, quests, dice jackpot, weekly, Stars exchange, bio bonus, referrals, wishlist, pins, favourites, rarity filters, seasonal spawns, event mode, premium tiers + Stars invoices, group moderation (warn/ban/kick/mute/pin/purge/lock/tagall/welcome), sudo/owner tooling (broadcast, export/backups, blocklists, rarity delete, collection transfers, `/kill`, `/removeall`, emoji config), inline search, quiz polls, and audit logging.

**Deliberately not ported (impossible or unsafe on Telegram Serverless):**
- 🎵 **Music voice-chat half** (play/queue/skip/pause/lyrics/…): needs MTProto + py-tgcalls streaming into voice chats — the Bot API Serverless runtime cannot do this at all.
- 🧪 **`/eval`** (owner arbitrary Python exec): incompatible with Serverless/no-secret-execution rules; owner tools cover the safe equivalents.
- 🖼️ **Pillow image profile cards**: no image rendering on Serverless — replaced by the richer Rich-text profile below.
- General music-fork group tools (filters/notes/rules/autofilter…) belong to the music half, not the waifu game.

### ✨ Bot UI upgraded to Rich messages (Bot API 10.x)
Command surfaces now send native **Rich messages** (headings, stat tables, section lists, progress bars) with automatic classic-HTML fallback: `/start` home, `/help` (+ play/trade/staff topics), `/profile` (level progress bar), **`/pinfo`** (dedicated premium card, Fiona parity), `/balance`, `/quests`, `/achievements`, `/sets`, `/rarity`, `/top` (now rich in groups too), `/stats`, `/premium`, `/tour`, `/owner`, and a live **`/checkspawn` dashboard** (flee timer + next-spawn progress + 🔄 Refresh button). Callback panels keep in-place HTML edits (rich messages are send-once surfaces), so navigation stays snappy. Bonus: bot-join intro + audit log when added to a group (Fiona joinlog parity).

**Tests:** 66 passing (incl. Rich builder unit tests). **Deploy:** `tgcloud push` only — no migrate.

## Round 6 (v3.4.0): make everything better — mainly the bot

- **One selling rule everywhere (bug fix):** the card Sell button previously paid a legacy 40% for *any* card, letting players sell their last copy and bypass Fiona's duplicate protection. `sellCard` now matches `/sell` exactly — spare copies only at 10%, last-copy protected, fresh-balance accounting — across the bot buttons, `/sell`, `/sellall` and a new Mini App album "Sell spare" button (`POST /api/sell`). `/value` now reports what `/sellall` would really pay.
- **❄️ Streak Freeze** (new `/market` item, 20,000🪙, 7-day life): spent automatically when a missed day would break your streak. `/streak` shows freezes held + daily countdown.
- **Catch rewards:** duplicate catches pay +25🪙 consolation; every 10th lifetime catch pays a +500🪙 milestone bonus — both shown in the group catch celebration.
- **Bot polish:** typo rescue for unknown commands ("did you mean /daily?"), 700 ms command anti-flood throttle, persistent `/tagall` + `/nguess` cooldowns (meta-backed, survive serverless restarts), capped quest progress, 🎮 Games panel on Home/Wallet (`nav:games`), richer `/profile` (spare count), `/ginfo` spawn progress bar, collection spares hint, and a fuller owner panel (auctions, event ×, backup state).
- **Parity fixes:** wallet Daily button now matches `/daily` (magnet, freeze, surprise drop); fresh-balance fixes in hints/gifts/payments so stale snapshots can't clobber coins.
- **Tests:** 55 passing. **Deploy:** `tgcloud push` only — no migrate (freeze/state are meta + existing inventory).

## Round 5 (v3.3.0): Mini App games & rewards ladder

- **🎮 Games tab** (all server-verified, no client-trusted payouts): Quiz Rush (streak payouts), Memory Match (6 pairs, perfect-bonus), Lucky Reel (slot vs rarity symbols), 7-day daily calendar ladder (1,000→10,000🪙, event-multiplied), achievement coin rewards (500🪙…15,000🪙), and collector levels (Lv 3/5/8/12/17/23/30 milestones paying coins + Stars). Games share a 12,000🪙 daily winnings cap.
- **Bot upgrades**: catch combos (+10🪙 per combo within 10 min, up to +100🪙), 10% surprise gear drop on /daily, collector level on /profile, achievement rewards advertised in /achievements.
