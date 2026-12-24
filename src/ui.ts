// Bot UI kit: every panel text and inline keyboard in one place, so the
// handlers stay thin. Buttons use Bot API styles (primary/success/danger)
// and an optional custom-emoji icon when BUTTON_EMOJI_ID is configured.

import { InlineKeyboard } from "grammy";
import type { InlineKeyboardButton } from "grammy/types";
import {
  PREMIUM_TIERS, QUESTS, RARITIES, SHOP_RARITIES, escapeHtml, formatCoins,
  formatDuration, shopPrice,
} from "./game.js";
import { t } from "./i18n.js";
import type { BotConfig } from "./env.js";
import type { Auction, Character, Group, Listing, User } from "./store/types.js";

export { escapeHtml };
export const esc = escapeHtml;

export function mention(user: { id: number; firstName: string }): string {
  return `<a href="tg://user?id=${user.id}">${esc(user.firstName || "collector")}</a>`;
}

export function rarityLabel(key: string): string {
  const rarity = RARITIES.find((r) => r.key === key);
  return rarity ? `${rarity.emoji} ${rarity.label}` : key;
}

function icon(cfg: BotConfig, text: string): string | InlineKeyboardButton.CallbackButton {
  if (cfg.buttonEmojiId) {
    return { text, icon_custom_emoji_id: cfg.buttonEmojiId } as InlineKeyboardButton.CallbackButton;
  }
  return text;
}

export function homeKeyboard(
  cfg: BotConfig, lang: string | undefined, botUsername: string | undefined,
  opts: { privateChat: boolean },
): InlineKeyboard {
  const kb = new InlineKeyboard();
  kb.text(icon(cfg, `🎴 ${t(lang, "collection")}`), "nav:collection").style("primary");
  kb.text(`💰 ${t(lang, "wallet")}`, "nav:wallet");
  kb.row();
  kb.text(`🛍️ ${t(lang, "shop")}`, "nav:shop");
  kb.text(`🏷️ ${t(lang, "market")}`, "nav:market");
  kb.row();
  kb.text(`🔨 ${t(lang, "auctions")}`, "nav:auctions");
  kb.text(`🏆 ${t(lang, "top")}`, "nav:top");
  kb.row();
  if (cfg.webappUrl) {
    kb.webApp("✨ Open Mini App", cfg.webappUrl);
    kb.row();
  }
  kb.text(`👑 ${t(lang, "premium")}`, "nav:premium").style("success");
  kb.text(`❓ ${t(lang, "help")}`, "nav:help");
  if (!opts.privateChat && botUsername) {
    kb.row();
    kb.url("➕ Add me to a group", `https://t.me/${botUsername}?startgroup=true`);
  }
  if (opts.privateChat && botUsername) {
    kb.row();
    kb.url("➕ Add me to a group", `https://t.me/${botUsername}?startgroup=true`);
  }
  if (cfg.supportUrl) kb.url("💬 Support", cfg.supportUrl);
  return kb;
}

export function walletKeyboard(): InlineKeyboard {
  return new InlineKeyboard()
    .text("📅 Daily", "nav:daily").style("success")
    .text("🎲 Spin", "nav:spin")
    .row()
    .text("🎯 Quests", "nav:quests")
    .text("🏅 Badges", "nav:badges")
    .row()
    .text("🏠 Home", "nav:home");
}

export function helpKeyboard(topic = "home", lang?: string): InlineKeyboard {
  const kb = new InlineKeyboard();
  if (topic !== "home") {
    kb.text(`⬅️ ${t(lang, "back")}`, "nav:help").row();
  }
  kb.text("🎴 Play", "help:play")
    .text("💰 Economy", "help:trade")
    .row()
    .text("🛡️ Staff", "help:staff")
    .text("🏠 Home", "nav:home");
  return kb;
}

export const HELP_HOME = `<blockquote><b>✨ Fiona — Waifu Collector</b></blockquote>
Chat in a group until a character spawns, then type its exact name to catch it. First correct guess wins the card.

<blockquote expandable><b>Quick start</b>
• Send <code>${"100"}</code> group messages → a spawn appears
• Type the character's name to claim it
• <code>/daily</code> every day for streaks, <code>/spin</code> for bonus coins
• Spend coins in the <code>/shop</code>, flip cards on the <code>/market</code>, or bid in <code>/auction</code></blockquote>`;

