// Bot UI kit for Telegram Serverless: panel texts and inline keyboards as
// plain Bot API JSON (tgcloud's `api` proxy takes objects directly — no
// framework builder needed). Buttons use Bot API styles
// (primary/success/danger) and, when the owner configured premium emoji ids,
// an `icon_custom_emoji_id`. Everything degrades to plain emoji text.
import {
  PREMIUM_TIERS, QUESTS, RARITIES, SHOP_RARITIES, escapeHtml, formatCoins,
  formatDuration, shopPrice,
} from './game.js';
import { t } from './i18n.js';
import { pe } from './emoji.js';

export { escapeHtml };
export const esc = escapeHtml;

let icons = {};
export function setIcons(map) { icons = map ?? {}; }
function iconId(key) { return icons[key] || ''; }

/** Premium-emoji-aware inline emoji for texts. */
export function em(key, fallback) { return pe(iconId(key), fallback); }

export function mention(user) {
  return `<a href="tg://user?id=${user.id}">${esc(user.firstName || 'collector')}</a>`;
}

export function rarityLabel(key) {
  const rarity = RARITIES.find((r) => r.key === key);
  return rarity ? `${rarity.emoji} ${rarity.label}` : key;
}

function btn(text, data, opts = {}) {
  const b = { text, callback_data: data };
  if (opts.style) b.style = opts.style;
  if (opts.icon) {
    const id = iconId(opts.icon);
    if (id) b.icon_custom_emoji_id = id;
  }
  return b;
}
function urlBtn(text, url) { return { text, url }; }
function webAppBtn(text, url) { return { text, web_app: { url } }; }

export function homeKeyboard({ lang, botUsername, privateChat, supportUrl, webappUrl }) {
  const rows = [
    [btn(`🎴 ${t(lang, 'collection')}`, 'nav:collection', { style: 'primary', icon: 'cards' }),
     btn(`💰 ${t(lang, 'wallet')}`, 'nav:wallet', { icon: 'wallet' })],
    [btn(`🛍️ ${t(lang, 'shop')}`, 'nav:shop'), btn(`🏷️ ${t(lang, 'market')}`, 'nav:market')],
    [btn(`🔨 ${t(lang, 'auctions')}`, 'nav:auctions'), btn(`🏆 ${t(lang, 'top')}`, 'nav:top')],
  ];
  if (webappUrl) rows.push([webAppBtn('✨ Open Mini App', webappUrl)]);
  rows.push([
    btn(`${em('crown', '👑')} ${t(lang, 'premium')}`, 'nav:premium', { style: 'success' }),
    btn(`❓ ${t(lang, 'help')}`, 'nav:help'),
  ]);
  const tail = [];
  if (botUsername) tail.push(urlBtn('➕ Add me to a group', `https://t.me/${botUsername}?startgroup=true`));
  if (supportUrl) tail.push(urlBtn('💬 Support', supportUrl));
  if (tail.length) rows.push(tail);
  void privateChat;
  return { inline_keyboard: rows };
}

export function walletKeyboard() {
  return { inline_keyboard: [
    [btn('📅 Daily', 'nav:daily', { style: 'primary' }), btn('🎲 Spin', 'nav:spin')],
    [btn('🎯 Quests', 'nav:quests'), btn('🏅 Badges', 'nav:badges')],
    [btn('🏠 Home', 'nav:home')],
  ] };
}

export function helpKeyboard(topic = 'home', lang) {
  const mark = (k) => (topic === k ? '• ' : '');
  return { inline_keyboard: [
    [btn(`${mark('play')}🎴 Play`, 'help:play'), btn(`${mark('trade')}💰 Economy`, 'help:trade')],
    [btn(`${mark('staff')}🛡️ Staff`, 'help:staff'), btn('🏠 Home', 'nav:home')],
  ] };
}

export const HELP_HOME = `<blockquote><b>✨ Summon Bot — Waifu Collector</b></blockquote>
Chat in a group until a character spawns, then type its exact name to catch it. First correct guess wins the card.

<blockquote expandable><b>Quick start</b>
• Send <code>100</code> group messages → a spawn appears
• Type the character's name to claim it
• <code>/daily</code> every day for streaks, <code>/spin</code> for bonus coins
• Spend coins in the <code>/shop</code>, flip cards on the <code>/market</code>, or bid in <code>/auction</code></blockquote>`;

