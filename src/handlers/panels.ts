// Home surfaces: /start, /help, and the single-panel inline navigation
// (nav:*, coll:*, shop:*, spawn:*). Everything edits one message in place
// instead of flooding the chat — the core of the new Bot UI.

import type { InlineKeyboard } from "grammy";
import { ACHIEVEMENTS, formatCoins, premiumActive } from "../game.js";
import { buyHint, buyShop, cancelAuction, claimDaily, collectionView, rollQuestDay, syncAchievements } from "../services.js";
import type { Store, User } from "../store/types.js";
import { audit, cmdArgs, isPrivate, loadingFlash, say, showPanel, toast } from "../ctx.js";
import type { MyContext } from "../ctx.js";
import { HELP_HOME, HELP_TOPICS, backKeyboard, collectionKeyboard, esc, helpKeyboard, homeKeyboard, mention, premiumKeyboard, premiumText, profileText, questKeyboard, rarityFilterKeyboard, rarityLabel, shopKeyboard, walletKeyboard } from "../ui.js";
import { doSpin } from "./economy.js";
import { sendPremiumInvoice } from "./premium.js";
import { renderAuctionsPanel, renderMarketPanel, doBuyListing, doPlaceBid } from "./trade.js";
import { renderOwnerPanel } from "./owner.js";
import { PREMIUM_TIER_BY_KEY, RARITY_BY_KEY } from "../game.js";

const PAGE_SIZE = 10;

export async function renderCollectionPanel(
  store: Store, target: User, page: number, filter: string,
): Promise<{ text: string; keyboard: InlineKeyboard; totalCopies: number }> {
  const [entriesAll, catalogue] = await Promise.all([
    collectionView(store, target.id),
    store.listCharacters(),
  ]);
  const totalCopies = entriesAll.reduce((s, e) => s + e.copies, 0);
  const isRarityFilter = filter === "all" || Boolean(RARITY_BY_KEY[filter]);
  const entries = entriesAll.filter((e) =>
    filter === "all"
      ? true
      : isRarityFilter
        ? e.character.rarity === filter
        : e.character.series.toLowerCase().includes(filter.toLowerCase())
          || e.character.name.toLowerCase().includes(filter.toLowerCase()),
  );
  const pages = Math.max(1, Math.ceil(entries.length / PAGE_SIZE));
  const safePage = Math.min(Math.max(0, page), pages - 1);
  const slice = entries.slice(safePage * PAGE_SIZE, (safePage + 1) * PAGE_SIZE);
  const catalogueBySeries = new Map<string, number>();
  for (const c of catalogue) catalogueBySeries.set(c.series, (catalogueBySeries.get(c.series) ?? 0) + 1);
  const ownedBySeries = new Map<string, number>();
  for (const e of entriesAll) ownedBySeries.set(e.character.series, (ownedBySeries.get(e.character.series) ?? 0) + 1);

  let text = `🎒 <b>${esc(target.firstName || "Collector")}'s Collection</b> (Total: ${totalCopies})`;
  if (entriesAll.length === 0) {
    text += `\n\n<i>No cards yet — chat in a group until one spawns, then type its name!</i>`;
    return { text, keyboard: backKeyboard(), totalCopies };
  }
  if (entries.length === 0) {
    text += `\n\n<i>Nothing matches this filter.</i>`;
    return { text, keyboard: collectionKeyboard(safePage, pages, filter), totalCopies };
  }
  let lastSeries = "";
  const lines: string[] = [];
  for (const entry of slice) {
    if (entry.character.series !== lastSeries) {
      lastSeries = entry.character.series;
      lines.push(
        `\n<b>${esc(lastSeries)}</b> ${ownedBySeries.get(lastSeries) ?? 0}/${catalogueBySeries.get(lastSeries) ?? 0}`,
      );
    }
    const rarity = RARITY_BY_KEY[entry.character.rarity];
    lines.push(
      `◈ <code>${entry.firstCardId}</code> ${entry.character.art} ${esc(entry.character.name)} ${rarity?.emoji ?? ""} ×${entry.copies}`,
    );
  }
  text += `\n${lines.join("\n")}\n\n<b>Page:</b> ${safePage + 1}/${pages}${filter !== "all" ? ` · filter: ${esc(filter)}` : ""}`;
  return { text, keyboard: collectionKeyboard(safePage, pages, filter), totalCopies };
}

