// Market, auctions (escrowed bids + anti-snipe), gifts, payments, trades.

import { InlineKeyboard } from "grammy";
import { formatCoins, formatDuration, minBid, parsePrice, premiumActive } from "../game.js";
import {
  buyListing, cancelAuction, cancelListing, createAuction, createListing,
  findCharacterByGuess, giftCard, payCoins, placeBid, proposeTrade,
  respondTrade, sellAllDuplicates, sellCard, syncAchievements,
} from "../services.js";
import { cmdArgs, resolveTarget, say, showPanel, toast } from "../ctx.js";
import type { MyContext } from "../ctx.js";
import type { User } from "../store/types.js";
import { backKeyboard, esc, mention, rarityLabel, shopKeyboard, tradeKeyboard } from "../ui.js";

export async function renderMarketPanel(ctx: MyContext): Promise<{ text: string; keyboard: InlineKeyboard }> {
  const listings = await ctx.store.listListings(8);
  const kb = new InlineKeyboard();
  if (listings.length === 0) {
    return { text: `<blockquote><b>🏷️ Market</b></blockquote>\n<i>No listings right now. List one with <code>/sellcard &lt;card id&gt; &lt;price&gt;</code>.</i>`, keyboard: backKeyboard("nav:home") };
  }
  const lines: string[] = [`<blockquote><b>🏷️ Market</b></blockquote>`];
  for (const listing of listings) {
    const card = await ctx.store.getCard(listing.cardId);
    const character = card ? await ctx.store.getCharacter(card.characterId) : null;
    const seller = await ctx.store.getUser(listing.sellerId);
    lines.push(
      `#${listing.id} · ${character ? `${character.art} <b>${esc(character.name)}</b> ${rarityLabel(character.rarity)}` : "?"} — <b>${formatCoins(listing.price)}🪙</b>${seller ? ` · ${mention(seller)}` : ""}`,
    );
    kb.text(`🛒 Buy #${listing.id} · ${formatCoins(listing.price)}`, `mkt:buy:${listing.id}`).row();
  }
  kb.text("🏠 Home", "nav:home");
  return { text: lines.join("\n"), keyboard: kb };
}

export async function renderAuctionsPanel(ctx: MyContext): Promise<{ text: string; keyboard: InlineKeyboard }> {
  const auctions = await ctx.store.listOpenAuctions(8);
  const kb = new InlineKeyboard();
  if (auctions.length === 0) {
    return { text: `<blockquote><b>🔨 Auctions</b></blockquote>\n<i>No live auctions. Start one with <code>/auction &lt;card id&gt; &lt;start price&gt;</code>.</i>`, keyboard: backKeyboard("nav:home") };
  }
  const now = Math.floor(Date.now() / 1000);
  const lines: string[] = [`<blockquote><b>🔨 Live auctions</b></blockquote>`];
  for (const auction of auctions) {
    const card = await ctx.store.getCard(auction.cardId);
    const character = card ? await ctx.store.getCharacter(card.characterId) : null;
    const next = minBid(auction.currentBid, auction.startPrice);
    lines.push(
      `#${auction.id} · ${character ? `${character.art} <b>${esc(character.name)}</b>` : "?"} — ${auction.currentBid > 0 ? `top bid <b>${formatCoins(auction.currentBid)}🪙</b>` : `starts <b>${formatCoins(auction.startPrice)}🪙</b>`} · ends in ${formatDuration(Math.max(0, auction.endsAt - now))}`,
    );
    kb.text(`🔨 Bid ${formatCoins(next)}`, `auc:bid:${auction.id}:${next}`).style("success");
    kb.text("✏️ Custom", `auc:custom:${auction.id}`);
    kb.row();
  }
  kb.text("🏠 Home", "nav:home");
  return { text: lines.join("\n"), keyboard: kb };
}

async function finish(ctx: MyContext, text: string, keyboard?: InlineKeyboard): Promise<void> {
  if (ctx.callbackQuery) await showPanel(ctx, text, keyboard ?? backKeyboard());
  else await say(ctx, text, keyboard);
}