export const HELP_TOPICS = {
  play: `<blockquote><b>🎴 Playing</b></blockquote>
<blockquote expandable><code>/collection</code> <code>/harem</code> — your album (grouped by series)
<code>/fav</code> — favourite a card · <code>/hmode</code> — rarity filter
<code>/profile</code> — your card · <code>/check</code> — look up a character
<code>/summon</code> <code>/guess</code> — catch by name without chatting
<code>/checkspawn</code> — what's alive right now
<code>/hclaim</code> — one free claim every 24h
<code>/nguess</code> — picture-name quiz for coins
<code>/sets</code> — series progress + set bonuses · <code>/value</code> — album value</blockquote>`,
  trade: `<blockquote><b>💰 Economy &amp; trading</b></blockquote>
<blockquote expandable><code>/balance</code> · <code>/daily</code> · <code>/spin</code> · <code>/streak</code>
<code>/quests</code> · <code>/achievements</code> · <code>/top</code>
<code>/shop</code> — buy by rarity (Premium −10%)
<code>/market</code> buy · <code>/sell &lt;card id&gt;</code> · <code>/sellall</code> duplicates
<code>/auction</code> · <code>/bid</code> · <code>/mybids</code> · <code>/cancelauction</code>
<code>/gift</code> · <code>/pay</code> · <code>/trade</code> · <code>/redeem</code>
<code>/jackpot</code> — 1,000🪙 ticket, winner takes the pot
<code>/premium</code> — Silver/Gold/Diamond with Telegram Stars</blockquote>`,
  staff: `<blockquote><b>🛡️ Group staff</b></blockquote>
<blockquote expandable>Admins, sudo and the owner can:
<code>/addchar</code> (reply to a photo) · <code>/updatechar</code> · <code>/delchar</code>
<code>/spawn</code> · <code>/checkspawn</code> · <code>/chance</code> · <code>/setspawn</code>
<code>/ban</code> <code>/unban</code> <code>/warn</code> <code>/warns</code> <code>/kick</code> <code>/mute</code> <code>/pin</code> <code>/purge</code> <code>/lock</code>
<code>/setwelcome</code> · <code>/tagall</code> · <code>/ginfo</code>
Owner: <code>/owner</code> <code>/gencode</code> <code>/broadcast</code> <code>/export</code> <code>/addsudo</code> · <code>/setemoji</code></blockquote>`,
};

export function collectionKeyboard(page, pages, filter) {
  const row = [];
  if (page > 0) row.push(btn('⬅️ Prev', `coll:p:${page - 1}:${filter}`));
  row.push(btn(`📄 ${page + 1}/${Math.max(1, pages)}`, 'coll:noop'));
  if (page + 1 < pages) row.push(btn('Next ➡️', `coll:p:${page + 1}:${filter}`));
  return { inline_keyboard: [
    row,
    [btn('🎛️ Filter rarity', `coll:filter:${filter}`), btn('🏠 Home', 'nav:home')],
  ] };
}

export function rarityFilterKeyboard(current) {
  const rows = [];
  const all = [{ key: 'all', label: 'All rarities', emoji: '🌈' }, ...RARITIES];
  for (let i = 0; i < all.length; i += 2) {
    const pair = all.slice(i, i + 2).map((r) =>
      btn(`${current === r.key ? '✅ ' : ''}${r.emoji} ${r.label}`, `coll:hmode:${r.key}`));
    rows.push(pair);
  }
  rows.push([btn('🏠 Home', 'nav:home')]);
  return { inline_keyboard: rows };
}

export function shopKeyboard(premium) {
  const rows = SHOP_RARITIES.map((r) => {
    const price = shopPrice(r.key, premium);
    return [btn(`${r.emoji} ${r.label} · ${formatCoins(price)}🪙`, `shop:buy:${r.key}`, { style: 'primary' })];
  });
  rows.push([btn('🏠 Home', 'nav:home')]);
  return { inline_keyboard: rows };
}

export function spawnKeyboard(hintUsed) {
  const rows = [];
  if (!hintUsed) rows.push([btn('💡 Hint · 50🪙', 'spawn:hint', { style: 'primary' })]);
  rows.push([btn('🎴 Check spawn', 'spawn:check', { style: 'success' })]);
  return { inline_keyboard: rows };
}

export function questKeyboard(user, now) {
  void now;
  const state = (done, claimed) => (claimed ? '✅ Claimed' : done ? '🎁 Claim' : '▫️');
  return { inline_keyboard: [
    [btn(`${state(user.questCatch >= 1, user.questCatchClaimed)} Catch`, 'quest:catch'),
     btn(`${state(user.questMsgs >= QUESTS.msgs.goal, user.questMsgsClaimed)} Messages`, 'quest:msgs')],
    [btn('📅 Daily claim', 'nav:daily'), btn('🏠 Home', 'nav:home')],
  ] };
}

export function premiumKeyboard() {
  const rows = PREMIUM_TIERS.map((tier) => [
    btn(`${tier.emoji} ${tier.label} · ${tier.stars} ⭐`, `prem:buy:${tier.key}`, { style: 'success' }),
  ]);
  rows.push([btn('🏠 Home', 'nav:home')]);
  return { inline_keyboard: rows };
}

export function auctionKeyboard(auction) {
  const next = auction.currentBid > 0
    ? auction.currentBid + Math.max(100, Math.floor(auction.currentBid * 0.05))
    : auction.startPrice;
  return { inline_keyboard: [[
    btn(`🔨 Bid ${formatCoins(next)}`, `auc:bid:${auction.id}:${next}`, { style: 'success', icon: 'hammer' }),
    btn('✏️ Custom bid', `auc:custom:${auction.id}`),
  ]] };
}