async function walletText(ctx: MyContext, user: User): Promise<string> {
  const now = Math.floor(Date.now() / 1000);
  const premium = premiumActive(user.premiumUntil, now)
    ? `👑 ${esc(user.premiumTier || "Premium")} active`
    : "No premium — <code>/premium</code>";
  return `<blockquote><b>💰 Wallet</b></blockquote>🪙 <b>${formatCoins(user.balance)}</b> coins\n${premium}\n🔥 Streak ${user.streak} · 🎴 Catches ${user.claims}`;
}

async function topText(ctx: MyContext): Promise<string> {
  const [rich, collectors] = await Promise.all([
    ctx.store.topUsers("balance", 10),
    ctx.store.topUsers("claims", 5),
  ]);
  const medal = (i: number) => (i === 0 ? "🥇" : i === 1 ? "🥈" : i === 2 ? "🥉" : `${i + 1}.`);
  const lines = rich.map((u, i) => `${medal(i)} ${mention(u)} — ${formatCoins(u.balance)}🪙`).join("\n");
  const claimLines = collectors.map((u, i) => `${medal(i)} ${mention(u)} — ${u.claims} catches`).join("\n");
  return `<blockquote><b>🏆 Richest collectors</b></blockquote>\n${lines || "<i>No players yet.</i>"}\n\n<blockquote><b>🎴 Top catchers</b></blockquote>\n${claimLines}`;
}

function homeText(ctx: MyContext, user: User): string {
  const name = esc(user.firstName || "collector");
  if (isPrivate(ctx)) {
    return `<blockquote><b>✨🌸 Fiona</b> · <b>${name}</b></blockquote>
Your waifu collection lives here. Catch characters in groups, grow your album, trade with friends, and chase the rarest cards.
<blockquote expandable><b>How to play</b>
• Chat in a group — a character spawns every ${"~100"} messages
• Type its exact name to claim it (first correct guess wins)
• /daily + /spin keep your purse full</blockquote>`;
  }
  return `<blockquote><b>✨ Fiona</b> · hi ${name}!</blockquote>
Chat here until a character spawns, then type its exact name to catch it. Use the buttons below or <code>/help</code>.`;
}

async function showHome(ctx: MyContext): Promise<void> {
  const user = ctx.user;
  if (!user) return;
  await showPanel(ctx, homeText(ctx, user), homeKeyboard(ctx.cfg, ctx.from?.language_code, ctx.me.username, { privateChat: isPrivate(ctx) }));
}

