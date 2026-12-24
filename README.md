# ✨ Fiona — Waifu Collector (Serverless)

A complete rewrite of the Fiona/Summon waifu collector as a **true serverless
Telegram bot**: no VPS, no polling, no background process, nothing to keep
alive. Telegram wakes a Cloudflare Worker for each update, D1 (Cloudflare's
SQLite) holds the game, and a 5-minute Cron Trigger settles auctions.

> **Old world:** one always-on Python process (aiogram/pyrogram + Mongo +
> Postgres + on-disk art + ping loops + supervisor).
> **This world:** `wrangler deploy` and you're done. The Worker sleeps
> between updates and costs $0 on the free tier for normal group traffic.

## What's inside

| Area | Highlights |
| --- | --- |
| 🎴 Catch loop | Message-count spawns per group, exact-name catches, alias support, Fiona-style hint masks (`G__u`), spawn timers (`/checkspawn`) |
| 🎒 Album | Fiona/Summon layout — copies counted, grouped by series with owned/total, rarity filter grid, pagination, favourites |
| 💰 Economy | Balance, daily + streaks (48h grace), dice spin, daily quests, badges, leaderboards |
| 🏷️ Trading | Shop (Premium −10%), player market, escrowed auctions with anti-snipe + quick/custom bids, gifts, coin payments, card-for-card trades |
| 👑 Premium | Silver/Gold/Diamond Telegram Stars tiers (60/120/240 ⭐), verified pre-checkout, idempotent fulfilment, subscription invite links |
| 🛡️ Staff tools | `/addchar` from photos, spawn/chance control, sudo tiers, ban/mute/warn-with-auto-ban, lock, purge, welcome, tagall |
| 🕹️ Owner | Live stats panel, code minting with copy-buttons, broadcast, full JSON export, Stars refunds |
| 📱 Mini App | Telegram-themed album/shop/market UI at `/app/`, signed `initData` auth, same services as the bot |

Every game rule lives once in `src/services.ts` (framework-free, fully
unit-tested); the Telegram handlers in `src/handlers/` and the Mini App API
in `src/webapp.ts` are thin adapters over it.

## About the music half

The original Fiona also played music in voice chats. That part **cannot**
run serverless — it needs a 24/7 MTProto userbot (`py-tgcalls`) holding an
audio stream open. A serverless function sleeps between requests by
design, so voice-chat playback would die after seconds. This rewrite is
the complete **waifu collector**; if you still want music, run the old
music bot as a small separate VPS process and keep Fiona-the-collector
serverless here. Nothing in this codebase fights that split.

## Deploy (Cloudflare, ~5 minutes)

You need: a Telegram bot token from [@BotFather](https://t.me/BotFather),
and a free Cloudflare account.

```bash
npm install
npx wrangler login

# 1 · Create the database and paste the printed database_id into wrangler.toml
npx wrangler d1 create fiona-waifu
npx wrangler d1 migrations apply fiona-waifu --remote

# 2 · Secrets (generate the webhook secret with: openssl rand -hex 32)
npx wrangler secret put BOT_TOKEN
npx wrangler secret put WEBHOOK_SECRET
npx wrangler secret put OWNER_ID        # your numeric Telegram id

# 3 · Deploy
npm run deploy

# 4 · Register the webhook + BotFather command menu + seed the catalogue
curl -X POST "https://fiona-waifu.<you>.workers.dev/setup" \
  -H "x-setup-secret: <WEBHOOK_SECRET>"
```

Then DM your bot `/start`. In BotFather, optionally set the menu button to
`https://fiona-waifu.<you>.workers.dev/app/` (Mini App), and set `WEBAPP_URL`
to the same as a `[vars]` entry in `wrangler.toml` before deploying if you
want the “Open Mini App” button on `/start`.

Verify anytime: `GET /health` returns `{"ok":true,...}`; your webhook status
is one call away:
`https://api.telegram.org/bot<TOKEN>/getWebhookInfo`.

**Local development:**

```bash
cp .dev.vars.example .dev.vars   # fill BOT_TOKEN etc. for localhost
npx wrangler d1 migrations apply fiona-waifu --local
npm run dev                      # http://localhost:8787 (+ /app Mini App)
```

To receive real updates locally, expose the port with a tunnel
(`cloudflared tunnel --url localhost:8787`), then hit `/setup` on the
tunnel URL. Remember to re-run `/setup` against production afterwards.

## Configuration

| Variable | Required | Purpose |
| --- | --- | --- |
| `BOT_TOKEN` | ✅ | BotFather token (secret) |
| `WEBHOOK_SECRET` | ✅ | Random string; Telegram echoes it in `X-Telegram-Bot-Api-Secret-Token` and the Worker rejects anything else (secret) |
| `OWNER_ID` | ✅ | Your Telegram user id (secret) |
| `SETUP_SECRET` | – | Guards `/setup`; defaults to `WEBHOOK_SECRET` |
| `WEBAPP_URL` | – | Public origin + `/app` for the Mini App button |
| `SUPPORT_URL` | – | “Support” button on `/start` |
| `LOG_CHANNEL_ID` | – | Channel for start/ban/purchase audit posts (bot must post there) |
| `PREMIUM_CHAT_ID` | – | Private channel for `/sublink` Stars subscription invites |
| `BUTTON_EMOJI_ID` | – | Custom emoji id shown on main menu buttons |

See `.env.example` for the same list as a template.

## Bot UI

- **`/start`** opens one panel: styled primary/green buttons, custom-emoji
  icon support, Mini App + add-to-group + support buttons. Fiona's
  signature `⏳ Loading… → ⚡ Connecting… → 🚀 Ready!` flash plays first.
- **Navigation edits in place** (`nav:*` callbacks) — collection, wallet,
  shop, market, auctions, top, premium, help — no message flooding.
- **Spawn cards** carry rarity + series hints and a 💡 Hint button that
  answers only the tapper (ephemeral when the Bot API allows, alert
  fallback otherwise).
- **Mini App** (`/app/`) mirrors the bot: home stats, searchable album with
  rarity gradients, shop purchases, market/auctions, leaderboards — all in
  Telegram theme variables.

## Commands

Full reference: [COMMANDS.md](COMMANDS.md). The short version:
`/collection /daily /spin /shop /market /auction /gift /pay /trade /premium /check /nguess /hclaim /top`
plus staff (`/addchar /spawn /chance /ban /warn /lock`) and owner
(`/owner /gencode /broadcast /export`) toolsets.

## Data & backups

Everything is in D1 — no files on disk. Owner exports the whole game state
as JSON anytime with `/export` in the bot's DM, and Cloudflare can dump the
database with `wrangler d1 export fiona-waifu`. Auction settlement runs on
the Worker Cron Trigger every 5 minutes; stale FSM states and processed
update ids are pruned there too (webhook redeliveries are deduplicated by
update id, Stars charges by payment charge id).

## Develop & test

```bash
npm test              # 39 tests: rules, services, bot e2e (fake Telegram), Mini App auth, worker guards
npm run typecheck
```

Layout:

```
src/index.ts          Worker: /webhook, /setup, /health, /api, cron
src/bot.ts            grammY wiring, identity/spawn/catch middleware
src/services.ts       ALL game logic (store-only, deterministic)
src/game.ts           Pure rules: rarities, economy math, hints
src/store/            Store contract + D1 & in-memory implementations
src/handlers/         panels · play · economy · trade · staff · owner · premium
src/webapp.ts         Mini App initData verification + JSON API
public/app/           Mini App static UI
migrations/           D1 schema
tests/                vitest suites
```
