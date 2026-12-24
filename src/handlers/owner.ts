// Owner console: live stats, redeem-code minting, broadcast, full JSON
// export (the serverless replacement for file backups), and Stars refunds.

import { InlineKeyboard, InputFile } from "grammy";
import { formatCoins, parsePrice } from "../game.js";
import { findCharacterByGuess, generateCodeValue, newCodeRow } from "../services.js";
import { audit, cmdArgs, isPrivate, resolveTarget, say, toast } from "../ctx.js";
import type { MyContext } from "../ctx.js";
import { isOwner } from "../env.js";
import { esc, mention, ownerKeyboard } from "../ui.js";

export async function renderOwnerPanel(ctx: MyContext): Promise<{ text: string; keyboard: InlineKeyboard }> {
  const now = Math.floor(Date.now() / 1000);
  const [users, groups, characters, cards, premium, auctions, listings] = await Promise.all([
    ctx.store.countUsers(),
    ctx.store.listGroups().then((g) => g.length),
    ctx.store.countCharacters(),
    ctx.store.countCards(),
    ctx.store.premiumCount(now),
    ctx.store.listOpenAuctions(1000).then((a) => a.length),
    ctx.store.listListings(1000).then((l) => l.length),
  ]);
  const text = `<blockquote><b>🕹️ Owner console</b></blockquote>
👥 Users: <b>${users}</b> · 👑 Premium: <b>${premium}</b>
💬 Groups: <b>${groups}</b>
🎴 Characters: <b>${characters}</b> · 🃏 Cards: <b>${cards}</b>
🏷️ Live listings: <b>${listings}</b> · 🔨 Auctions: <b>${auctions}</b>
<i>Serverless · Cloudflare Workers + D1 · webhook only, no process to babysit.</i>`;
  return { text, keyboard: ownerKeyboard() };
}

function ownerOnly(ctx: MyContext): boolean {
  return isOwner(ctx.cfg, ctx.from?.id);
}

export async function exportData(ctx: MyContext): Promise<void> {
  if (!ownerOnly(ctx)) return;
  const data = await ctx.store.exportAll();
  const json = JSON.stringify(data, null, 2);
  try {
    await ctx.replyWithDocument(
      new InputFile(new TextEncoder().encode(json), "fiona-export.json"),
      { caption: `💾 Fiona data export · ${new Date().toISOString()}`, parse_mode: "HTML" },
    );
  } catch {
    await say(ctx, `💾 Export ready but too large to attach here (${(json.length / 1024).toFixed(0)} KB). Use Wrangler/D1 dashboard for a raw dump.`);
  }
  await audit(ctx, "Data export", `by ${ctx.from?.id} · ${(json.length / 1024).toFixed(0)} KB`);
}