export async function doBuyListing(ctx: MyContext, buyer: User, listingId: number): Promise<void> {
  const result = await buyListing(ctx.store, buyer, listingId, Math.floor(Date.now() / 1000));
  if (result.status === "ok") {
    await syncAchievements(ctx.store, result.buyer ?? buyer, Math.floor(Date.now() / 1000));
    const panel = await renderMarketPanel(ctx);
    await finish(ctx, `🛒 Bought <b>${esc(result.characterName)}</b> for ${formatCoins(result.price)}🪙!\n\n${panel.text}`, panel.keyboard);
  } else if (result.status === "poor") {
    await toast(ctx, "Not enough coins for that listing.", true);
  } else if (result.status === "own") {
    await toast(ctx, "That's your own listing.", true);
  } else {
    await toast(ctx, "Listing not found (already sold?).", true);
  }
}

export async function doPlaceBid(ctx: MyContext, bidder: User, auctionId: number, amount: number): Promise<void> {
  const result = await placeBid(ctx.store, bidder, auctionId, amount, Math.floor(Date.now() / 1000));
  if (result.status === "ok") {
    const panel = await renderAuctionsPanel(ctx);
    await finish(ctx, `🔨 Bid placed on auction #${auctionId}: <b>${formatCoins(amount)}🪙</b>\n\n${panel.text}`, panel.keyboard);
  } else if (result.status === "low") {
    await toast(ctx, `Too low — next bid is ${formatCoins(result.minNext ?? 0)}🪙.`, true);
  } else if (result.status === "poor") {
    await toast(ctx, "Not enough coins (bids are escrowed).", true);
  } else if (result.status === "own") {
    await toast(ctx, "You can't bid on your own auction.", true);
  } else if (result.status === "ended") {
    await toast(ctx, "Auction ended — settlement runs every few minutes.", true);
  } else {
    await toast(ctx, "Auction not found or closed.", true);
  }
}

function parseTwoArgs(args: string): [string, string] {
  const parts = args.trim().split(/\s+/).filter(Boolean);
  return [parts[0] ?? "", parts.slice(1).join(" ")];
}