export function listingKeyboard(listing) {
  return { inline_keyboard: [[btn(`🛒 Buy · ${formatCoins(listing.price)}🪙`, `mkt:buy:${listing.id}`, { style: 'success' })]] };
}

export function tradeKeyboard(tradeId) {
  return { inline_keyboard: [[
    btn('✅ Accept trade', `trade:accept:${tradeId}`, { style: 'success' }),
    btn('❌ Reject', `trade:reject:${tradeId}`, { style: 'danger' }),
  ]] };
}

export function cardKeyboard(cardId, isFav) {
  return { inline_keyboard: [
    [btn(isFav ? '💔 Unfavourite' : '❤️ Favourite', `card:fav:${cardId}`)],
    [btn('💸 Sell', `card:sell:${cardId}`), btn('🎁 Gift', `card:gift:${cardId}`)],
  ] };
}

export function ownerKeyboard() {
  return { inline_keyboard: [
    [btn('🔄 Refresh', 'own:refresh', { style: 'primary' }), btn('💾 Export data', 'own:export')],
    [btn('🏠 Home', 'nav:home')],
  ] };
}

export function backKeyboard(target = 'nav:home') {
  return { inline_keyboard: [[btn('⬅️ Back', target)]] };
}

export function premiumText() {
  const lines = PREMIUM_TIERS.map((tier) =>
    `${tier.emoji} <b>${tier.label}</b> — ${tier.stars} ⭐ / ${tier.days} days\n<i>${tier.perks}</i>`);
  return `<blockquote><b>${em('crown', '👑')} Summon Premium</b></blockquote>\n${lines.join('\n\n')}\n\nPay with Telegram Stars — activation is instant and stacks if you renew early.`;
}

export function spawnCaption(character, group, expiresIn) {
  void group;
  const rarity = RARITIES.find((r) => r.key === character.rarity);
  return `<blockquote><b>${rarity ? `${rarity.emoji} ${rarity.label}` : character.rarity}</b> has appeared!</blockquote>
A wild character is hiding in this chat. Type its <b>exact name</b> to claim it — first correct guess wins.
<blockquote expandable>⏳ It flees in ${formatDuration(expiresIn)}. Series hints cost 50🪙 with the button below.</blockquote>`;
}

export function characterLine(character) {
  const rarity = RARITIES.find((r) => r.key === character.rarity);
  return `${character.art} <b>${esc(character.name)}</b> · ${esc(character.series)} · ${rarity ? `${rarity.emoji} ${rarity.label}` : character.rarity}`;
}

export function profileText(user, cardCount, uniqueCount, now) {
  const premium = user.premiumUntil > now
    ? `${em('crown', '👑')} ${user.premiumTier || 'Premium'} · ${formatDuration(user.premiumUntil - now)} left`
    : '—';
  return `<blockquote><b>${esc(user.firstName || 'Collector')}</b> ${user.premiumUntil > now ? em('crown', '👑') : ''}</blockquote>
🎴 Cards: <b>${cardCount}</b> (${uniqueCount} unique)
💰 Coins: <b>${formatCoins(user.balance)}</b>
🎯 Total catches: <b>${user.claims}</b>
🔥 Streak: <b>${user.streak}</b> (best ${user.bestStreak})
👑 Premium: ${premium}`;
}

export function groupInfoText(group, members, alive, expiresIn) {
  return `<blockquote><b>Group overview</b></blockquote>
👥 Tracked members: <b>${members}</b>
💬 Messages to spawn: every <b>${group.spawnEvery}</b>
⏳ Spawn lifetime: <b>${group.spawnSeconds}s</b>
🔒 Locked: <b>${group.locked ? 'yes' : 'no'}</b>
🎴 Alive now: ${alive ? `<b>${esc(alive.name)}</b> (${formatDuration(Math.max(0, expiresIn))} left)` : 'none'}`;
}

export function walletText(user, now) {
  const premium = user.premiumUntil > now
    ? `${em('crown', '👑')} ${esc(user.premiumTier || 'Premium')} active`
    : 'No premium — <code>/premium</code>';
  return `<blockquote><b>💰 Wallet</b></blockquote>🪙 <b>${formatCoins(user.balance)}</b> coins\n${premium}\n🔥 Streak ${user.streak} · 🎴 Catches ${user.claims}`;
}

export function homeText(user, privateChat) {
  const name = esc(user.firstName || 'collector');
  if (privateChat) {
    return `<blockquote><b>✨🌸 Summon Bot</b> · <b>${name}</b></blockquote>
Your waifu collection lives here. Catch characters in groups, grow your album, trade with friends, and chase the rarest cards.
<blockquote expandable><b>How to play</b>
• Chat in a group — a character spawns every ~100 messages
• Type its exact name to claim it (first correct guess wins)
• /daily + /spin keep your purse full</blockquote>`;
  }
  return `<blockquote><b>✨ Summon Bot</b> · hi ${name}!</blockquote>
Chat here until a character spawns, then type its exact name to catch it. Use the buttons below or <code>/help</code>.`;
}
