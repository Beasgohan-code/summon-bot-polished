// One-step reply flows ("type your bid", "confirm sell-all", …).
// State lives in D1 (user_states), never in process memory — a serverless
// isolate can vanish between the button tap and the user's reply.

import { formatCoins, parsePrice } from "./game.js";
import { giftCard, sellAllDuplicates } from "./services.js";
import { say } from "./ctx.js";
import type { MyContext } from "./ctx.js";
import { doPlaceBid } from "./handlers/trade.js";
import { esc } from "./ui.js";

/** Returns true when the message was consumed as a reply to a pending flow. */
export async function processFsm(ctx: MyContext): Promise<boolean> {
  const user = ctx.user;
  const chatId = ctx.chat?.id;
  const text = ctx.message?.text;
  if (!user || !chatId || !text || text.startsWith("/")) return false;
  const state = await ctx.store.getState(user.id, chatId);
  if (!state) return false;
  const now = Math.floor(Date.now() / 1000);
  if (state.expiresAt <= now) {
    await ctx.store.deleteState(user.id, chatId);
    return false;
  }
  const clear = () => ctx.store.deleteState(user.id, chatId);

  if (state.action === "auction_bid") {
    const amount = parsePrice(text);
    if (amount === null) {
      await say(ctx, "✏️ That doesn't look like an amount — try <code>25k</code> or <code>1.5m</code>… prices use plain numbers with k/m/b suffixes.");
      return true; // keep state so they can retry
    }
    await clear();
    await doPlaceBid(ctx, user, Number(state.data), amount);
    return true;
  }

  if (state.action === "sellall_confirm") {
    await clear();
    if (text.trim().toLowerCase() !== "yes") {
      await say(ctx, "Cancelled — nothing sold.");
      return true;
    }
    const { count, total } = await sellAllDuplicates(ctx.store, user);
    await say(ctx, count ? `💸 Sold ${count} duplicate(s) for <b>+${formatCoins(total)}🪙</b>.` : "No duplicates to sell.");
    return true;
  }

  if (state.action.startsWith("gift:")) {
    await clear();
    const cardId = Number(state.action.slice("gift:".length));
    const token = text.trim().split(/\s+/)[0];
    const target = /^-?\d+$/.test(token)
      ? await ctx.store.getUser(Number(token))
      : await ctx.store.getUserByUsername(token);
    if (!target) {
      await say(ctx, "❌ Receiver not found — they must /start the bot first. Gift cancelled.");
      return true;
    }
    const result = await giftCard(ctx.store, user, target.id, cardId);
    if (result.status === "ok") {
      await say(ctx, `🎁 Gifted card <code>#${cardId}</code>!`);
      await ctx.api.sendMessage(target.id, `🎁 ${esc(user.firstName || "Someone")} gifted you a card! Check /collection.`, { parse_mode: "HTML" }).catch(() => undefined);
    } else {
      await say(ctx, `❌ Can't gift (${result.status}).`);
    }
    return true;
  }

  if (state.action === "broadcast") {
    await clear();
    const users = await ctx.store.listUsers(100_000);
    let sent = 0;
    let failed = 0;
    for (const recipient of users) {
      try {
        await ctx.api.sendMessage(recipient.id, text, {
          parse_mode: "HTML",
          link_preview_options: { is_disabled: true },
        });
        sent += 1;
      } catch {
        failed += 1;
      }
    }
    await say(ctx, `📣 Broadcast done: <b>${sent}</b> delivered, ${failed} failed (blocked the bot?).`);
    return true;
  }

  await clear();
  return false;
}

export function registerCancel(bot: import("grammy").Bot<MyContext>): void {
  bot.command("cancel", async (ctx) => {
    const user = ctx.user;
    if (user && ctx.chat) await ctx.store.deleteState(user.id, ctx.chat.id);
    await say(ctx, "Cancelled.");
  });
}
