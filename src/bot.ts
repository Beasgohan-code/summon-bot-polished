// Bot factory. One grammY instance per webhook request (serverless
// isolates are disposable — nothing important lives in memory), with the
// bot's own info cached across warm invocations to skip a getMe per update.

import { Bot } from "grammy";
import type { BotFullInfo } from "grammy/types";
import { configFromEnv, type Env } from "./env.js";
import { ensureGroup, ensureUser, findCharacterByGuess, noteGroupMessage, pickSpawnCharacter, tryCatch } from "./services.js";
import { ensureSeeded } from "./seed.js";
import { celebrateCatch } from "./celebrate.js";
import { processFsm, registerCancel } from "./fsm.js";
import { registerEconomy } from "./handlers/economy.js";
import { registerOwner } from "./handlers/owner.js";
import { registerPanels } from "./handlers/panels.js";
import { registerPlay } from "./handlers/play.js";
import { registerPremium } from "./handlers/premium.js";
import { registerStaff } from "./handlers/staff.js";
import { registerTrade } from "./handlers/trade.js";
import { nowSec } from "./game.js";
import { esc, spawnCaption, spawnKeyboard } from "./ui.js";
import { sendCharacterPhoto } from "./ctx.js";
import type { MyContext } from "./ctx.js";
import type { Store } from "./store/types.js";

export const BOT_COMMANDS: readonly { command: string; description: string }[] = [
  { command: "start", description: "🎴 Open Fiona — menu & wallet" },
  { command: "help", description: "❓ How to play" },
  { command: "collection", description: "🎒 Your character album" },
  { command: "profile", description: "👤 Your collector profile" },
  { command: "daily", description: "📅 Daily coins + streak" },
  { command: "spin", description: "🎲 Free spin every day" },
  { command: "balance", description: "💰 Wallet" },
  { command: "quests", description: "🎯 Daily quests" },
  { command: "shop", description: "🛍️ Buy characters by rarity" },
  { command: "market", description: "🏷️ Player market" },
  { command: "sell", description: "💸 Sell a card back" },
  { command: "auction", description: "🔨 Auctions — start or browse" },
  { command: "bid", description: "💸 Bid on an auction" },
  { command: "gift", description: "🎁 Gift a card to a player" },
  { command: "pay", description: "💸 Pay coins to a player" },
  { command: "trade", description: "🔁 Propose a card trade" },
  { command: "top", description: "🏆 Leaderboards" },
  { command: "check", description: "🔎 Look up a character" },
  { command: "nguess", description: "🎲 Name-that-character quiz" },
  { command: "hclaim", description: "🎁 Free claim every 24h" },
  { command: "premium", description: "👑 Premium tiers (Stars)" },
  { command: "wishlist", description: "⭐ Your wishlist" },
  { command: "redeem", description: "🎁 Redeem a code" },
  { command: "checkspawn", description: "🎴 Is a character alive?" },
  { command: "stats", description: "📊 Global stats" },
  { command: "addchar", description: "🛡️ Add a character (reply to photo)" },
  { command: "spawn", description: "🛡️ Force a spawn here" },
  { command: "ginfo", description: "💬 Group overview" },
  { command: "warn", description: "🛡️ Warn a member" },
  { command: "ban", description: "🛡️ Ban a member" },
  { command: "mute", description: "🛡️ Mute a member" },
  { command: "lock", description: "🛡️ Lock the chat" },
  { command: "owner", description: "🕹️ Owner panel" },
];

export interface CreateBotOptions {
  store: Store;
  env: Env;
  botInfo?: BotFullInfo;
  /** Injectable fetch for tests (defaults to the global fetch). */
  fetch?: typeof fetch;
}