export function registerTrade(bot: import("grammy").Bot<MyContext>): void {
  bot.command("shop", async (ctx) => {
    const user = ctx.user;
    if (!user) return;
    const fresh = (await ctx.store.getUser(user.id)) ?? user;
    const premium = premiumActive(fresh.premiumUntil, Math.floor(Date.now() / 1000));
    await say(
      ctx,
      `<blockquote><b>🛍️ Shop</b></blockquote>Balance ${formatCoins(fresh.balance)}🪙${premium ? " · 👑 premium −10%" : ""}\nPick a rarity — you'll receive a random character of it. Event rarities only spawn in chat.`,
      shopKeyboard(premium),
    );
  });

  bot.command(["market", "marketlist"], async (ctx) => {
    const panel = await renderMarketPanel(ctx);
    await say(ctx, panel.text, panel.keyboard);
  });

  bot.command(["marketbuy", "buy"], async (ctx) => {
    const user = ctx.user;
    if (!user) return;
    const id = Number(cmdArgs(ctx).split(/\s+/)[0]);
    if (!Number.isInteger(id)) {
      await say(ctx, "Usage: <code>/marketbuy &lt;listing id&gt;</code> (see /market).");
      return;
    }
    await doBuyListing(ctx, user, id);
  });

  bot.command(["sellcard", "listcard"], async (ctx) => {
    const user = ctx.user;
    if (!user) return;
    const [idRaw, priceRaw] = parseTwoArgs(cmdArgs(ctx));
    const price = parsePrice(priceRaw);
    if (!/^\d+$/.test(idRaw) || price === null) {
      await say(ctx, "Usage: <code>/sellcard &lt;card id&gt; &lt;price&gt;</code> — e.g. <code>/sellcard 12 50k</code>. Find ids in /collection.");
      return;
    }
    const result = await createListing(ctx.store, user, Number(idRaw), price, Math.floor(Date.now() / 1000));
    if (result.status === "ok") {
      await say(ctx, `🏷️ Listed card <code>#${idRaw}</code> on the market for <b>${formatCoins(price)}🪙</b>. See /market.`);
    } else {
      await say(ctx, `❌ Can't list that (${result.status}). Locked/auction cards can't be listed.`);
    }
  });

  bot.command("cancellisting", async (ctx) => {
    const user = ctx.user;
    if (!user) return;
    const id = Number(cmdArgs(ctx).split(/\s+/)[0]);
    const res = await cancelListing(ctx.store, user.id, id);
    await say(ctx, res === "ok" ? "Listing removed — card unlocked." : "Listing not found or not yours.");
  });

  bot.command(["sell", "sellchar"], async (ctx) => {
    const user = ctx.user;
    if (!user) return;
    const id = Number(cmdArgs(ctx).split(/\s+/)[0]);
    if (!Number.isInteger(id) || id <= 0) {
      await say(ctx, "Usage: <code>/sell &lt;card id&gt;</code> — sells back at 40% of rarity value. Sell a duplicate, keep your album tidy. (List on /market for a better price.)");
      return;
    }
    const result = await sellCard(ctx.store, user, id);
    if (result.status === "ok") {
      await say(ctx, `💸 Sold <b>${esc(result.characterName)}</b> for <b>+${formatCoins(result.amount)}🪙</b>.`);
    } else {
      await say(ctx, `❌ ${result.status === "locked" ? "Card is locked (in a listing/auction/trade)." : "Card not found or not yours."}`);
    }
  });

  bot.command("sellall", async (ctx) => {
    const user = ctx.user;
    if (!user || !ctx.chat) return;
    await ctx.store.setState({
      userId: user.id, chatId: ctx.chat.id, action: "sellall_confirm",
      data: "", expiresAt: Math.floor(Date.now() / 1000) + 60,
    });
    const kb = new InlineKeyboard().text("💸 Yes, sell all duplicates", "sellall:confirm").style("danger");
    await say(ctx, "⚠️ Sell <b>every duplicate copy</b> (keeps 1 of each character) at 40% value? Tap below or reply <code>yes</code> within 60s.", kb);
  });

  bot.callbackQuery("sellall:confirm", async (ctx) => {
    const user = ctx.user;
    if (!user || !ctx.chat) return;
    await ctx.store.deleteState(user.id, ctx.chat.id);
    const { count, total } = await sellAllDuplicates(ctx.store, user);
    await toast(ctx, count ? `Sold ${count} duplicates · +${formatCoins(total)}🪙` : "No duplicates to sell.", count === 0);
  });

  bot.command("auction", async (ctx) => {
    const user = ctx.user;
    if (!user) return;
    const args = cmdArgs(ctx);
    if (!args) {
      const panel = await renderAuctionsPanel(ctx);
      await say(ctx, panel.text, panel.keyboard);
      return;
    }
    const [idRaw, priceRaw] = parseTwoArgs(args);
    const price = parsePrice(priceRaw);
    if (!/^\d+$/.test(idRaw) || price === null) {
      await say(ctx, "Usage: <code>/auction &lt;card id&gt; &lt;start price&gt;</code> — e.g. <code>/auction 12 10k</code>. Auctions run 24h; late bids extend them.");
      return;
    }
    const result = await createAuction(ctx.store, user, Number(idRaw), price, Math.floor(Date.now() / 1000));
    if (result.status === "ok") {
      const card = await ctx.store.getCard(result.auction.cardId);
      const character = card ? await ctx.store.getCharacter(card.characterId) : null;
      await say(
        ctx,
        `🔨 Auction #${result.auction.id} live${character ? ` for <b>${esc(character.name)}</b>` : ""} — starts at <b>${formatCoins(price)}🪙</b>, ends in 24h.\nShare it: bids are escrowed, late bids extend by 2m.`,
      );
    } else {
      await say(ctx, `❌ Can't auction that (${result.status}).`);
    }
  });

  bot.command("bid", async (ctx) => {
    const user = ctx.user;
    if (!user) return;
    const parts = cmdArgs(ctx).trim().split(/\s+/).filter(Boolean);
    if (parts.length === 0) {
      const panel = await renderAuctionsPanel(ctx);
      await say(ctx, panel.text, panel.keyboard);
      return;
    }
    const amount = parsePrice(parts[1] ?? "");
    if (!/^\d+$/.test(parts[0]) || amount === null) {
      await say(ctx, "Usage: <code>/bid &lt;auction id&gt; &lt;amount&gt;</code> — e.g. <code>/bid 3 25k</code>.");
      return;
    }
    await doPlaceBid(ctx, user, Number(parts[0]), amount);
  });

  bot.command(["auctionlist"], async (ctx) => {
    const panel = await renderAuctionsPanel(ctx);
    await say(ctx, panel.text, panel.keyboard);
  });

  bot.command(["mybids", "myauctions"], async (ctx) => {
    const user = ctx.user;
    if (!user) return;
    const [mine, bidding] = await Promise.all([
      ctx.store.auctionsBySeller(user.id),
      ctx.store.auctionsByBidder(user.id),
    ]);
    const kb = new InlineKeyboard();
    const describe = async (a: import("../store/types.js").Auction) => {
      const card = await ctx.store.getCard(a.cardId);
      const character = card ? await ctx.store.getCharacter(card.characterId) : null;
      const who = a.bidderId ? ` · top ${formatCoins(a.currentBid)}🪙` : " · no bids yet";
      return `#${a.id} ${character ? esc(character.name) : "?"} (${a.status})${who}`;
    };
    const lines: string[] = [`<blockquote><b>🔨 Your auctions</b></blockquote>`];
    for (const a of mine.slice(0, 10)) {
      lines.push(await describe(a));
      if (a.status === "open" && !a.bidderId) kb.text(`Cancel #${a.id}`, `auc:cancel:${a.id}`).row();
    }
    lines.push(`\n<blockquote><b>💸 Where you're winning</b></blockquote>`);
    for (const a of bidding.filter((x) => x.status === "open").slice(0, 10)) lines.push(await describe(a));
    if (mine.length === 0 && bidding.length === 0) lines.push("<i>None yet — /auction a card or /bid on one.</i>");
    await say(ctx, lines.join("\n"), kb.inline_keyboard.length ? kb : undefined);
  });

  bot.command("cancelauction", async (ctx) => {
    const user = ctx.user;
    if (!user) return;
    const id = Number(cmdArgs(ctx).split(/\s+/)[0]);
    const res = await cancelAuction(ctx.store, user.id, id);
    await say(ctx, res === "ok" ? "Auction cancelled — card unlocked." : `Can't cancel (${res}). Auctions with bids can't be pulled.`);
  });

  bot.command(["auctionhistory", "ahistory"], async (ctx) => {
    const user = ctx.user;
    if (!user) return;
    const mine = (await ctx.store.auctionsBySeller(user.id)).filter((a) => a.status !== "open").slice(0, 10);
    if (mine.length === 0) {
      await say(ctx, "No finished auctions yet.");
      return;
    }
    const lines = [`<blockquote><b>🕰️ Auction history</b></blockquote>`];
    for (const a of mine) {
      const card = await ctx.store.getCard(a.cardId);
      const character = card ? await ctx.store.getCharacter(card.characterId) : null;
      lines.push(`#${a.id} ${character ? esc(character.name) : "?"} — ${a.status} · ${formatCoins(a.currentBid)}🪙`);
    }
    await say(ctx, lines.join("\n"));
  });

  bot.command(["gift", "give"], async (ctx) => {
    const user = ctx.user;
    if (!user) return;
    const args = cmdArgs(ctx).trim().split(/\s+/).filter(Boolean);
    const replied = ctx.message?.reply_to_message?.from;
    let cardId = NaN;
    let targetArg = "";
    if (replied && args.length === 1 && /^\d+$/.test(args[0])) {
      cardId = Number(args[0]);
      targetArg = String(replied.id);
    } else if (args.length >= 2 && /^\d+$/.test(args[0])) {
      cardId = Number(args[0]);
      targetArg = args[1];
    }
    if (!Number.isInteger(cardId)) {
      await say(ctx, "Usage: <code>/gift &lt;card id&gt; &lt;@user|id&gt;</code> (or reply to them with <code>/gift &lt;card id&gt;</code>).");
      return;
    }
    const target = /^-?\d+$/.test(targetArg)
      ? await ctx.store.getUser(Number(targetArg))
      : await ctx.store.getUserByUsername(targetArg);
    if (!target) {
      await say(ctx, "❌ Receiver not found — they need to /start the bot first, or use their numeric id.");
      return;
    }
    const result = await giftCard(ctx.store, user, target.id, cardId);
    if (result.status === "ok") {
      await say(ctx, `🎁 Gifted card <code>#${cardId}</code> to ${mention(target)}!`);
      await ctx.api.sendMessage(target.id, `🎁 ${esc(user.firstName || "Someone")} gifted you a card! Check /collection.`, { parse_mode: "HTML" }).catch(() => undefined);
    } else {
      await say(ctx, `❌ Can't gift (${result.status}).`);
    }
  });

  bot.command("pay", async (ctx) => {
    const user = ctx.user;
    if (!user) return;
    const args = cmdArgs(ctx).trim().split(/\s+/).filter(Boolean);
    const amount = parsePrice(args[0] ?? "");
    const target = await resolveTarget(ctx, args[1] ?? "");
    if (amount === null || !target) {
      await say(ctx, "Usage: <code>/pay &lt;amount&gt; &lt;@user|id&gt;</code> — e.g. <code>/pay 5k @name</code> (or reply).");
      return;
    }
    const result = await payCoins(ctx.store, user, target.id, amount);
    await say(ctx, result.status === "ok" ? `💸 Paid ${formatCoins(amount)}🪙 to ${mention(target)}.` : `❌ Payment failed (${result.status}).`);
  });

  bot.command("trade", async (ctx) => {
    const user = ctx.user;
    if (!user) return;
    const args = cmdArgs(ctx).trim().split(/\s+/).filter(Boolean);
    if (args.length !== 3 || !/^\d+$/.test(args[0]) || !/^\d+$/.test(args[2])) {
      await say(ctx, "Usage: <code>/trade &lt;your card id&gt; &lt;@user|id&gt; &lt;their card id&gt;</code> — e.g. <code>/trade 12 @name 34</code>. Both cards lock until someone responds (24h).");
      return;
    }
    const target = /^-?\d+$/.test(args[1])
      ? await ctx.store.getUser(Number(args[1]))
      : await ctx.store.getUserByUsername(args[1]);
    if (!target) {
      await say(ctx, "❌ Trade partner not found — they need to /start the bot first.");
      return;
    }
    const result = await proposeTrade(ctx.store, user, target.id, Number(args[0]), Number(args[2]), Math.floor(Date.now() / 1000));
    if (result.status === "ok") {
      const mine = await ctx.store.getCharacter((await ctx.store.getCard(Number(args[0])))?.characterId ?? 0);
      const theirs = await ctx.store.getCharacter((await ctx.store.getCard(Number(args[2])))?.characterId ?? 0);
      const text = `🔁 <b>Trade offer</b> from ${mention(user)}\n${mention(user)} gives <b>${esc(mine?.name ?? "?")}</b> ↔ ${mention(target)} gives <b>${esc(theirs?.name ?? "?")}</b>\n<i>${mention(target)} — accept or reject within 24h. Both cards are locked meanwhile.</i>`;
      await say(ctx, text, tradeKeyboard(result.trade.id));
      await ctx.api.sendMessage(target.id, `🔁 You have a trade offer from ${esc(user.firstName || "someone")}. Open the bot chat to respond — /trade gives the buttons.`, { parse_mode: "HTML" }).catch(() => undefined);
    } else {
      await say(ctx, `❌ Trade failed (${result.status}).`);
    }
  });

  bot.callbackQuery(/^trade:(accept|reject):(\d+)$/, async (ctx) => {
    const user = ctx.user;
    if (!user) return;
    const accept = ctx.match[1] === "accept";
    const result = await respondTrade(ctx.store, Number(ctx.match[2]), user.id, accept, Math.floor(Date.now() / 1000));
    if (result.status === "ok") {
      await ctx.answerCallbackQuery({ text: accept ? "Trade accepted 🔁" : "Trade rejected.", show_alert: true });
    } else {
      await toast(ctx, `Can't respond (${result.status}).`, true);
    }
  });

  bot.command(["wishlist", "wish"], async (ctx) => {
    const user = ctx.user;
    if (!user) return;
    const arg = cmdArgs(ctx);
    if (!arg) {
      const ids = await ctx.store.wishlistOf(user.id);
      if (ids.length === 0) {
        await say(ctx, "⭐ Wishlist empty — <code>/wish &lt;character name&gt;</code> to track one. You'll be told when you catch it.");
        return;
      }
      const lines = ["⭐ <b>Your wishlist</b>"];
      for (const id of ids) {
        const c = await ctx.store.getCharacter(id);
        if (c) lines.push(`• ${c.art} ${esc(c.name)} · ${rarityLabel(c.rarity)}`);
      }
      await say(ctx, lines.join("\n"));
      return;
    }
    const character = await findCharacterByGuess(ctx.store, arg);
    if (!character) {
      await say(ctx, "❌ Character not found. Try <code>/check &lt;name&gt;</code>.");
      return;
    }
    await ctx.store.addWishlist(user.id, character.id);
    await say(ctx, `⭐ Added <b>${esc(character.name)}</b> to your wishlist.`);
  });

  bot.command(["unwish", "unwishlist"], async (ctx) => {
    const user = ctx.user;
    if (!user) return;
    const character = await findCharacterByGuess(ctx.store, cmdArgs(ctx));
    if (!character) {
      await say(ctx, "❌ Character not found.");
      return;
    }
    await ctx.store.removeWishlist(user.id, character.id);
    await say(ctx, `Removed <b>${esc(character.name)}</b> from your wishlist.`);
  });
}