export const HELP_TOPICS: Record<string, string> = {
  play: `<blockquote><b>🎴 Playing</b></blockquote>
<blockquote expandable><code>/collection</code> <code>/harem</code> — your album (grouped by series)
<code>/fav</code> — favourite a card · <code>/hmode</code> — rarity filter
<code>/profile</code> — your card · <code>/check</code> — look up a character
<code>/summon</code> <code>/guess</code> — catch by name without chatting
<code>/checkspawn</code> — what's alive right now
<code>/hclaim</code> — one free claim every 24h
<code>/nguess</code> — picture-name quiz for coins</blockquote>`,
  trade: `<blockquote><b>💰 Economy &amp; trading</b></blockquote>
<blockquote expandable><code>/balance</code> · <code>/daily</code> · <code>/spin</code> · <code>/streak</code>
<code>/quests</code> · <code>/achievements</code> · <code>/top</code>
<code>/shop</code> — buy by rarity (Premium −10%)
<code>/market</code> buy · <code>/sell &lt;card id&gt;</code> · <code>/sellall</code> duplicates
<code>/auction</code> · <code>/bid</code> · <code>/mybids</code> · <code>/cancelauction</code>
<code>/gift</code> · <code>/pay</code> · <code>/trade</code> · <code>/redeem</code>
<code>/premium</code> — Silver/Gold/Diamond with Telegram Stars</blockquote>`,
  staff: `<blockquote><b>🛡️ Group staff</b></blockquote>
<blockquote expandable>Admins, sudo and the owner can:
<code>/addchar</code> (reply to a photo) · <code>/updatechar</code> · <code>/delchar</code>
<code>/spawn</code> · <code>/checkspawn</code> · <code>/chance</code> · <code>/setspawn</code>
<code>/ban</code> <code>/unban</code> <code>/warn</code> <code>/warns</code> <code>/kick</code> <code>/mute</code> <code>/pin</code> <code>/purge</code> <code>/lock</code>
<code>/setwelcome</code> · <code>/tagall</code> · <code>/ginfo</code>
Owner: <code>/owner</code> <code>/gencode</code> <code>/broadcast</code> <code>/export</code> <code>/addsudo</code></blockquote>`,
};

export function collectionKeyboard(page: number, pages: number, filter: string): InlineKeyboard {
  const kb = new InlineKeyboard();
  if (page > 0) kb.text("⬅️ Prev", `coll:p:${page - 1}:${filter}`);
  kb.text(`📄 ${page + 1}/${Math.max(1, pages)}`, "coll:noop");
  if (page + 1 < pages) kb.text("Next ➡️", `coll:p:${page + 1}:${filter}`);
  kb.row().text("🎛️ Filter rarity", `coll:filter:${filter}`);
  return kb;
}

export function rarityFilterKeyboard(current: string): InlineKeyboard {
  const kb = new InlineKeyboard();
  const mark = (key: string) => (current === key ? "✅ " : "");
  const buttons: [string, string][] = [
    [`${mark("all")}All`, "coll:p:0:all"],
    ...RARITIES.map((r) => [`${mark(r.key)}${r.emoji} ${r.label.replace(" Edition", "")}`, `coll:p:0:${r.key}`] as [string, string]),
  ];
  buttons.forEach(([label, data], i) => {
    kb.text(label, data);
    if (i % 3 === 2) kb.row();
  });
  return kb;
}

export function shopKeyboard(premium: boolean): InlineKeyboard {
  const kb = new InlineKeyboard();
  void premium;
  let col = 0;
  for (const rarity of SHOP_RARITIES) {
    kb.text(`${rarity.emoji} ${rarity.label} · ${formatCoins(shopPrice(rarity.key, premium))}`, `shop:buy:${rarity.key}`);
    col += 1;
    if (col % 2 === 0) kb.row();
  }
  return kb;
}

export function spawnKeyboard(hintUsed: boolean): InlineKeyboard {
  const kb = new InlineKeyboard();
  if (!hintUsed) kb.text("💡 Hint · 50🪙", "spawn:hint").style("primary");
  kb.text("⏰ Check spawn", "spawn:check");
  return kb;
}

export function questKeyboard(user: User, now: number): InlineKeyboard {
  void now;
  const kb = new InlineKeyboard();
  const state = (done: boolean, claimed: boolean) => (claimed ? "✅ Claimed" : done ? "🎁 Claim" : "…");
  kb.text(`${state(user.questCatch >= 1, user.questCatchClaimed)} Catch`, "quest:catch")
    .text(`${state(user.questMsgs >= QUESTS.msgs.goal, user.questMsgsClaimed)} Messages`, "quest:msgs")
    .row()
    .text("📅 Daily claim", "nav:daily")
    .text("🏠 Home", "nav:home");
  return kb;
}