export function createBot(opts: CreateBotOptions): Bot<MyContext> {
  const cfg = configFromEnv(opts.env);
  const bot = new Bot<MyContext>(cfg.token, {
    botInfo: opts.botInfo,
    client: {
      timeoutSeconds: 20,
      ...(opts.fetch ? { fetch: opts.fetch } : {}),
    },
  });

  // 1) Identity + idempotency + seeding. Runs for every update type.
  bot.use(async (ctx, next) => {
    ctx.store = opts.store;
    ctx.cfg = cfg;
    const fresh = await opts.store.markUpdate(ctx.update.update_id);
    if (!fresh) return; // Telegram retry of an already-handled update
    await ensureSeeded(opts.store).catch(() => undefined);
    const from = ctx.from;
    if (from && !from.is_bot) {
      ctx.user = await ensureUser(opts.store, from, nowSec());
    }
    if (ctx.chat && (ctx.chat.type === "group" || ctx.chat.type === "supergroup")) {
      ctx.group = await ensureGroup(opts.store, ctx.chat.id, ctx.chat.title ?? "");
      if (ctx.user) {
        await opts.store.trackMember(
          ctx.chat.id, ctx.user.id, from?.username ?? null, from?.first_name ?? "", nowSec(),
        );
      }
    }
    if (ctx.user?.banned && from?.id !== cfg.ownerId) return;
    await next();
  });

  // 2) Pending reply flows (custom bids, gift receiver, broadcast…).
  bot.use(async (ctx, next) => {
    if (await processFsm(ctx)) return;
    await next();
  });

  // 3) Group chat engine: catches first, then spawn counting.
  bot.use(async (ctx, next) => {
    const chat = ctx.chat;
    const text = ctx.message?.text;
    if (!chat || chat.type === "private" || !ctx.user || !ctx.group || !text || text.startsWith("/")) {
      await next();
      return;
    }
    const now = nowSec();
    const spawn = await ctx.store.getSpawn(chat.id);
    const alive = spawn && spawn.expiresAt > now ? spawn : null;
    if (alive) {
      const character = await ctx.store.getCharacter(alive.characterId);
      const guessed = character ? await findCharacterByGuess(ctx.store, text) : null;
      if (character && guessed?.id === character.id) {
        const result = await tryCatch(ctx.store, chat.id, ctx.user, text, now);
        if (result.status === "caught") {
          await celebrateCatch(ctx, result, ctx.user, alive.messageId, ctx.message?.message_id);
          const wish = await ctx.store.wishlistOf(ctx.user.id);
          if (wish.includes(result.character.id)) {
            await ctx.store.removeWishlist(ctx.user.id, result.character.id);
            await ctx.api.sendMessage(ctx.user.id, `⭐ You caught <b>${esc(result.character.name)}</b> from your wishlist!`, { parse_mode: "HTML" }).catch(() => undefined);
          }
          return;
        }
      }
    }
    if (!ctx.group.enabled) return;
    const { group, spawnReady } = await noteGroupMessage(ctx.store, ctx.group, ctx.user.id, now);
    if (spawnReady && !alive) {
      const character = await pickSpawnCharacter(ctx.store, chat.id);
      if (character) {
        const expiresAt = now + group.spawnSeconds;
        await ctx.store.putSpawn({ chatId: chat.id, characterId: character.id, messageId: 0, expiresAt, hintUsed: false });
        const sent = await sendCharacterPhoto(ctx, chat.id, character, spawnCaption(character, group, group.spawnSeconds), spawnKeyboard(false));
        await ctx.store.putSpawn({ chatId: chat.id, characterId: character.id, messageId: sent.messageId, expiresAt, hintUsed: false });
      }
    }
  });

  registerCancel(bot);
  registerPanels(bot);
  registerPlay(bot);
  registerEconomy(bot);
  registerTrade(bot);
  registerPremium(bot);
  registerStaff(bot);
  registerOwner(bot);

  bot.catch(async (err) => {
    console.error("[fiona] update failed:", err.error);
    const ctx = err.ctx;
    try {
      if (ctx.chat && (ctx.update.message || ctx.update.callback_query)) {
        await ctx.reply("⚠️ Something went wrong on my side — try again in a moment.", { parse_mode: "HTML" });
      }
    } catch {
      // chat may be gone; logging above is enough
    }
  });

  return bot;
}