export function registerPanels(bot: import("grammy").Bot<MyContext>): void {
  bot.command("start", async (ctx) => {
    const user = ctx.user;
    if (!user) return;
    const payload = cmdArgs(ctx);
    // Referral: /start <referrerId> credits both sides exactly once.
    if (isPrivate(ctx) && /^-?\d+$/.test(payload)) {
      const referrerId = Number(payload);
      const seen = await ctx.store.metaGet(`ref:${user.id}`);
      if (referrerId !== user.id && !seen) {
        const referrer = await ctx.store.getUser(referrerId);
        if (referrer) {
          await ctx.store.metaSet(`ref:${user.id}`, String(referrerId));
          await ctx.store.patchUser(user.id, { balance: user.balance + 500 });
          await ctx.store.patchUser(referrerId, { balance: referrer.balance + 2_000 });
        }
      }
    }
    if (isPrivate(ctx) && !payload) await loadingFlash(ctx);
    const fresh = (await ctx.store.getUser(user.id)) ?? user;
    await say(ctx, homeText(ctx, fresh), homeKeyboard(ctx.cfg, ctx.from?.language_code, ctx.me.username, { privateChat: isPrivate(ctx) }));
    await audit(ctx, "Start", `${fresh.id} · ${fresh.username ? `@${fresh.username}` : fresh.firstName}`);
  });

  bot.command("ping", async (ctx) => {
    if (!ctx.chat) return;
    const started = Date.now();
    const probe = await ctx.api.sendMessage(ctx.chat.id, "…");
    await ctx.api.editMessageText(ctx.chat.id, probe.message_id, `🏓 Pong — ${Date.now() - started} ms`, { parse_mode: "HTML" }).catch(() => undefined);
  });

  bot.command(["help", "menu", "commands"], async (ctx) => {
    await say(ctx, HELP_HOME, helpKeyboard("home", ctx.from?.language_code));
  });

  bot.callbackQuery(/^help:(\w+)$/, async (ctx) => {
    const topic = ctx.match[1];
    if (topic === "home") {
      await showPanel(ctx, HELP_HOME, helpKeyboard("home", ctx.from?.language_code));
    } else if (HELP_TOPICS[topic]) {
      await showPanel(ctx, HELP_TOPICS[topic], helpKeyboard(topic, ctx.from?.language_code));
    }
    await toast(ctx, "Help");
  });

  bot.on("callback_query:data", async (ctx, next) => {
    const data = ctx.callbackQuery.data;
    const user = ctx.user;
    const now = Math.floor(Date.now() / 1000);

    if (data.startsWith("nav:")) {
      if (!user) return;
      const page = data.slice(4);
      switch (page) {
        case "home":
          await showHome(ctx);
          break;
        case "wallet": {
          const fresh = (await ctx.store.getUser(user.id)) ?? user;
          await showPanel(ctx, await walletText(ctx, fresh), walletKeyboard());
          break;
        }
        case "daily": {
          const result = await claimDaily(ctx.store, user, now);
          if (result.status === "ok") {
            const fresh = (await ctx.store.getUser(user.id)) ?? user;
            await showPanel(ctx, `📅 Daily claimed! <b>+${formatCoins(result.payout)}</b> 🪙 · streak ${result.streak}\n\n${await walletText(ctx, fresh)}`, walletKeyboard());
          } else {
            await toast(ctx, "Daily already claimed — come back soon.", true);
          }
          break;
        }
        case "spin":
          await doSpin(ctx, user);
          break;
        case "quests": {
          const rolled = rollQuestDay(user, now);
          await showPanel(
            ctx,
            `<blockquote><b>🎯 Today's quests</b></blockquote>\n🎴 Catch — ${rolled.questCatch}/1\n💬 Messages — ${rolled.questMsgs}/15\nClaim rewards with the buttons.`,
            questKeyboard(rolled, now),
          );
          break;
        }
        case "badges": {
          const have = new Set(await ctx.store.achievementsOf(user.id));
          const lines = ACHIEVEMENTS.map(([key, label]) => `${have.has(key) ? "✅" : "▫️"} ${label}`);
          await showPanel(ctx, `<blockquote><b>🏅 Badges</b> (${have.size}/${ACHIEVEMENTS.length})</blockquote>\n${lines.join("\n")}`, backKeyboard("nav:wallet"));
          break;
        }
        case "collection": {
          const filter = user.hmode || "all";
          const panel = await renderCollectionPanel(ctx.store, user, 0, filter);
          await showPanel(ctx, panel.text, panel.keyboard);
          break;
        }
        case "shop": {
          const fresh = (await ctx.store.getUser(user.id)) ?? user;
          const premium = premiumActive(fresh.premiumUntil, now);
          await showPanel(
            ctx,
            `<blockquote><b>🛍️ Shop</b></blockquote>Balance ${formatCoins(fresh.balance)}🪙${premium ? " · 👑 premium −10%" : ""}\nPick a rarity — you'll receive a random character of it.`,
            shopKeyboard(premium),
          );
          break;
        }
        case "market": {
          const panel = await renderMarketPanel(ctx);
          await showPanel(ctx, panel.text, panel.keyboard);
          break;
        }
        case "auctions": {
          const panel = await renderAuctionsPanel(ctx);
          await showPanel(ctx, panel.text, panel.keyboard);
          break;
        }
        case "top":
          await showPanel(ctx, await topText(ctx), backKeyboard("nav:home"));
          break;
        case "premium":
          await showPanel(ctx, premiumText(), premiumKeyboard());
          break;
        case "help":
          await showPanel(ctx, HELP_HOME, helpKeyboard("home", ctx.from?.language_code));
          break;
        case "profile": {
          const cards = await ctx.store.cardsByUser(user.id);
          const unique = new Set(cards.map((c) => c.characterId)).size;
          await showPanel(ctx, profileText(user, cards.length, unique, now), backKeyboard("nav:home"));
          break;
        }
        case "owner": {
          const panel = await renderOwnerPanel(ctx);
          await showPanel(ctx, panel.text, panel.keyboard);
          break;
        }
        default:
          await toast(ctx, "Coming soon 👀");
      }
      return;
    }

    if (data.startsWith("coll:")) {
      if (!user) return;
      const parts = data.split(":");
      if (parts[1] === "filter") {
        await showPanel(ctx, "🎛️ <b>Filter by rarity</b>", rarityFilterKeyboard(parts[2] ?? user.hmode ?? "all"));
        return;
      }
      if (parts[1] === "noop") {
        await toast(ctx, "You're already here.");
        return;
      }
      const pageNum = Number(parts[2] ?? "0") || 0;
      const filter = parts.slice(3).join(":") || "all";
      const target = (await ctx.store.getUser(user.id)) ?? user;
      const panel = await renderCollectionPanel(ctx.store, target, pageNum, filter);
      await showPanel(ctx, panel.text, panel.keyboard);
      return;
    }

    if (data === "spawn:hint") {
      if (!user || !ctx.chat) return;
      const result = await buyHint(ctx.store, ctx.chat.id, user, now);
      if (result.status === "ok") {
        const plain = result.text.replace(/<[^>]+>/g, "");
        try {
          await (ctx.api as unknown as { raw: { sendMessage(p: Record<string, unknown>): Promise<unknown> } })
            .raw.sendMessage({
              chat_id: ctx.chat.id,
              receiver_user_id: user.id,
              text: `${plain} · −${formatCoins(50)}🪙`,
              parse_mode: "HTML",
            });
          await toast(ctx, "Hint sent to you 👀");
        } catch {
          await ctx.answerCallbackQuery({ text: plain, show_alert: true });
        }
      } else if (result.status === "poor") {
        await toast(ctx, "Not enough coins for a hint (50🪙).", true);
      } else if (result.status === "used") {
        await toast(ctx, "Hint already used for this spawn.", true);
      } else {
        await toast(ctx, "No character is alive right now.", true);
      }
      return;
    }

    if (data === "spawn:check") {
      const spawn = ctx.chat ? await ctx.store.getSpawn(ctx.chat.id) : null;
      if (!spawn) {
        await toast(ctx, "Nothing alive right now. Chat to spawn one!", true);
        return;
      }
      const left = spawn.expiresAt - now;
      await toast(ctx, left > 0 ? `A character is alive — ${left}s left!` : "It just ran away…", left <= 0);
      return;
    }

    if (data.startsWith("shop:buy:")) {
      if (!user) return;
      const rarityKey = data.slice("shop:buy:".length);
      const result = await buyShop(ctx.store, user, rarityKey, now);
      if (result.status === "ok") {
        const fresh = (await ctx.store.getUser(user.id)) ?? user;
        await syncAchievements(ctx.store, fresh, now);
        await showPanel(
          ctx,
          `🛍️ You bought <b>${esc(result.character.name)}</b> ${result.character.art}\n${rarityLabel(result.character.rarity)} · −${formatCoins(result.price)}🪙 · Balance ${formatCoins(fresh.balance)}`,
          shopKeyboard(premiumActive(fresh.premiumUntil, now)),
        );
      } else if (result.status === "poor") {
        await toast(ctx, `Not enough coins — need ${formatCoins(result.price)}🪙.`, true);
      } else if (result.status === "empty") {
        await toast(ctx, "No characters of that rarity yet.", true);
      } else {
        await toast(ctx, "That rarity isn't sold.", true);
      }
      return;
    }

    if (data.startsWith("mkt:buy:")) {
      if (!user) return;
      await doBuyListing(ctx, user, Number(data.slice("mkt:buy:".length)));
      return;
    }
    if (data.startsWith("auc:bid:")) {
      if (!user) return;
      const [, , idRaw, amountRaw] = data.split(":");
      await doPlaceBid(ctx, user, Number(idRaw), Number(amountRaw));
      return;
    }
    if (data.startsWith("auc:custom:")) {
      if (!user || !ctx.chat) return;
      const auctionId = Number(data.slice("auc:custom:".length));
      await ctx.store.setState({
        userId: user.id, chatId: ctx.chat.id, action: "auction_bid",
        data: String(auctionId), expiresAt: now + 10 * 60,
      });
      await toast(ctx, "✏️ Send your bid amount now (e.g. 25k).", true);
      return;
    }
    if (data.startsWith("auc:cancel:")) {
      if (!user) return;
      const res = await cancelAuction(ctx.store, user.id, Number(data.slice("auc:cancel:".length)));
      await toast(ctx, res === "ok" ? "Auction cancelled." : `Can't cancel (${res}).`, res !== "ok");
      return;
    }
    if (data.startsWith("prem:buy:")) {
      const tier = PREMIUM_TIER_BY_KEY[data.slice("prem:buy:".length)];
      if (!tier) {
        await toast(ctx, "Unknown tier.", true);
        return;
      }
      try {
        await sendPremiumInvoice(ctx, tier);
      } catch {
        await toast(ctx, "Stars checkout unavailable right now.", true);
      }
      return;
    }

    await next();
  });
}