export function premiumKeyboard(): InlineKeyboard {
  const kb = new InlineKeyboard();
  for (const tier of PREMIUM_TIERS) {
    kb.text(`${tier.emoji} ${tier.label} · ${tier.stars} ⭐`, `prem:buy:${tier.key}`).row();
  }
  kb.text("🏠 Home", "nav:home");
  return kb;
}

export function auctionKeyboard(auction: Auction): InlineKeyboard {
  const kb = new InlineKeyboard();
  const next = auction.currentBid > 0
    ? auction.currentBid + Math.max(100, Math.floor(auction.currentBid * 0.05))
    : auction.startPrice;
  kb.text(`🔨 Bid ${formatCoins(next)}`, `auc:bid:${auction.id}:${next}`).style("success");
  kb.text("✏️ Custom bid", `auc:custom:${auction.id}`);
  return kb;
}

export function listingKeyboard(listing: Listing): InlineKeyboard {
  return new InlineKeyboard()
    .text(`🛒 Buy · ${formatCoins(listing.price)}🪙`, `mkt:buy:${listing.id}`).style("success");
}

export function tradeKeyboard(tradeId: number): InlineKeyboard {
  return new InlineKeyboard()
    .text("✅ Accept trade", `trade:accept:${tradeId}`).style("success")
    .text("❌ Reject", `trade:reject:${tradeId}`).style("danger");
}

export function cardKeyboard(cardId: number, isFav: boolean): InlineKeyboard {
  const kb = new InlineKeyboard();
  kb.text(isFav ? "💔 Unfavourite" : "❤️ Favourite", `card:fav:${cardId}`);
  kb.row()
    .text("💸 Sell", `card:sell:${cardId}`)
    .text("🎁 Gift", `card:gift:${cardId}`);
  return kb;
}

export function ownerKeyboard(): InlineKeyboard {
  return new InlineKeyboard()
    .text("🔄 Refresh", "own:refresh").style("primary")
    .text("💾 Export data", "own:export")
    .row()
    .text("🏠 Home", "nav:home");
}

export function backKeyboard(target = "nav:home"): InlineKeyboard {
  return new InlineKeyboard().text("⬅️ Back", target);
}

export function premiumText(): string {
  const lines = PREMIUM_TIERS.map(
    (tier) => `${tier.emoji} <b>${tier.label}</b> — ${tier.stars} ⭐ / ${tier.days} days\n<i>${tier.perks}</i>`,
  ).join("\n\n");
  return `<blockquote><b>👑 Fiona Premium</b></blockquote>\n${lines}\n\nPay with Telegram Stars — activation is instant and stacks if you renew early.`;
}

export function spawnCaption(character: Character, group: Group, expiresIn: number): string {
  void group;
  const rarity = RARITIES.find((r) => r.key === character.rarity);
  return `<blockquote><b>${rarity ? `${rarity.emoji} ${rarity.label}` : character.rarity}</b> has appeared!</blockquote>
A wild character is hiding in this chat. Type its <b>exact name</b> to claim it — first correct guess wins.
<blockquote expandable>⏳ It flees in ${formatDuration(expiresIn)}. Series hints cost 50🪙 with the button below.</blockquote>`;
}

export function characterLine(character: Character): string {
  const rarity = RARITIES.find((r) => r.key === character.rarity);
  return `${character.art} <b>${esc(character.name)}</b> · ${esc(character.series)} · ${rarity ? `${rarity.emoji} ${rarity.label}` : character.rarity}`;
}

export function profileText(user: User, cardCount: number, uniqueCount: number, now: number): string {
  const premium = user.premiumUntil > now
    ? `👑 ${user.premiumTier || "Premium"} · ${formatDuration(user.premiumUntil - now)} left`
    : "—";
  return `<blockquote><b>${esc(user.firstName || "Collector")}</b> ${user.premiumUntil > now ? "👑" : ""}</blockquote>
🎴 Cards: <b>${cardCount}</b> (${uniqueCount} unique)
💰 Coins: <b>${formatCoins(user.balance)}</b>
🎯 Total catches: <b>${user.claims}</b>
🔥 Streak: <b>${user.streak}</b> (best ${user.bestStreak})
👑 Premium: ${premium}`;
}

export function groupInfoText(group: Group, members: number, alive: Character | null, expiresIn: number): string {
  return `<blockquote><b>Group overview</b></blockquote>
👥 Tracked members: <b>${members}</b>
💬 Messages to spawn: every <b>${group.spawnEvery}</b>
⏳ Spawn lifetime: <b>${group.spawnSeconds}s</b>
🔒 Locked: <b>${group.locked ? "yes" : "no"}</b>
🎴 Alive now: ${alive ? `<b>${esc(alive.name)}</b> (${formatDuration(Math.max(0, expiresIn))} left)` : "none"}`;
}
