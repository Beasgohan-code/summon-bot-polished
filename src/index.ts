// Fiona waifu — Cloudflare Worker entrypoint.
//
// There is no server process. Telegram POSTs updates to /webhook, the
// Mini App calls /api/*, and a 5-minute Cron Trigger settles auctions.
// Each invocation builds a bot around a fresh D1 store, handles ONE
// update, and exits. The only module-level state is the cached getMe
// result (bot identity), which warm isolates reuse to skip an API call.

import type { BotFullInfo } from "grammy/types";
import { BOT_COMMANDS, createBot } from "./bot.js";
import { configFromEnv, type Env } from "./env.js";
import { D1Store } from "./store/d1.js";
import { ensureSeeded } from "./seed.js";
import { settleDueAuctions } from "./services.js";
import { handleApi } from "./webapp.js";
import { nowSec } from "./game.js";

let cachedBotInfo: BotFullInfo | undefined;
let botInfoInflight: Promise<BotFullInfo> | undefined;

async function getBotInfo(env: Env, store: D1Store): Promise<BotFullInfo> {
  if (cachedBotInfo) return cachedBotInfo;
  botInfoInflight ??= (async () => {
    const probe = createBot({ store, env });
    await probe.init();
    cachedBotInfo = probe.botInfo as BotFullInfo;
    return cachedBotInfo;
  })();
  try {
    return await botInfoInflight;
  } finally {
    botInfoInflight = undefined;
  }
}

const ALLOWED_UPDATES = [
  "message",
  "callback_query",
  "inline_query",
  "poll_answer",
  "pre_checkout_query",
  "my_chat_member",
  "chat_member",
  "chat_join_request",
] as const;

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json; charset=utf-8" },
  });
}

async function handleSetup(request: Request, env: Env, store: D1Store): Promise<Response> {
  const cfg = configFromEnv(env);
  const provided = request.headers.get("x-setup-secret")
    ?? new URL(request.url).searchParams.get("secret")
    ?? "";
  if (!cfg.setupSecret || provided !== cfg.setupSecret) {
    return json({ error: "unauthorized — set SETUP_SECRET (or WEBHOOK_SECRET) and pass x-setup-secret" }, 401);
  }
  const origin = new URL(request.url).origin;
  const botInfo = await getBotInfo(env, store);
  const bot = createBot({ store, env, botInfo });
  await ensureSeeded(store);
  await bot.api.setWebhook(`${origin}/webhook`, {
    secret_token: cfg.webhookSecret || undefined,
    allowed_updates: ALLOWED_UPDATES,
    drop_pending_updates: false,
  });
  await bot.api.setMyCommands(BOT_COMMANDS.map((c) => ({ command: c.command, description: c.description })));
  return json({ ok: true, webhook: `${origin}/webhook`, commands: BOT_COMMANDS.length, seeded: true });
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    const store = new D1Store(env.DB);

    if (url.pathname === "/health" || url.pathname === "/live") {
      return json({ ok: true, service: "fiona-waifu", version: "2.0.0", ts: nowSec() });
    }

    if (url.pathname === "/webhook" && request.method === "POST") {
      const cfg = configFromEnv(env);
      if (cfg.webhookSecret) {
        const header = request.headers.get("x-telegram-bot-api-secret-token") ?? "";
        if (header !== cfg.webhookSecret) return json({ error: "bad secret" }, 401);
      }
      let update: unknown;
      try {
        update = await request.json();
      } catch {
        return json({ error: "invalid json" }, 400);
      }
      try {
        const botInfo = await getBotInfo(env, store);
        const bot = createBot({ store, env, botInfo });
        await bot.handleUpdate(update as never);
        return json({ ok: true });
      } catch (err) {
        console.error("[fiona] webhook failed:", err);
        return json({ ok: false }, 500);
      }
    }

    if (url.pathname === "/setup") {
      try {
        return await handleSetup(request, env, store);
      } catch (err) {
        console.error("[fiona] setup failed:", err);
        return json({ error: "setup failed — check wrangler logs" }, 500);
      }
    }

    try {
      const apiResponse = await handleApi(request, env, store);
      if (apiResponse) return apiResponse;
    } catch (err) {
      console.error("[fiona] api failed:", err);
      return json({ error: "internal" }, 500);
    }

    if (env.ASSETS) {
      return env.ASSETS.fetch(request);
    }
    return new Response("Fiona waifu (serverless)\nPOST /webhook · GET /health · /app Mini App\n", {
      headers: { "content-type": "text/plain; charset=utf-8" },
    });
  },

  async scheduled(_controller: ScheduledController, env: Env): Promise<void> {
    const store = new D1Store(env.DB);
    const now = nowSec();
    try {
      await ensureSeeded(store);
      const settled = await settleDueAuctions(store, now);
      await store.purgeStaleStates(now);
      if (settled.length > 0) {
        const botInfo = await getBotInfo(env, store);
        const bot = createBot({ store, env, botInfo });
        for (const s of settled) {
          if (s.winnerId) {
            await bot.api.sendMessage(
              s.winnerId,
              `🔨 You won auction #${s.auctionId} for <b>${s.characterName}</b> (${s.price.toLocaleString()}🪙)! It's in your /collection.`,
              { parse_mode: "HTML" },
            ).catch(() => undefined);
            await bot.api.sendMessage(
              s.sellerId,
              `🔨 Auction #${s.auctionId} settled: <b>${s.characterName}</b> sold for ${s.price.toLocaleString()}🪙.`,
              { parse_mode: "HTML" },
            ).catch(() => undefined);
          } else {
            await bot.api.sendMessage(
              s.sellerId,
              `🔨 Auction #${s.auctionId} (<b>${s.characterName}</b>) ended with no bids — card unlocked.`,
              { parse_mode: "HTML" },
            ).catch(() => undefined);
          }
        }
      }
    } catch (err) {
      console.error("[fiona] cron failed:", err);
    }
  },
};