export function registerOwner(bot: import("grammy").Bot<MyContext>): void {
  bot.command("owner", async (ctx) => {
    if (!ownerOnly(ctx)) {
      await say(ctx, "⛔ Owner only.");
      return;
    }
    if (!isPrivate(ctx)) {
      await say(ctx, "🕹️ Owner panel is private — DM me and run /owner there.");
      return;
    }
    const panel = await renderOwnerPanel(ctx);
    await say(ctx, panel.text, panel.keyboard);
  });

  bot.callbackQuery(/^own:(refresh|export)$/, async (ctx) => {
    if (!ownerOnly(ctx)) {
      await toast(ctx, "Owner only.", true);
      return;
    }
    if (ctx.match[1] === "refresh") {
      const panel = await renderOwnerPanel(ctx);
      try {
        await ctx.api.editMessageText(ctx.callbackQuery.message!.chat.id, ctx.callbackQuery.message!.message_id, panel.text, {
          parse_mode: "HTML", reply_markup: panel.keyboard,
        });
      } catch { /* unchanged */ }
      await toast(ctx, "Refreshed.");
      return;
    }
    await toast(ctx, "Preparing export…");
    await exportData(ctx);
  });

  bot.command(["gencode", "gen"], async (ctx) => {
    if (!ownerOnly(ctx)) {
      await say(ctx, "⛔ Owner only.");
      return;
    }
    const args = cmdArgs(ctx).trim();
    let coins = 0;
    let uses = 1;
    let characterId: number | null = null;
    let ok = false;
    if (args.toLowerCase().startsWith("char:")) {
      const tokens = args.slice(5).trim().split(/\s+/).filter(Boolean);
      if (tokens.length > 1 && /^\d+$/.test(tokens.at(-1) ?? "")) {
        uses = Number(tokens.pop());
        if (uses < 1 || uses > 1000) uses = 1;
      }
      const character = await findCharacterByGuess(ctx.store, tokens.join(" "));
      if (character) {
        characterId = character.id;
        ok = true;
      } else {
        await say(ctx, "❌ Character not found.");
        return;
      }
    } else {
      const tokens = args.split(/\s+/).filter(Boolean);
      const amount = parsePrice(tokens[0] ?? "");
      if (amount !== null) {
        coins = amount;
        if (tokens[1] && /^\d+$/.test(tokens[1])) uses = Math.min(1000, Math.max(1, Number(tokens[1])));
        ok = true;
      }
    }
    if (!ok) {
      await say(ctx, "Usage:\n<code>/gencode 5000</code> — coins, 1 use\n<code>/gencode 5000 10</code> — coins, 10 uses\n<code>/gencode char:Moon Librarian</code> — a character card");
      return;
    }
    const code = generateCodeValue();
    await ctx.store.addCode(newCodeRow(code, coins, characterId, uses));
    const kb = new InlineKeyboard().copyText(`🎁 ${code}`, code);
    await say(
      ctx,
      `🎁 Code minted (${uses} use${uses === 1 ? "" : "s"}): <code>${esc(code)}</code>${coins ? ` · ${formatCoins(coins)}🪙` : ""}${characterId ? " · grants a character card" : ""}\nPlayers redeem with /redeem.`,
      kb,
    );
    await audit(ctx, "Code minted", `${code} · coins=${coins} char=${characterId ?? "-"} uses=${uses}`);
  });

  bot.command("broadcast", async (ctx) => {
    if (!ownerOnly(ctx)) {
      await say(ctx, "⛔ Owner only.");
      return;
    }
    if (!isPrivate(ctx) || !ctx.chat) {
      await say(ctx, "Run /broadcast in my DM, then send the announcement text.");
      return;
    }
    await ctx.store.setState({
      userId: ctx.from!.id, chatId: ctx.chat.id, action: "broadcast",
      data: "", expiresAt: Math.floor(Date.now() / 1000) + 180,
    });
    await say(ctx, "📣 Send the broadcast text now (HTML allowed). It goes to every user who ever /started. Send /cancel to abort.");
  });

  bot.command(["export", "backup"], async (ctx) => {
    if (!ownerOnly(ctx)) {
      await say(ctx, "⛔ Owner only.");
      return;
    }
    await exportData(ctx);
  });

  bot.command("transfer", async (ctx) => {
    if (!ownerOnly(ctx)) {
      await say(ctx, "⛔ Owner only.");
      return;
    }
    const args = cmdArgs(ctx).trim().split(/\s+/).filter(Boolean);
    const cardId = Number(args[0]);
    const target = (await ctx.store.getUser(Number(args[1]))) ?? (await resolveTarget(ctx, args[1] ?? ""));
    const card = Number.isInteger(cardId) ? await ctx.store.getCard(cardId) : null;
    if (!card || !target) {
      await say(ctx, "Usage: <code>/transfer &lt;card id&gt; &lt;user id|@user&gt;</code>");
      return;
    }
    const prevOwner = card.userId;
    await ctx.store.patchCard(cardId, { userId: target.id, locked: false, source: "transfer" });
    const prev = await ctx.store.getUser(prevOwner);
    if (prev?.favCardId === cardId) await ctx.store.patchUser(prevOwner, { favCardId: null });
    await say(ctx, `✅ Card #${cardId} transferred to ${mention(target)}.`);
  });

  bot.command("unpremium", async (ctx) => {
    if (!ownerOnly(ctx)) {
      await say(ctx, "⛔ Owner only.");
      return;
    }
    const { target } = { target: await resolveTarget(ctx, cmdArgs(ctx)) };
    if (!target) {
      await say(ctx, "Usage: <code>/unpremium &lt;@user|id&gt;</code>");
      return;
    }
    await ctx.store.patchUser(target.id, { premiumUntil: 0, premiumTier: "" });
    await say(ctx, `Premium removed from ${mention(target)}.`);
  });

  bot.command("refund", async (ctx) => {
    if (!ownerOnly(ctx)) {
      await say(ctx, "⛔ Owner only.");
      return;
    }
    const chargeId = cmdArgs(ctx).trim();
    const payment = chargeId ? await ctx.store.getPayment(chargeId) : null;
    if (!payment) {
      await say(ctx, "Usage: <code>/refund &lt;telegram_payment_charge_id&gt;</code>");
      return;
    }
    try {
      await ctx.api.refundStarPayment(payment.userId, chargeId);
      await ctx.store.patchPayment(chargeId, { refunded: true });
      if (payment.payload.startsWith("premium:")) {
        const user = await ctx.store.getUser(payment.userId);
        if (user) {
          await ctx.store.patchUser(payment.userId, {
            premiumUntil: Math.min(user.premiumUntil, Math.floor(Date.now() / 1000)),
          });
        }
      }
      await say(ctx, `↩️ Refunded ${payment.amount} ⭐ (charge ${esc(chargeId)}). Premium revoked if it came from this payment.`);
    } catch {
      await say(ctx, "❌ Telegram refused the refund (already refunded or too old?).");
    }
  });

  bot.command("sublink", async (ctx) => {
    if (!ownerOnly(ctx)) {
      await say(ctx, "⛔ Owner only.");
      return;
    }
    if (!ctx.cfg.premiumChatId) {
      await say(ctx, "Set PREMIUM_CHAT_ID first (a private channel where the bot can manage invite links, subscription payments enabled).");
      return;
    }
    try {
      const link = await ctx.api.createChatSubscriptionInviteLink(
        ctx.cfg.premiumChatId,
        30 * 24 * 60 * 60,
        120,
        { name: `Fiona Premium · ${ctx.from?.id}` },
      );
      await say(ctx, `🔗 Premium subscription link (Gold tier · 120 ⭐/30 days):\n${esc(link.invite_link)}`);
    } catch {
      await say(ctx, "❌ Couldn't create the link — check bot admin rights + Stars subscriptions on that chat.");
    }
  });
}
