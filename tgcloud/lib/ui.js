// Bot UI kit for Telegram Serverless: panel texts and inline keyboards as
// plain Bot API JSON (tgcloud's `api` proxy takes objects directly — no
// framework builder needed). Buttons use Bot API styles
// (primary/success/danger) and carry an `icon_custom_emoji_id` from Fiona's
// premium-emoji registry, so the keyboards look exactly like the reference
// bot's. Everything degrades to plain emoji text.
import {
  ACHIEVEMENTS, PREMIUM_TIERS, QUESTS, RARITIES, SHOP_RARITIES, TIER_PERKS, escapeHtml,
  formatCoins, formatDuration, shopPrice,
} from './game.js';
import { HINT_PRICE, EXCHANGE_RATE, EXCHANGE_MIN_STARS, BIO_BONUS_STARS, BIO_BONUS_COINS, collectorLevel, levelScore, levelThreshold } from './game.js';
import { bulletList, card, cardHeading, mdEscape, note, quote, section, sparkBar, statTable, table as richTable } from './rich.js';
import { t } from './i18n.js';
import { pe } from './emoji.js';
import { premiumFallback, premiumId } from './premiumEmoji.js';

export { escapeHtml };
export const esc = escapeHtml;

// Owner overrides only (`/setemoji`). The built-in Fiona registry fills the
// gaps, so a fresh install already shows the reference bot's icons.
let icons = {};
export function setIcons(map) { icons = map ?? {}; }

/** The custom emoji id for a semantic key: owner override, then registry. */
export function iconId(key) {
  if (!key) return '';
  const own = icons[key] ?? icons[String(key).toLowerCase()];
  if (own !== undefined) return own;
  return premiumId(key);
}

/** The standard-emoji glyph for a semantic key (Fiona's fallback). */
export function iconGlyph(key) {
  return premiumFallback(key);
}

/**
 * Premium-emoji-aware inline emoji for texts.
 * Button labels must NOT use this — Telegram renders button text literally,
 * so a raw <tg-emoji> tag would show up as text.
 */
export function em(key, fallback) { return pe(iconId(key), fallback); }

export function mention(user) {
  return `<a href="tg://user?id=${user.id}">${esc(user.firstName || 'collector')}</a>`;
}

export function rarityLabel(key) {
  const rarity = RARITIES.find((r) => r.key === key);
  return rarity ? `${rarity.emoji} ${rarity.label}` : key;
}

export function btn(text, data, opts = {}) {
  const b = { text, callback_data: data };
  if (opts.style) b.style = opts.style;
  if (opts.icon) {
    const id = iconId(opts.icon);
    if (id) b.icon_custom_emoji_id = id;
  }
  return b;
}
function urlBtn(text, url, opts = {}) {
  const b = { text, url };
  if (opts.style) b.style = opts.style;
  if (opts.icon) {
    const id = iconId(opts.icon);
    if (id) b.icon_custom_emoji_id = id;
  }
  return b;
}
function webAppBtn(text, url) { return { text, web_app: { url } }; }

export function homeKeyboard({ lang, botUsername, privateChat, supportUrl, webappUrl }) {
  const rows = [
    [btn(`🎴 ${t(lang, 'collection')}`, 'nav:collection', { style: 'primary', icon: 'GLOBE_LANG' }),
     btn(`💰 ${t(lang, 'wallet')}`, 'nav:wallet', { icon: 'WALLET' })],
    [btn(`🛍️ ${t(lang, 'shop')}`, 'nav:shop', { icon: 'CART' }),
     btn(`🏷️ ${t(lang, 'market')}`, 'nav:market', { icon: 'SHOP_BAG' })],
    [btn(`🔨 ${t(lang, 'auctions')}`, 'nav:auctions', { icon: 'GIFT' }),
     btn(`🏆 ${t(lang, 'top')}`, 'nav:top', { icon: 'TOP_PODIUM' })],
    [btn('🎮 Games & rewards', 'nav:games', { style: 'primary', icon: 'GAMEPAD' })],
  ];
  if (webappUrl) rows.push([webAppBtn('✨ Open Mini App', webappUrl)]);
  rows.push([
    btn(`👑 ${t(lang, 'premium')}`, 'nav:premium', { style: 'success', icon: 'STAR' }),
    btn(`❓ ${t(lang, 'help')}`, 'nav:help', { style: 'success', icon: 'HELP_SUPPORT' }),
  ]);
  rows.push([btn('🎓 Take the tour', 'tour:step:0')]);
  const tail = [];
  if (botUsername) tail.push(urlBtn('➕ Add me to a group', `https://t.me/${botUsername}?startgroup=true`));
  if (supportUrl) tail.push(urlBtn('💬 Support', supportUrl));
  if (tail.length) rows.push(tail);
  void privateChat;
  return { inline_keyboard: rows };
}

export function walletKeyboard() {
  return { inline_keyboard: [
    [btn('📅 Daily', 'nav:daily', { style: 'primary', icon: 'CALENDAR_DAILY' }),
     btn('🎲 Spin', 'nav:spin', { icon: 'DICE_LUCK' })],
    [btn('🎯 Quests', 'nav:quests', { icon: 'TARGET' }), btn('🏅 Badges', 'nav:badges', { icon: 'MEDAL' })],
    [btn('🎮 Games', 'nav:games', { icon: 'GAMEPAD' }), btn('💱 Exchange stars', 'wallet:exchange', { style: 'success', icon: 'COIN' })],
    [btn('💫 Bio bonus', 'wallet:bio', { style: 'success', icon: 'STAR' }), btn('🏠 Home', 'nav:home', { icon: 'HOME' })],
  ] };
}

export function helpKeyboard(topic = 'home', _lang) {
  const mark = (k) => (topic === k ? '• ' : '');
  return { inline_keyboard: [
    [btn(`${mark('play')}🎴 Play`, 'help:play', { icon: 'GAMEPAD' }), btn(`${mark('trade')}💰 Economy`, 'help:trade', { icon: 'COIN' })],
    [btn(`${mark('waifu')}🎉 Waifu`, 'help:waifu', { icon: 'SPARKLES' }), btn(`${mark('staff')}🛡️ Staff`, 'help:staff', { icon: 'SHIELD_ADMIN' })],
    [btn('🏠 Home', 'nav:home', { icon: 'HOME' })],
  ] };
}

import { HELP_MODULES } from './helpData.js';

function helpBodyHtml(text) {
  return htmlEsc(text).replace(/`([^`\n]+)`/g, '<code>$1</code>');
}

/** Fiona's help module page: "<emoji> <Module>" then the module's help text. */
export function helpModuleCaption(key) {
  const m = HELP_MODULES.find((x) => x.key === key);
  if (!m) return null;
  return `<b>${m.glyph} ${htmlEsc(m.label)}</b>\n${helpBodyHtml(m.text)}`;
}

/** Fiona's help menu: one button per module, three per row, then Back. */
export function helpMenuKeyboard() {
  // Fiona's help buttons are all PRIMARY, three per row, then Back.
  // Fiona's ten help modules, in her order. Our extra modules keep their pages but are not on the menu.
  const FIONA_HELP_KEYS = ['guess', 'harem', 'profile', 'balance', 'store', 'trade', 'auction', 'search', 'lang', 'admin'];
  const mods = FIONA_HELP_KEYS
    .map((key) => HELP_MODULES.find((m) => m.key === key))
    .filter(Boolean)
    .map((m) => btn(m.label, `waifuhelp:${m.key}`, { style: 'primary', icon: m.icon }));
  const rows = [];
  for (let i = 0; i < mods.length; i += 3) rows.push(mods.slice(i, i + 3));
  rows.push([btn('Back', 'nav:home', { style: 'primary', icon: 'BACK_ARROW' })]);
  return { inline_keyboard: rows };
}

/** Back button under a module page: returns to the help menu. */
export function helpModuleKeyboard() {
  return { inline_keyboard: [[btn('Back', 'help:home', { style: 'primary', icon: 'BACK_ARROW' })]] };
}

/** Fiona's help home (Command Sanctuary). Prefix line lists only the prefix this bot uses. */
export function helpCaption(botName = 'Summon Bot') {
  return [
    `<b>🌸 ${htmlEsc(botName)}</b> ✦ <i>Command Sanctuary</i>`,
    '',
    '✨ <b>Welcome to the Command Sanctuary!</b>',
    '',
    'Choose any category below to view detailed command usage.',
    'All commands can be used with prefix: <code>/</code>',
  ].join('\n');
}

/** Fiona's wallet card. Energy and reset lines are left out: this bot has no energy system. */

/** Fiona's daily gift message. */
export function dailyGiftCaption({ name, amount, total }) {
  return [
    `🎁 ${htmlEsc(name)}, you received your daily gift!`,
    `💰 +${Number(amount).toLocaleString('en-US')} coins (Total: ${Number(total).toLocaleString('en-US')} coins)`,
  ].join('\n');
}

/** Fiona's weekly gift message. */
export function weeklyGiftCaption({ name, amount, total }) {
  return [
    `🎉 ${htmlEsc(name)}, you received your weekly gift!`,
    `💰 +${Number(amount).toLocaleString('en-US')} coins (Total: ${Number(total).toLocaleString('en-US')} coins)`,
  ].join('\n');
}

export const HELP_HOME = `<blockquote><b>✨ Summon Bot — Waifu Collector</b></blockquote>
Chat in a group until a character spawns, then type its exact name to catch it. First correct guess wins the card.

<blockquote expandable><b>Quick start</b>
• Send <code>100</code> group messages → a spawn appears
• Type the character's name to claim it
• <code>/daily</code> every day for streaks, <code>/spin</code> for bonus coins
• 🎮 Mini App <b>Games</b>: Quiz Rush, Memory Match, Lucky Reel, daily calendar &amp; level milestones
• Spend coins in the <code>/shop</code>, flip cards on the <code>/market</code>, or bid in <code>/auction</code></blockquote>`;

export const HELP_TOPICS = {
  play: `<blockquote><b>🎴 Playing</b></blockquote>
<blockquote expandable><code>/collection</code> <code>/harem</code> — your album (grouped by series)
<code>/fav</code> — favourite a card · <code>/pincharacter</code> <code>/pinlist</code> — showcase pins (max 10)
<code>/hmode</code> — rarity filter · <code>/tour</code> — guided tour
<code>/profile</code> — your card · <code>/check</code> — look up a character · <code>/sips</code> — paginated search
<code>/rank</code> — your leaderboard positions · <code>/ctop</code> — this group's top catchers · <code>/topgroups</code> — busiest groups
<code>/summon</code> <code>/guess</code> — catch by name without chatting
<code>/checkspawn</code> — what's alive right now
<code>/hclaim</code> — free claim (daily quota; 👑 premium draws high rarities)
<code>/nguess</code> — picture-name quiz for coins
🎮 Mini App <b>Games</b>: Quiz Rush streaks · Memory Match · Lucky Reel · 7-day calendar · collector levels
<code>/sets</code> — series progress + set bonuses · <code>/value</code> — album value</blockquote>`,
  trade: `<blockquote><b>💰 Economy &amp; trading</b></blockquote>
<blockquote expandable><code>/balance</code> · <code>/daily</code> · <code>/spin</code> · <code>/streak</code>
<code>/quests</code> · <code>/achievements</code> · <code>/top</code> · <code>/weekly</code> — weekly payout
<code>/shop</code> — buy by rarity (Premium −10%)
<code>/market</code> — gear shop (bombs, shields, tickets) · <code>/inv</code> — your gear
<code>/marketlist</code> — player listings · <code>/sell &lt;name|id&gt;</code> — spare copy at 10% · <code>/sellall</code> — all duplicates
<code>/bomb</code> <code>/steal</code> <code>/skipticket</code> — gear warfare (reply to a user)
<code>/auction</code> · <code>/bid</code> · <code>/mybids</code> · <code>/cancelauction</code> · <code>/auctionstats</code> · <code>/auctionhistory</code>
<code>/gift</code> · <code>/pay</code> · <code>/trade</code> · <code>/redeem</code>
<code>/jackpot</code> — dice game: 16+ wins 2,000🪙 (2 plays/day)
<code>/exchange</code> — Stars → coins · <code>/bio</code> — bio bonus · <code>/referrals</code> — +25⭐ &amp; 1,000🪙
<code>/premium</code> — Silver/Gold/Diamond with Telegram Stars</blockquote>`,
  staff: `<blockquote><b>🛡️ Group staff</b></blockquote>
<blockquote expandable>Admins, sudo and the owner can:
<code>/addchar</code> (reply to a photo) · <code>/updatechar</code> · <code>/delchar</code>
<code>/spawn</code> · <code>/checkspawn</code> · <code>/chance</code> · <code>/setspawn</code>
<code>/ban</code> <code>/unban</code> <code>/warn</code> <code>/warns</code> <code>/kick</code> <code>/mute</code> <code>/pin</code> <code>/purge</code> <code>/lock</code>
<code>/setwelcome</code> · <code>/tagall</code> · <code>/ginfo</code>
<code>/kill c|b|f</code> (reply) · <code>/ctime</code> · <code>/chance</code> · <code>/add c|b</code> · <code>/findani</code> · <code>/maxupdate</code> · <code>/rdelete</code> · <code>/transferall</code> · <code>/backtransfer</code> · <code>/event</code>
Owner: <code>/owner</code> <code>/settings</code> <code>/gencode</code> <code>/broadcast</code> <code>/export</code> <code>/addsudo</code> <code>/sudopowers</code> · <code>/setemoji</code>
<code>/premium</code> <code>/grantpremium</code> <code>/revokepremium</code> <code>/premiumstatus</code> <code>/premiumstats</code> · <code>/inspect</code> <code>/adjust</code> <code>/health</code>
<code>/setclaim</code> <code>/claimweights</code> <code>/allowclaim</code> · <code>/blocklist</code> <code>/addblocklistgc</code>
<code>/backup</code> <code>/backupstatus</code> <code>/listbackups</code> <code>/startbackup</code> <code>/stopbackup</code> · <code>/list</code> <code>/groups</code> · <code>/removeall</code></blockquote>`,
  waifu: `<blockquote><b>🤖 Assistant &amp; owner tools</b></blockquote>
<blockquote expandable><b>🤖 Assistant</b>
<code>/ask</code> <code>/chat</code> <code>/agent</code> · <code>/tginfo</code> · <code>/aimemory on|off|clear</code> · <code>/secretary</code>
<code>/chatbot on|off</code> — group toggle · <code>/automation on|off</code> — group edits by request
<code>/secretary</code> — private panel: DMs, memory, tone, language, quick replies
Owner: <code>/aiapi</code> <code>/post</code> <code>/prefixcontrol</code> <code>/doctor</code></blockquote>`,
};

/** Fiona's Harem buttons: previous / page / next (🚫 at the ends), then Remove filter when filtered. */
/** Fiona's harem keyboard: Collection and AMV open the owner's inline collection. */
export function collectionKeyboard(page, pages, filter, userId) {
  const last = Math.max(1, pages);
  const rows = [];
  if (userId) {
    rows.push([
      { text: 'Collection', switch_inline_query_current_chat: `collection.${userId}`, style: 'primary', icon_custom_emoji_id: iconId('GLOBE_LANG') || undefined },
      { text: 'AMV', switch_inline_query_current_chat: `collection.${userId}.AMV`, style: 'success', icon_custom_emoji_id: iconId('VIDEO_ON') || undefined },
    ]);
  }
  const nav = [
    page > 0
      ? btn('⬅️', `coll:p:${page - 1}:${filter}`, { style: 'primary', icon: 'BACK_ARROW' })
      : btn('🚫', 'coll:noop', { style: 'danger', icon: 'BAN_BLOCK' }),
    btn(`${page + 1} / ${last}`, 'coll:noop', { style: 'success', icon: 'GRID' }),
    page + 1 < last
      ? btn('➡️', `coll:p:${page + 1}:${filter}`, { style: 'primary', icon: 'FORWARD_ARROW' })
      : btn('🚫', 'coll:noop', { style: 'danger', icon: 'BAN_BLOCK' }),
  ];
  rows.push(nav);
  if (filter && filter !== 'all') rows.push([btn('Remove filter', 'coll:p:0:all', { style: 'danger', icon: 'CLOSE' })]);
  return { inline_keyboard: rows };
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

export function shopKeyboard(premium, availableKeys) {
  const visible = availableKeys ? SHOP_RARITIES.filter((r) => availableKeys.has(r.key)) : SHOP_RARITIES;
  const rows = visible.map((r) => {
    const price = shopPrice(r.key, premium);
    return [btn(`${r.emoji} ${r.label} · ${formatCoins(price)}🪙`, `shop:buy:${r.key}`, { style: 'primary', icon: 'CART' })];
  });
  rows.push([btn('🏠 Home', 'nav:home', { icon: 'HOME' })]);
  return { inline_keyboard: rows };
}

export function spawnKeyboard(hintUsed) {
  const rows = [];
  if (!hintUsed) rows.push([btn('💡 Hint · 50🪙', 'spawn:hint', { style: 'primary', icon: 'SEARCH_ALT' })]);
  rows.push([btn('🎴 Check spawn', 'spawn:check', { style: 'primary', icon: 'REFRESH' })]);
  return { inline_keyboard: rows };
}

export function questKeyboard(user, now) {
  void now;
  const state = (done, claimed) => (claimed ? '✅ Claimed' : done ? '🎁 Claim' : '▫️');
  return { inline_keyboard: [
    [btn(`${state(user.questCatch >= 1, user.questCatchClaimed)} Catch`, 'quest:catch', { icon: 'TARGET' }),
     btn(`${state(user.questMsgs >= QUESTS.msgs.goal, user.questMsgsClaimed)} Messages`, 'quest:msgs', { icon: 'CHAT_BUBBLE' })],
    [btn('📅 Daily claim', 'nav:daily', { icon: 'CALENDAR_DAILY' }), btn('🏠 Home', 'nav:home', { icon: 'HOME' })],
  ] };
}

export function premiumKeyboard() {
  const rows = PREMIUM_TIERS.map((tier) => [
    btn(`${tier.emoji} ${tier.label} · ${tier.stars} ⭐`, `prem:buy:${tier.key}`, { style: 'primary', icon: 'STAR' }),
  ]);
  rows.push([btn('🏠 Home', 'nav:home', { icon: 'HOME' })]);
  return { inline_keyboard: rows };
}

export function auctionKeyboard(auction) {
  const next = auction.currentBid > 0
    ? auction.currentBid + Math.max(100, Math.floor(auction.currentBid * 0.05))
    : auction.startPrice;
  return { inline_keyboard: [[
    btn(`🔨 Bid ${formatCoins(next)}`, `auc:bid:${auction.id}:${next}`, { style: 'primary', icon: 'COIN' }),
    btn('✏️ Custom bid', `auc:custom:${auction.id}`, { style: 'primary', icon: 'EDIT_PENCIL' }),
  ]] };
}

export function listingKeyboard(listing) {
  return { inline_keyboard: [[btn(`🛒 Buy · ${formatCoins(listing.price)}🪙`, `mkt:buy:${listing.id}`, { style: 'success', icon: 'CART' })]] };
}

export function tradeKeyboard(tradeId) {
  return { inline_keyboard: [[
    btn('Accept trade', `trade:accept:${tradeId}`, { style: 'success', icon: 'CHECK_CIRCLE' }),
    btn('Decline', `trade:reject:${tradeId}`, { style: 'danger', icon: 'CLOSE' }),
  ]] };
}

export function cardKeyboard(cardId, isFav) {
  return { inline_keyboard: [
    [btn(isFav ? '💔 Unfavourite' : '❤️ Favourite', `card:fav:${cardId}`, { style: 'success', icon: 'HEART' })],
    [btn('💸 Sell spare', `card:sell:${cardId}`, { icon: 'COIN' }), btn('🎁 Gift', `card:gift:${cardId}`, { style: 'success', icon: 'GIFT' })],
  ] };
}

export function ownerKeyboard() {
  return { inline_keyboard: [
    [btn('Refresh', 'own:refresh', { style: 'primary', icon: 'REFRESH' }), btn('Settings', 'own:settings', { style: 'primary', icon: 'SETTINGS' })],
    [btn('💾 Export data', 'own:export', { icon: 'DATABASE' })],
    [btn('🏠 Home', 'nav:home', { icon: 'HOME' })],
  ] };
}

export function backKeyboard(target = 'nav:home') {
  return { inline_keyboard: [[btn('⬅️ Back', target, { style: 'primary', icon: 'BACK_ARROW' })]] };
}

export function premiumText() {
  const lines = PREMIUM_TIERS.map((tier) =>
    `${tier.emoji} <b>${tier.label}</b> — ${tier.stars} ⭐ / ${tier.days} days\n<i>${tier.perks}</i>`);
  return `<blockquote><b>${em('crown', '👑')} Summon Bot Premium</b></blockquote>\n${lines.join('\n\n')}\n\nPay with Telegram Stars — activation is instant and stacks if you renew early.`;
}

/** Fiona's spawn caption (spawn_caption), with the bot name set to Summon Bot. */
export function spawnCaption(character, group, expiresIn) {
  void group; void expiresIn;
  const rarity = RARITIES.find((r) => r.key === character.rarity);
  const label = rarity ? rarity.label : character.rarity;
  return [
    '<b>🌸 Summon Bot</b> ✦ <i>Rare Appearance</i>',
    '',
    `✨ A Wild <b>${esc(label)}</b> Character Has Appeared!`,
    '',
    '🎯 <b>Grab them first:</b>',
    '💬 Use <b>/grab character name</b> to capture this character!',
    '⏱️ <i>Hurry before someone else snatches their heart!</i>',
  ].join('\n');
}

/**
 * Fiona's captured card (guess_captured_caption). Energy is left out because
 * this bot has no energy system. The bounty line includes all bonuses paid.
 */
export function captureCaption({ catcherId, catcherName, name, anime, rarity, reactionText, bounty, balance }) {
  return [
    '<b>🌸 Summon Bot</b> ✦ <i>Captured</i>',
    `🎉 <b><a href="tg://user?id=${Number(catcherId)}">${esc(catcherName)}</a></b> caught a new character! 🎊`,
    '',
    `💮 <b>Name:</b> <b>${esc(name)}</b>`,
    `🌸 <b>Anime:</b> <b>${esc(anime)}</b>`,
    `💎 <b>Rarity:</b> <b>${esc(rarity)}</b>`,
    '',
    `⏱️ <b>Reaction Time:</b> <code>${esc(reactionText)}</code>`,
    `💰 <b>Bounty Won:</b> <code>+${Number(bounty).toLocaleString('en-US')} coins</code>`,
    `💳 <b>Vault Balance:</b> <code>${Number(balance).toLocaleString('en-US')} coins</code>`,
    '',
    '✨ <i>Added to your private harem gallery! Use /harem to admire.</i>',
  ].join('\n');
}

/**
 * Fiona's character card.
 *
 * A short bold heading over a blockquote of single-emoji label lines — the
 * Summon-style card: bold name and rarity, a monospace ID chip and, when a
 * collector is known, the owning-collector line. The footer sits under the
 * quote, never inside it.
 *
 * The card is classic HTML so a photo caption can carry it unchanged; the
 * rich lane rewrites it into the markdown card dialect.
 */
export function characterInfoRich({
  name, anime, rarity, id, heading, icon = '🔍', collector = null, extra = [], footer = '',
}) {
  const lines = [];
  if (collector) {
    lines.push(
      `${em('CROWN_OWNER', '👑')} <b>Collector</b> · <a href="tg://user?id=${Number(collector.id)}">${esc(collector.name || 'Collector')}</a> · <code>×${Number(collector.count) || 0}</code>`,
    );
  }
  lines.push(`${em('USER', '👤')} <b>Name</b> · <b>${esc(name)}</b>`);
  lines.push(`${em('ANIME', '🎌')} <b>Anime</b> · ${esc(anime)}`);
  lines.push(`${em('SPARKLES_AI', '✨')} <b>Rarity</b> · <b>${esc(rarity)}</b>`);
  lines.push(`${em('GRID', '🔢')} <b>ID</b> · <code>#${esc(id)}</code>`);
  for (const line of extra) if (line) lines.push(line);
  const body = `<blockquote>${lines.join('\n')}</blockquote>`;
  const out = [`<h4>${icon ? `${icon} ` : ''}${esc(heading)}</h4>`, body];
  if (footer) out.push(footer);
  return out.join('\n');
}

export function characterLine(character) {
  const rarity = RARITIES.find((r) => r.key === character.rarity);
  return `${character.art} <b>${esc(character.name)}</b> · ${esc(character.series)} · ${rarity ? `${rarity.emoji} ${rarity.label}` : character.rarity}`;
}

export function profileText(user, cardCount, uniqueCount, now) {
  const premium = user.premiumUntil > now
    ? `${em('crown', '👑')} ${user.premiumTier || 'Premium'} · ${formatDuration(user.premiumUntil - now)} left`
    : '—';
  const level = collectorLevel({ claims: user.claims, unique: uniqueCount, cards: cardCount });
  const spares = Math.max(0, cardCount - uniqueCount);
  return `<blockquote><b>${esc(user.firstName || 'Collector')}</b> ${user.premiumUntil > now ? em('crown', '👑') : ''}</blockquote>
🎴 Cards: <b>${cardCount}</b> (${uniqueCount} unique${spares ? ` · 💸 ${spares} spare${spares === 1 ? '' : 's'}` : ''})
💰 Coins: <b>${formatCoins(user.balance)}</b>
🎯 Total catches: <b>${user.claims}</b>
⭐ Collector level: <b>${level}</b> — milestones pay coins + Stars in the Mini App 🎮
🔥 Streak: <b>${user.streak}</b> (best ${user.bestStreak})
👑 Premium: ${premium}`;
}

export function groupInfoText(group, members, alive, expiresIn) {
  const progress = Math.min(100, Math.round(((group.msgCount ?? 0) / Math.max(1, group.spawnEvery)) * 100));
  const filled = Math.round(progress / 10);
  const bar = '█'.repeat(filled) + '░'.repeat(10 - filled);
  return `<blockquote><b>Group overview</b></blockquote>
👥 Tracked members: <b>${members}</b>
💬 Messages to spawn: every <b>${group.spawnEvery}</b> · <code>${bar}</code> ${group.msgCount ?? 0}/${group.spawnEvery}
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

export const TOUR_STEPS = [
  {
    title: '👋 Welcome to Summon Bot!',
    body: 'Chat in any group where I live. Every ~100 messages a character spawns — type its exact name in chat to catch it. First correct guess wins the card (and a 40-coin reward).',
  },
  {
    title: '🎒 Build your album',
    body: 'Use /collection (or /harem) to view your cards grouped by series. /fav pins a favourite, /pincharacter pins up to 10 showcase characters, /sets tracks series completion bonuses, and /value shows what your album is worth.',
  },
  {
    title: '💰 Earn & spend',
    body: '/daily + /spin keep your purse full, /weekly pays every week. Spend in /shop, flip cards on the player listings (/marketlist), auction them (/auction), or gear up in /market with bombs, shields and tickets. Premium members shop free and claim up to 4× a day.',
  },
  {
    title: '🎁 Free stuff',
    body: '/hclaim gives free characters every day (premium draws high rarities only). /quests, /achievements and /jackpot dice pay extra. Invite friends with /referrals (+25⭐ and 1,000 coins each) and put me in your bio for /bio rewards.',
  },
];

export function tourKeyboard(index) {
  const rows = [];
  const nav = [];
  if (index > 0) nav.push(btn('⬅️ Back', `tour:step:${index - 1}`, { style: 'primary', icon: 'BACK_ARROW' }));
  if (index < TOUR_STEPS.length - 1) nav.push(btn('Next ➡️', `tour:step:${index + 1}`, { style: 'primary', icon: 'FORWARD_ARROW' }));
  if (index === TOUR_STEPS.length - 1) nav.push(btn('🎴 Start collecting', 'tour:close', { style: 'success', icon: 'CHECK_CIRCLE' }));
  if (nav.length) rows.push(nav);
  rows.push([btn('Close tour', 'tour:close')]);
  return { inline_keyboard: rows };
}

export function tourText(index) {
  const step = TOUR_STEPS[Math.min(Math.max(0, index), TOUR_STEPS.length - 1)];
  return `<blockquote><b>${step.title}</b></blockquote>\n${step.body}\n\n<i>Step ${index + 1}/${TOUR_STEPS.length}</i>`;
}

// ------------------------------------------------------------ Rich panels (Bot API 10.x markdown)
// Command-initiated surfaces send these via sendRich (core.js falls back to
// the classic HTML texts above when a client/runtime rejects rich). Callback
// panels keep editing HTML in place — rich messages are send-once surfaces.

const mde = mdEscape;
const medal = (i) => (i === 0 ? '🥇' : i === 1 ? '🥈' : i === 2 ? '🥉' : `${i + 1}.`);

/** Fiona's /ping health card as HTML (the ping command edits its own message). */
export function pingHealthHtml({ responseMs, uptime, rssMb, cpuPct }) {
  const row = (label, value) => `${label}: <code>${value}</code>`;
  return [
    '📶 <b>Summon Bot service health</b>',
    '<blockquote>',
    row('Telegram response', `${responseMs.toFixed(2)} ms`),
    row('Process uptime', uptime),
    row('Memory (RSS)', `${rssMb.toFixed(1)} MB`),
    row('CPU (process)', `${cpuPct.toFixed(1)}%`),
    '<b>Bot status</b>: <b>Online</b>',
    '</blockquote>',
  ].join('\n');
}

/** HTML escape for captions (Fiona sends /start as HTML). */
function htmlEsc(text) {
  return String(text).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

/** Fiona's /start caption for private chats, same wording and layout as start_private_caption. */
export function startPrivateCaption({ botName, botUsername, pingMs, uptime }) {
  const name = htmlEsc(botName);
  return [
    `<b>🌸 ${name}</b> ✦ <i>Your Ultimate Waifu Catcher</i>`,
    '',
    `🌸 <b>Konnichiwa!</b> I am <b>${name}</b> ✦`,
    'I wander through your chats dropping rare waifus &amp; husbandos for collectors to claim!',
    '',
    ' ✦ <b>How To Play</b> ✦',
    '• 💠 <b>Spawn:</b> Waifus appear as members chat in groups',
    '• 🎯 <b>Catch:</b> Be first to use <b>/grab character name</b>',
    '• 🎴 <b>Harem:</b> View your collection via /harem',
    '• 👤 <b>Profile:</b> Check your dossier via /profile',
    `• 🎮 <b>Games:</b> Play mini-games via <code>@${htmlEsc(botUsername || name)} games</code>`,
    '• 🎁 <b>Refer:</b> Earn 25 ⭐ Stars + 1k coins per invite via /refer',
    '',
    `⚡ <b>Latency:</b> <code>${pingMs} ms</code>    ⏳ <b>Uptime:</b> <code>${uptime}</code>`,
  ].join('\n');
}

/** Fiona's /start caption for groups, same wording as start_group_caption. */
export function startGroupCaption({ botName, groupTitle }) {
  return [
    `<b>🌸 ${htmlEsc(botName)}</b> ✦ <i>Blooming in ${htmlEsc(groupTitle)}</i>`,
    '',
    '<blockquote>✨ Keep the conversation flowing — rare anime characters spawn as you chat.\nWhen a waifu appears, use <b>/grab character name</b> to capture them!</blockquote>',
    '',
    '<blockquote>🎴 Use /harem to see your collection, or /help for all commands.</blockquote>',
  ].join('\n');
}

/**
 * Buttons under /start, in Fiona's order: Add to Group; Support and Updates
 * (when a link is configured); Help; Owner. Language is left out until the
 * bot has a /lang command.
 */
export function startKeyboard({ botUsername, supportUrl, updatesUrl, ownerId, languageLabel = 'English' }) {
  const rows = [];
  if (botUsername) rows.push([urlBtn('Add to Group', `https://t.me/${botUsername}?startgroup=true`, { style: 'primary', icon: 'BOT' })]);
  const links = [];
  if (supportUrl) links.push(urlBtn('Support', supportUrl, { style: 'success', icon: 'CHAT_BUBBLE' }));
  if (updatesUrl) links.push(urlBtn('Updates', updatesUrl, { style: 'success', icon: 'MEGAPHONE' }));
  if (links.length) rows.push(links);
  // Fiona: Help and Language share a row.
  rows.push([
    btn('Help', 'nav:help', { style: 'success', icon: 'HELP_SUPPORT' }),
    btn(`Language (${languageLabel})`, 'lang:open', { style: 'primary', icon: 'GLOBE_LANG' }),
  ]);
  if (ownerId) rows.push([urlBtn('Owner', `tg://user?id=${ownerId}`, { style: 'primary', icon: 'CROWN_OWNER' })]);
  return { inline_keyboard: rows };
}

/** Language picker card, with the current language marked. */
export function languagePickerRich(currentCode, languages) {
  const current = languages.find((l) => l.code === currentCode) ?? languages[0];
  return [
    cardHeading('Language', '🌐'),
    quote(`Current language: **${current.name}**\nChoose the language for panels and replies where translations exist.`),
  ].join('\n');
}

export function languagePickerKeyboard(currentCode, languages) {
  const rows = languages.map((l) => [btn(`${l.code === currentCode ? '✅ ' : ''}${l.name}`, `lang:set:${l.code}`, { style: 'primary' })]);
  return { inline_keyboard: rows };
}

export function languageSetRich(name) {
  return [cardHeading('Language set', '🌐'), quote(`Panels and replies now use **${name}** where translations exist.`)].join('\n');
}

export function homeRich(user, privateChat) {
  const premium = user.premiumUntil > Date.now() / 1000
    ? '👑 active'
    : '— (see /premium)';
  const lines = [
    cardHeading('Summon Bot', '✨🌸'),
    quote(`Welcome, **${mde(user.firstName || 'collector')}**! Your waifu collection lives here — catch characters in groups, grow your album, trade with friends, and chase the rarest cards.`),
    '',
    statTable([
      ['🪙 Coins', formatCoins(user.balance)],
      ['🎯 Catches', user.claims],
      [`🔥 Streak`, `${user.streak} days (best ${user.bestStreak})`],
      ['👑 Premium', premium],
    ]),
    '',
    section('How to play', '🎴'),
    bulletList([
      'Chat in a group — a character spawns every ~100 messages',
      'Type its **exact name** in chat to claim it (first correct guess wins)',
      '`/daily` + `/spin` keep your purse full; spend in `/shop`',
      '🎮 Mini App **Games**: Quiz Rush, Memory Match, Lucky Reel, daily calendar, collector levels',
    ]),
  ];
  void privateChat;
  return lines.join('\n');
}

export function helpRich(topic = 'home') {
  if (topic === 'play') {
    return [
      cardHeading('Playing', '🎴'),
      section('Your album', '🎒'),
      bulletList([
        '`/collection` `/harem` — album grouped by series (spares marked 💸)',
        '`/fav` favourite card · `/pincharacter` `/pinlist` showcase pins (max 10)',
        '`/hmode` rarity filter · `/profile` collector card · `/pinfo` premium card',
        '`/check` look up a character · `/sips` paginated catalogue search',
        '`/rank` your leaderboard positions · `/ctop` group catchers · `/topgroups` busiest groups',
      ]),
      section('Catching', '🎯'),
      bulletList([
        'Just **type the exact name** in chat — or `/summon <name>`',
        '`/checkspawn` — live spawn dashboard · `/hclaim` free daily claims',
        '`/nguess` picture quiz · `/sets` series progress · `/value` spare-copy value',
        '🎮 Mini App **Games**: Quiz Rush streaks · Memory Match · Lucky Reel · 7-day calendar',
      ]),
    ].join('\n');
  }
  if (topic === 'trade') {
    return [
      cardHeading('Economy & trading', '💰'),
      section('Earning', '🪙'),
      bulletList([
        '`/balance` · `/daily` · `/spin` · `/streak` · `/quests` · `/achievements`',
        '`/weekly` Monday payout · `/jackpot` dice: 16+ wins 2,000🪙 (2/day)',
        '`/exchange` Stars → coins · `/bio` bio bonus · `/referrals` +25⭐ & 1,000🪙',
      ]),
      section('Spending & trading', '🏷️'),
      bulletList([
        '`/shop` buy by rarity (Premium −10%) · `/market` gear shop · `/inv` your gear',
        '`/sell <name|id>` one spare at 10% · `/sellall` every duplicate (last copies protected)',
        '`/marketlist` player listings · `/auction` `/bid` `/mybids` `/cancelauction`',
        '`/gift` `/pay` `/trade` `/redeem` · `/bomb` `/steal` `/skipticket` gear warfare',
        '`/premium` — Silver/Gold/Diamond with Telegram Stars',
      ]),
    ].join('\n');
  }
  if (topic === 'waifu') {
    return [
      cardHeading('Assistant & owner tools', '🤖'),
      section('Assistant', '🤖'),
      bulletList([
        '`/ask` `/chat` one-shot answers · `/agent` read-only research mode',
        '`/tginfo` Telegram identity card · `/aimemory on|off|clear` private memory',
        '`/secretary` private panel — DMs, memory, tone, language, quick replies',
        '`/chatbot on|off` group toggle · `/automation on|off` group edits by request',
        'Owner: `/aiapi` provider setup · `/post` post wizard',
        'Owner: `/prefixcontrol` prefix-free commands · `/doctor` runtime diagnostics',
      ]),
    ].join('\n');
  }
  if (topic === 'staff') {
    return [
      cardHeading('Group staff', '🛡️'),
      quote('Admins, sudo and the owner can:'),
      bulletList([
        '`/addchar` reply to a photo · `/updatechar` · `/delchar` · `/spawn` · `/chance` · `/setspawn` · `/ctime`',
        '`/ban` `/unban` `/warn` `/warns` `/kick` `/mute` `/unmute` `/pin` `/purge` `/lock` `/unlock`',
        '`/setwelcome` · `/tagall` · `/ginfo` · `/kill c|b|f` (reply)',
        '`/add c|b` · `/findani` · `/maxupdate` · `/rdelete` · `/transferall` · `/backtransfer` · `/event`',
        'Owner: `/owner` `/settings` `/gencode` `/broadcast` `/export` `/addsudo` `/sudopowers` · `/setemoji`',
        'Premium: `/grantpremium` `/revokepremium` `/premiumstatus` `/premiumstats` · Users: `/inspect` `/adjust` · `/health`',
        '`/setclaim` `/claimweights` `/allowclaim` · `/blocklist` `/addblocklistgc`',
        '`/backup` `/backupstatus` `/listbackups` `/startbackup` `/stopbackup` · `/list` `/groups` · `/removeall`',
      ]),
    ].join('\n');
  }
  return [
    cardHeading('Summon Bot — Waifu Collector', '✨'),
    quote('Chat in a group until a character spawns, then type its exact name to catch it. First correct guess wins the card.'),
    section('Quick start', '🚀'),
    bulletList([
      'Send **100** group messages → a spawn appears',
      'Type the character\'s name to claim it',
      '`/daily` every day for streaks, `/spin` for bonus coins',
      '🎮 Mini App **Games**: Quiz Rush, Memory Match, Lucky Reel, daily calendar & level milestones',
      'Spend coins in the `/shop`, flip cards on the `/market`, or bid in `/auction`',
    ]),
  ].join('\n');
}

export function profileRich(user, cardCount, uniqueCount, nowSec) {
  const stats = { claims: user.claims, unique: uniqueCount, cards: cardCount };
  const level = collectorLevel(stats);
  const score = levelScore(stats);
  const into = score - levelThreshold(level);
  const span = Math.max(1, levelThreshold(level + 1) - levelThreshold(level));
  const spares = Math.max(0, cardCount - uniqueCount);
  const premiumOn = user.premiumUntil > nowSec;
  return [
    cardHeading(`${mde(user.firstName || 'Collector')}${premiumOn ? ' 👑' : ''}`, '🌸'),
    statTable([
      ['🎴 Cards', `${cardCount} (${uniqueCount} unique${spares ? ` · 💸 ${spares} spare${spares === 1 ? '' : 's'}` : ''})`],
      ['🪙 Coins', formatCoins(user.balance)],
      ['🎯 Total catches', user.claims],
      ['🔥 Streak', `${user.streak} days (best ${user.bestStreak})`],
      ['👑 Premium', premiumOn ? `${user.premiumTier || 'Premium'} · ${formatDuration(user.premiumUntil - nowSec)} left` : '—'],
    ]),
    '',
    section(`Collector level ${level}`, '⭐'),
    `${sparkBar(into, span, 14)} ${into}/${span}`,
    note(`${formatCoins(score - into)} pts · next level at ${formatCoins(score - into + span)} pts — milestones pay coins + Stars in the Mini App 🎮`),
  ].join('\n');
}

/** Fiona's Collector wallet card (/balance and the wallet button). */
export function walletRich(user, _nowSec, stars = 0) {
  return [cardHeading('Collector wallet', '👛'),
    quote([
      `👤 **${mdEscape(user.firstName || 'User')}**`,
      `💰 Coins: \`${Number(user.balance).toLocaleString('en-US')}\``,
      `⭐ Stars: \`${Number(stars).toLocaleString('en-US')}\``,
      '',
      `💱 _1 ⭐ = ${EXCHANGE_RATE.toLocaleString('en-US')} 💰 · /exchange (min ${EXCHANGE_MIN_STARS})_`,
      `💫 _/bio → +${BIO_BONUS_STARS} ⭐ + ${BIO_BONUS_COINS.toLocaleString('en-US')} 💰_`,
    ].join('\n'))].join('\n');
}

/** Fiona's wallet keyboard: Exchange and Bio bonus on one row. */
export function walletCardKeyboard() {
  return { inline_keyboard: [[
    btn('Exchange', 'wallet:exchange', { style: 'success', icon: 'COIN' }),
    btn('Bio bonus', 'wallet:bio', { style: 'success', icon: 'STAR' }),
  ]] };
}

/**
 * Fiona's tier picker: the heading, the two plain sentences, the price list,
 * what every tier includes and the payment note.
 */
export function premiumRich() {
  const lines = [
    'Pick a tier — Telegram opens its ⭐ payment sheet for you. Every tier runs 30 days and extends your active term.',
    'Higher tier is kept; you never get demoted.',
    '',
    ...PREMIUM_TIERS.map((tier) => `${tier.emoji} **${mde(tier.label)}** — \`${tier.stars} ⭐\` / ${tier.days} days`),
    '',
    '**Included in every tier**',
    '🎁 **Free store items** — market purchases cost 0 coins',
    '',
    '_Payments are processed by Telegram in ⭐ Stars. Ask the owner for owner-granted time instead, or use /pinfo to view your membership._',
  ];
  return [cardHeading('Summon Bot Premium', '👑'), ...lines].join('\n');
}

/** The 30-day term bar Fiona shows on the membership card. */
function premiumTermBar(remainingSeconds, days) {
  const total = Math.max(1, days * 86_400);
  const fraction = Math.max(0, Math.min(1, remainingSeconds / total));
  const filled = Math.round(fraction * 10);
  return `${'🟩'.repeat(filled)}${'⬛'.repeat(10 - filled)} ${Math.round(fraction * 100)}%`;
}

/** Fiona /pinfo: the premium membership card (tier, time left, expiry, perks). */
/**
 * Fiona's /pinfo: the member line, the membership state, the term bar, the
 * perks of the current tier and the tier table.
 */
export function pinfoRich(user, nowSec) {
  const on = user.premiumUntil > nowSec;
  const tier = PREMIUM_TIERS.find((x) => x.key === user.premiumTier) ?? null;
  const key = tier?.key ?? 'gold';
  const who = `👤 **${mde(user.firstName || 'collector')}** · \`${user.id}\``;
  const lines = [cardHeading('Premium membership', '👑'), who, ''];
  if (on) {
    const expiry = new Date(user.premiumUntil * 1000).toISOString().slice(0, 16).replace('T', ' ');
    lines.push(
      `🟢 **${tier?.emoji ?? '👑'} ${tier?.label ?? 'Premium'} Summon Bot Premium** — active`,
      `⏳ **${formatDuration(user.premiumUntil - nowSec)}** left · expires \`${expiry} UTC\``,
      premiumTermBar(user.premiumUntil - nowSec, tier?.days ?? 30),
      '',
      '**💎 Your perks**',
      perkLines(key),
      '',
    );
  } else if (user.premiumUntil > 0) {
    const expiry = new Date(user.premiumUntil * 1000).toISOString().slice(0, 16).replace('T', ' ');
    lines.push(
      `⏳ **Expired** · \`${expiry} UTC\``,
      '',
      '**⭐ What premium unlocks**',
      perkLines(key),
      '',
    );
  } else {
    lines.push(
      '🔴 **Not active**',
      '',
      '**⭐ What premium unlocks**',
      perkLines(key),
      '',
    );
  }
  lines.push('**🌸 All tiers**');
  lines.push(richTable(
    ['Tier', 'Claims', 'Odds', 'Coins', '30d'],
    PREMIUM_TIERS.map((x) => {
      const spec = TIER_PERKS[x.key];
      const mark = on && x.key === key ? '👉 ' : '';
      return [
        `${mark}${x.emoji} ${mde(x.label)}`,
        `${spec.claims}×`,
        `${oddsText(spec.odds)}×`,
        `+${Math.round(spec.coinBoost * 100)}%`,
        `${x.stars} ⭐`,
      ];
    }),
  ));
  lines.push('');
  lines.push(on
    ? '⭐ Renew with Telegram Stars using `/buypremium` — the term extends and the higher tier always wins.'
    : '⭐ Buy with Telegram Stars using `/buypremium`, or ask the bot owner for `/premium`.');
  return lines.join('\n');
}

/** Fiona's compact number format: 2.0 reads as "2", 2.5 stays "2.5". */
function oddsText(value) {
  return String(Number(Number(value).toFixed(2)));
}

/** Fiona's perk lines for a premium tier. */
export function perkLines(tierKey) {
  const spec = TIER_PERKS[tierKey] ?? TIER_PERKS.gold;
  const boost = Math.round(spec.coinBoost * 100);
  return [
    '🎁 **Free store items** — market purchases cost 0 coins',
    `🎲 **${spec.claims}× daily claims** — /hclaim up to ${spec.claims} times per day`,
    '🌟 **High rarity claims only** — /hclaim draws from Legendary, Mythic, Celestial, Luxury, Limited & Special rarities',
    `🍀 **${oddsText(spec.odds)}× high-rarity odds** — boosted weighting inside the high-rarity pool`,
    `💰 **+${boost}% coins** — boosted spin and weekly coin payouts`,
  ].join('\n');
}

/**
 * Fiona's leaderboard card: the rank heading, the subtitle quote, the
 * personal-standing callout, the ranked rows inside one quote and the
 * closing italic line.
 */
export function leaderboardRich({
  title, subtitle, rows, standing = '', empty = '', footer = '',
}) {
  const lines = [cardHeading(title, '🏆'), `> _${subtitle}_`];
  if (standing) lines.push('', `> ${standing}`);
  if (!rows.length) {
    if (empty) lines.push('', `🌸 _${empty}_`);
  } else {
    lines.push('', '> ' + rows.join('\n> '));
  }
  if (footer) lines.push('', `_${footer}_`);
  return lines.join('\n');
}

/** One ranked line: the medal, the name and the score. */
export function rankLine(index, name, value, you = false) {
  const who = you ? `👉 **${mde(name)}** _(you)_` : `**${mde(name)}**`;
  return `${medal(index)} ${who} · **${mde(value)}**`;
}

/** Fiona's personal-standing line: the top-10 callout or the exact rank. */
export function standingLine({ position, total, value, symbol, noun }) {
  if (!position) return '';
  if (position <= 10) {
    return `🎉 **You are in the top 10** — ${symbol} \`${value}\` ${noun}`;
  }
  return `🎯 **Your rank:** \`#${position.toLocaleString('en-US')}\` of \`${total.toLocaleString('en-US')}\` · ${symbol} \`${value}\` ${noun}`;
}

/**
 * Fiona's rank caption — the second leaderboard shape she uses.
 *
 * Heading, an italic eyebrow, a real RANK / NAME / SCORE table and an
 * italic footer. An empty board drops the table and keeps the note.
 */
export function rankCaptionRich({ title, eyebrow, rows, empty, footer }) {
  const lines = [cardHeading(title, '🏆')];
  if (!rows.length) {
    lines.push('', `_${empty}_`);
    return lines.join('\n');
  }
  lines.push('', `_${eyebrow}_`, '');
  lines.push(richTable(['RANK', 'NAME', 'SCORE'], rows));
  if (footer) lines.push('', `_${footer}_`);
  return lines.join('\n');
}

/** Fiona's small-caps letter mapping for the leaderboard tabs. */
const SMALL_CAPS = 'ᴀʙᴄᴅᴇꜰɢʜɪᴊᴋʟᴍɴᴏᴘǫʀꜱᴛᴜᴠᴡxʏᴢ';

/** The leaderboard tabs: small-caps labels, her icons and her active style. */
export function leaderboardKeyboard(active = 'cards') {
  const specs = [
    ['cards', 'Collectors', 'TOP_PODIUM'],
    ['groups', 'Groups', 'USERS_GROUP'],
    ['coins', 'Coins', 'COIN'],
    ['stars', 'Stars', 'STAR'],
  ];
  const buttons = specs.map(([key, label, icon]) => btn(
    `${active === key ? '✓ ' : ''}${label.replace(/[A-Za-z]/g, (c) => (
      SMALL_CAPS[c === c.toUpperCase() ? c.charCodeAt(0) - 65 : c.charCodeAt(0) - 97]
    ))}`,
    `lb:${key}`,
    { style: active === key ? 'success' : 'primary', icon },
  ));
  const rows = [];
  for (let i = 0; i < buttons.length; i += 2) rows.push(buttons.slice(i, i + 2));
  rows.push([btn('🏠 Home', 'nav:home', { icon: 'HOME' })]);
  return { inline_keyboard: rows };
}

export function topRich(richUsers, collectors) {
  const rows = richUsers.map((u, i) => [medal(i), mde(u.firstName || 'collector'), formatCoins(u.balance)]);
  return [
    cardHeading('Richest collectors', '🏆'),
    richTable(['#', 'Player', 'Coins'], rows),
    '',
    section('Top catchers', '🎴'),
    bulletList(collectors.map((u, i) => `${medal(i)} **${mde(u.firstName || 'collector')}** — ${u.claims} catches`)),
  ].filter((l) => l !== '').join('\n');
}

export function rarityRich(rows) {
  const body = rows.map((r) => [
    `${r.emoji} ${mde(r.label)}`,
    formatCoins(r.price),
    String(r.weight),
    String(r.count),
    r.seasonal > 1 ? `🎉 ×${r.seasonal}` : '—',
  ]);
  return [
    cardHeading('Rarity catalogue', '🎴'),
    quote('Shop price · spawn weight · characters in catalogue. Seasonal rarities flood spawns during their window.'),
    richTable(['Rarity', 'Price', 'Weight', 'Catalogue', 'Season'], body),
  ].join('\n');
}

/**
 * Fiona's "Collection Sets" card.
 *
 * Her summary lines, one line per set with the quiet fixed-width bar, the
 * view/page line and the reward note.
 */
export function setsRich(progress, { view = 'progress', page = 0, pages = 1, all = null } = {}) {
  const rows = progress ?? [];
  const summary = all ?? rows;
  if (!rows.length) {
    return [
      cardHeading('Collection Sets', '🏅'),
      '**Your collection starts here.**',
      'Use `/collection` to catch your first character.',
      'Set progress and rewards will appear here.',
    ].join('\n');
  }
  const completed = summary.filter((r) => r.complete);
  const ownedCount = summary.reduce((sum, r) => sum + r.owned, 0);
  const catalogCount = summary.reduce((sum, r) => sum + r.total, 0);
  const selected = view === 'completed'
    ? rows.filter((r) => r.complete)
    : view === 'all' ? rows : rows.filter((r) => !r.complete);
  const viewLabel = { progress: 'In progress', completed: 'Completed', all: 'All sets' }[view] ?? 'In progress';
  const lines = [
    `**Sets complete** · \`${completed.length}/${summary.length}\``,
    `**Characters** · \`${ownedCount}/${catalogCount}\`  ·  **Badges** · \`${completed.length}\``,
  ];
  if (!selected.length) {
    lines.push(view === 'progress'
      ? 'All tracked sets are complete. Nice work!'
      : 'No completed sets yet. Check **In progress** for your next goal.');
  } else {
    for (const row of selected) {
      const state = row.complete ? 'Complete' : `${Math.round((row.owned / Math.max(1, row.total)) * 100)}%`;
      lines.push(`**${mde(row.series)}**`);
      lines.push(`\`${setBar(row.owned, row.total)}\`  \`${row.owned}/${row.total}\` · ${state}`);
    }
  }
  lines.push(`*${viewLabel} · Page ${page + 1}/${Math.max(1, pages)}*`);
  lines.push('Complete a set, then run `/sets <series>` to claim its bonus once.');
  return [cardHeading('Collection Sets', '🏅'), ...lines].join('\n');
}

/**
 * Fiona's "Set favorite" confirmation: the featured-character prompt with
 * Add favorite / Cancel buttons. Used by /fav <card id>.
 */
export function favoriteConfirmRich(characterName) {
  return [
    cardHeading('Set favorite', '💖'),
    `Make **${mdEscape(characterName)}** your featured character?`,
  ].join('\n');
}

export function favoriteConfirmKeyboard(cardId) {
  return { inline_keyboard: [[
    btn('Add favorite', `fav:yes:${cardId}`, { style: 'success', icon: 'HEART' }),
    btn('Cancel', 'fav:no', { style: 'danger', icon: 'CLOSE' }),
  ]] };
}

/** Result card after the featured-character choice. */
export function favoriteResultRich(kind, characterName = '') {
  if (kind === 'updated') {
    return [cardHeading('Favorite updated', '💖'),
      `**${mdEscape(characterName)}** is now featured on your profile.`].join('\n');
  }
  return [cardHeading('Favorite unchanged', 'ℹ️'),
    'You can try again any time with /fav.'].join('\n');
}

/**
 * Fiona's daily-claim notices: the "already collected" countdown card and
 * the "no claim available" card.
 */
export function claimQuotaRich({ waitText, usedToday, quota, premium }) {
  const lines = [
    cardHeading('Claim already collected', '⏳'),
    `Your next daily claim unlocks in \`${waitText}\`.`,
  ];
  if (!premium) lines.push(`*Free quota used (${usedToday}/${quota}). 👑 Premium members claim more per day — /pinfo.*`);
  return lines.join('\n');
}

export function claimEmptyRich() {
  return [
    cardHeading('No claim available', '🚫'),
    'There are no eligible characters right now. Please try again later.',
  ].join('\n');
}

/**
 * Fiona's wishlist cards: the empty list, the numbered list ("Characters to
 * catch") and the add confirmation ("Added to wishlist").
 */
export function wishlistRich(entries, cap) {
  if (!entries.length) {
    return [cardHeading('Your wishlist', '💖'),
      quote('Your wishlist is empty. Use `/wish <character name>` to add a character.')].join('\n');
  }
  const lines = entries.map((e, i) => (
    e ? `${i + 1}. **${mdEscape(e.name)}** · ${mdEscape(e.series || 'Unknown series')} · \`#${e.id}\``
      : `${i + 1}. *Character no longer in catalog*`
  ));
  lines.push('', `${entries.length}/${cap} saved · use \`/unwish <character name>\` to remove one`);
  return [cardHeading('Characters to catch', '💖'), quote(lines.join('\n'))].join('\n');
}

export function wishlistAddedRich(name, cap) {
  return [cardHeading('Added to wishlist', '💖'),
    quote(`💖 **${mdEscape(name)}** is on your wishlist. You can save up to ${cap} characters.`)].join('\n');
}

/**
 * Fiona's auction settlement cards. "sold" is the seller's copy and "won"
 * the winner's; both share her body. "closed" covers auctions that ended
 * without a bid or were cancelled.
 */
export function auctionSettledRich(kind, { code, name, price = 0, cancelled = false }) {
  if (kind === 'closed') {
    return [cardHeading('Auction closed', '📭'),
      quote(`📭 **Auction #${code} ${cancelled ? 'cancelled' : 'ended with no bids'}.**\n\n🎴 **${mdEscape(name)}** returned to the seller.`)].join('\n');
  }
  const heading = kind === 'won' ? 'Auction won' : 'Auction sold';
  return [cardHeading(heading, '🏆'),
    quote([
      `🏆 **Auction #${code} sold!**`,
      '',
      `🎴 **${mdEscape(name)}**`,
      `💰 Final bid: \`${formatCoins(price)}\` 🪙`,
      "📦 Character moved to the winner's collection.",
      '👤 Seller paid automatically.',
    ].join('\n'))].join('\n');
}

/**
 * Fiona's "Your bids" card: each live auction you bid on, marked 👑 when
 * you lead and 👀 when outbid, with her legend underneath.
 */
export function yourBidsRich(entries) {
  const lines = entries.map((e) => (
    `${e.leading ? '👑' : '👀'} \`#${e.id}\` · **${mdEscape(e.name)}**\n`
    + `   Current \`${formatCoins(e.currentBid)}\` 🪙 · ⏳ ${formatDuration(e.left)}`
  ));
  return [cardHeading('Your bids', '🧾'),
    quote(`${lines.join('\n\n')}\n\n👑 = leading · 👀 = outbid`)].join('\n');
}

/** Fiona's weekly-reward card when this week's payout is already taken. */
export function weeklyClaimedRich(daysLeft) {
  return [cardHeading('Weekly reward claimed', '🎁'),
    quote(`Your next reward is available in **${daysLeft} days**.`)].join('\n');
}

/** Fiona's exchange receipt: stars spent, coins earned and what is left. */
export function exchangeCompleteRich({ stars, coins, starsLeft, coinsLeft }) {
  return [cardHeading('Exchange complete', '💱'),
    quote([
      '💱 **Exchange complete!**',
      '',
      `⭐ **-${Number(stars).toLocaleString('en-US')} Stars**`,
      `💰 **+${Number(coins).toLocaleString('en-US')} Coins**`,
      '',
      `⭐ Stars left: \`${Number(starsLeft).toLocaleString('en-US')}\``,
      `💰 Coins: \`${Number(coinsLeft).toLocaleString('en-US')}\``,
    ].join('\n'))].join('\n');
}

/** Fiona's pinned-characters card: one line per pin and the pin count. */
/** Fiona's pinned list: numbered rows with rarity and #id, then the count. */
export function pinnedRich(title, entries, cap) {
  const lines = entries.map((e, i) => `${i + 1}. **${mdEscape(e.name)}** — ${rarityLabel(e.rarity)} \`#${e.id}\``);
  lines.push('', `${entries.length}/${cap} pinned`);
  return [cardHeading(title, '📌'), quote(lines.join('\n'))].join('\n');
}

/** Fiona's pinned card when nothing is pinned yet. */
export function pinnedEmptyRich() {
  return [cardHeading('Pinned characters', '📌'),
    quote("You haven't pinned any characters yet. Use /hpin <character name | card id>.")].join('\n');
}

/** One Unpin button per pinned character, on the owner's own list. */
export function pinnedKeyboard(userId, entries) {
  return { inline_keyboard: entries.map((e) => [
    btn(`Unpin #${e.id}`, `pinnedchars:remove:${userId}:${e.id}`, { style: 'danger', icon: 'CLOSE' }),
  ]) };
}

/** Fiona's wrong-guess card, shown when a named guess misses the live character. */
/** Fiona's wrong-guess reply (guess_incorrect), sent as HTML. */
export function incorrectGuessHtml() {
  return "❌ <b>Incorrect Guess!</b> That wasn't the right name, senpai.\nTry again and claim this character!";
}

/**
 * Owner settings card: every runtime setting with its current value. Secrets
 * show only set/unset; the owner-id default is labelled as such.
 */
export function settingsRich(rows) {
  const lines = rows.map((r) => {
    const mark = r.isSet ? '✅' : '⚪';
    const value = r.isSet
      ? (r.kind === 'secret' ? 'set (hidden)' : `\`${mdEscape(r.value)}\`${r.source === 'default' ? ' _(default)_' : ''}`)
      : '_not set_';
    return `${mark} ${r.icon} **${mdEscape(r.label)}** — ${value}`;
  });
  return [
    cardHeading('Bot settings', '⚙️'),
    quote(lines.join('\n')),
    '',
    'Tap a setting to change it, or send `/set <key> <value>`. Send `clear` to remove a value.',
  ].join('\n');
}

export function settingsKeyboard(rows) {
  const buttons = rows.map((r) => btn(r.label, `cfg:${r.key}`, { style: 'primary', icon: 'SETTINGS' }));
  const grid = [];
  for (let i = 0; i < buttons.length; i += 2) grid.push(buttons.slice(i, i + 2));
  grid.push([btn('⬅️ Owner panel', 'own:refresh', { icon: 'BACK_ARROW' })]);
  return { inline_keyboard: grid };
}

/** Prompt sent when the owner taps a setting. */
export function settingPromptRich(setting) {
  return [
    cardHeading(`${setting.label}`, setting.icon),
    quote(`Send the new value (${setting.hint}).\nSend \`clear\` to remove it. Expires in 3 minutes.`),
  ].join('\n');
}

/** Fiona's sell-all receipt once the duplicate sale has gone through. */
export function duplicateSaleRich({ count, total }) {
  return [cardHeading('Duplicate sale complete', '🪙'),
    quote(`💸 Sold **${count}** duplicate(s) for **+${formatCoins(total)}🪙**.\nOne copy of every sold character remains in your collection.`)].join('\n');
}

/** Fiona's review card before a sell-all: the total and the protected last copies. */
export function sellReviewRich({ count, total }) {
  return [cardHeading('Review duplicate sale', '🛡️'),
    quote(`Sell **${count}** duplicate(s) at 10% rarity value for **+${formatCoins(total)}🪙**?\nYour last copy of every character is protected.\nTap **Yes** or reply \`yes\` within 60 seconds.`)].join('\n');
}

/** Fiona's collection-value card. */
export function collectionValueRich({ value, cards }) {
  return [cardHeading('Collection value', '🧾'),
    quote(`💎 Spare-copy value: **${formatCoins(value)}🪙**\n🎴 ${cards} card(s)\nThat is what \`/sellall\` pays for your spare copies (10% each). Last copies stay in your album: trade uniques on \`/marketlist\` or auctions.`)].join('\n');
}

/** Fiona's trade offer card; the Accept / Reject buttons come from the caller. */
export function tradeOfferRich({ from, gives, receives, to }) {
  return [cardHeading('Character trade offer', '🔁'),
    quote(`🔁 **Trade offer** from ${from}\n${from} gives **${mdEscape(gives)}** ↔ ${to} gives **${mdEscape(receives)}**\n${to} — accept or reject within 24 hours. Both cards are locked meanwhile.`)].join('\n');
}

export function tradeCancelledRich() {
  return [cardHeading('Trade cancelled', '❌'), 'This offer has been closed.'].join('\n');
}

/** Fiona's wishlist alert, sent to a collector when a wished character is caught. */
export function wishlistAlertRich(name) {
  return [cardHeading('Wishlist alert', '💖'),
    quote(`⭐ You caught **${mdEscape(name)}** from your wishlist!`)].join('\n');
}

/**
 * Fiona's "could not load" cards, keyed by the command that failed. Used by
 * the router when a read-only command errors, so the owner sees a specific
 * card instead of a generic apology.
 */
const UNAVAILABLE = {
  sudolist: ['Staff roster unavailable', 'Could not load the sudo collection. Try again shortly.'],
  waifusudolist: ['Staff roster unavailable', 'Could not load the sudo collection. Try again shortly.'],
  claim: ['Claim unavailable', 'Something went wrong while processing this claim. Please retry shortly.'],
  hclaim: ['Claim unavailable', 'Something went wrong while processing this claim. Please retry shortly.'],
  search: ['Search unavailable', 'Could not load these results. Please try again.'],
  find: ['Search unavailable', 'Could not load these results. Please try again.'],
  sips: ['Search unavailable', 'Could not load these results. Please try again.'],
  top: ['Leaderboard unavailable', 'Could not load the group rankings right now. Please try again.'],
  ctop: ['Leaderboard unavailable', 'Could not load the group rankings right now. Please try again.'],
  rank: ['Leaderboard unavailable', 'Could not load the group rankings right now. Please try again.'],
  topgroups: ['Leaderboard unavailable', 'Could not load the group rankings right now. Please try again.'],
  st: ['Community stats unavailable', 'Could not load the community metrics right now. Please try again.'],
  server: ['Community stats unavailable', 'Could not load the community metrics right now. Please try again.'],
  stats: ['Community stats unavailable', 'Could not load the community metrics right now. Please try again.'],
  total: ['Catalog unavailable', 'Could not load the character total. Please try again.'],
  rarity: ['Catalog unavailable', 'Could not load rarity totals. Please try again.'],
  rarities: ['Catalog unavailable', 'Could not load rarity totals. Please try again.'],
};

/** Card to show when a command fails, or null when the command has no specific card. */
export function unavailableRich(commandName) {
  const entry = UNAVAILABLE[commandName];
  if (!entry) return null;
  return [cardHeading(entry[0], '⚠️'), quote(entry[1])].join('\n');
}

/** Fiona's spawn-weight confirmation (/chance). */
export function spawnWeightRich(rarityLabelText, weight, sharePct = 0) {
  const state = weight > 0 ? `set to ${sharePct}% of the spawn pool` : 'disabled for automatic drops';
  return [cardHeading('Spawn weight updated', '🎯'),
    quote(`${mdEscape(rarityLabelText)} is ${state}.\nManual \`/spawn\` can still select any catalog rarity.`)].join('\n');
}

/** Fiona's claim-weight confirmation (/setclaim). */
export function claimWeightRich(rarityLabelText, weight) {
  const state = weight > 0 ? `set to ${weight}% of the claim pool` : 'disabled';
  return [cardHeading('Claim weight updated', '🎁'),
    quote(`${mdEscape(rarityLabelText)} is ${state} for daily claims.`)].join('\n');
}

/** Fiona's /allowclaim view: the current gate, or how to set one. */
export function claimGroupStatusRich(chatIdValue) {
  if (!chatIdValue) {
    return [cardHeading('Claim group', '🔔'),
      quote('No claim group is configured — /hclaim works in every group.\nRun `/allowclaim -100…` here, or `/allowclaim` inside the group you want.')].join('\n');
  }
  return [cardHeading('Claim group', '🔔'),
    quote(`Current claim group: \`${chatIdValue}\`\nSource: owner settings\nClear it with \`/allowclaim off\`.`)].join('\n');
}

/** Fiona's claim-group confirmations (/allowclaim). */
export function claimGroupRich(chatIdValue) {
  if (!chatIdValue) return [cardHeading('Claim group cleared', '🔓'), quote('The claim group restriction was removed.')].join('\n');
  return [cardHeading('Claim group set', '🔒'),
    quote(`/hclaim is now limited to this group (\`${chatIdValue}\`).\nMembers of any other group will be asked to claim there. Use \`/allowclaim off\` to clear.`)].join('\n');
}

/** Fiona's broadcast completion card. */
/** Fiona's DELETE CHARACTER confirmation (/delchar). */
export function deleteCharacterPromptRich(name) {
  return [cardHeading('DELETE CHARACTER', '🗑️'),
    quote(`⚠️ **${mdEscape(name)}** and every copy owned by collectors will be removed.\nTap the button within 60 seconds to confirm.`)].join('\n');
}

export function characterDeletedRich(name) {
  return [cardHeading('Character deleted', '🗑️'), quote(`**${mdEscape(name)}** and its cards were removed.`)].join('\n');
}

export function deletionCancelledRich() {
  return [cardHeading('Deletion cancelled', '✅'), quote('Nothing was deleted.')].join('\n');
}

/** Fiona's "Confirm revoke" card for owner premium removal. */
export function premiumRevokePromptRich(name, tierLabel) {
  return [cardHeading('Confirm revoke', '🚫'),
    quote(`Remove **${mdEscape(tierLabel)}** premium from ${mdEscape(name)}?\nTap the button within 60 seconds to confirm.`)].join('\n');
}

export function premiumRevokedRich(name) {
  return [cardHeading('PREMIUM REVOKED', '🚫'), quote(`Premium removed from ${mdEscape(name)}.`)].join('\n');
}

/** Fiona's owner premium status card (/premiumstatus). */
export function premiumStatusRich({ name, tierLabel, until }) {
  const lines = tierLabel
    ? [`👑 **${mdEscape(tierLabel)}** until \`${until}\``]
    : ['No active premium.'];
  return [cardHeading('Premium status', '👑'), quote(`**User:** ${mdEscape(name)}\n${lines.join('\n')}`)].join('\n');
}

/** Fiona's owner premium stats card (/premiumstats). */
export function premiumStatsRich(total, byTier) {
  const rows = byTier.map((t) => `${mdEscape(t.label)} · **${t.count}**`);
  return [cardHeading('Premium stats', '📊'),
    quote([`**Active premium users:** ${total}`, ...rows].join('\n'))].join('\n');
}

/** Fiona's CHARACTER UPDATED card: one block per changed field. */
export function characterUpdatedRich(id, changes) {
  const clip = (v) => { const t = String(v ?? '—'); return mdEscape(t.length > 80 ? `${t.slice(0, 77)}…` : t); };
  const blocks = changes.map((c) => [`🔧 **Field:** \`${mdEscape(c.label)}\``, `↤ **Old:** \`${clip(c.old)}\``, `↦ **New:** \`${clip(c.new)}\``].join('\n'));
  return [cardHeading('CHARACTER UPDATED', '✅'),
    quote([`🎴 **Character #${id} updated!**`, '', ...blocks.flatMap((b) => [b, ''])].join('\n').trimEnd())].join('\n');
}

/** Fiona's "Update cancelled" card when nothing was changed. */
export function updateCancelledRich(id) {
  const target = id ? ` to **#${id}**` : '';
  return [cardHeading('Update cancelled', 'ℹ️'), quote(`No changes were made${target}.`)].join('\n');
}

/** Fiona's "Update character" wizard panel: current values and the fields to pick. */
export function updateWizardRich(character, rarityText) {
  return [cardHeading('Update character', '✏️'),
    quote([`🎴 **${mdEscape(character.name)}** · #${character.id}`,
      `📚 **Series:** ${mdEscape(character.series || '—')}`,
      `✨ **Rarity:** ${mdEscape(rarityText)}`,
      '', 'Pick a field to edit.'].join('\n'))].join('\n');
}

/** Prompt shown after a field is picked. */
export function updatePromptRich(field) {
  const hint = field === 'rarity' ? 'a number from 1 to 18, or a rarity name' : `the new ${field}`;
  return [cardHeading('Update character', '✏️'), quote(`Send ${hint} as your next message.`)].join('\n');
}

/** Fiona's "Got it": the field prompt, edited once the new value arrives. */
export function updateGotItRich() {
  return [cardHeading('Got it', '✅'), quote('Confirm or cancel the update below.')].join('\n');
}

/** Fiona's UPDATE CHARACTER preview with confirm and cancel buttons. */
export function updatePreviewRich({ id, field, oldValue, newValue }) {
  const clip = (v) => { const t = String(v ?? '—'); return mdEscape(t.length > 80 ? `${t.slice(0, 77)}…` : t); };
  return [cardHeading('UPDATE CHARACTER', '✏️'),
    quote([`🎴 **Character #${id}**`, `🔧 **Field:** \`${mdEscape(field)}\``,
      `↤ **Old:** \`${clip(oldValue)}\``, `↦ **New:** \`${clip(newValue)}\``,
      '', 'Confirm to apply, or cancel.'].join('\n'))].join('\n');
}

/** Fiona's CONFIRM BULK UPDATE preview. */
export function bulkConfirmRich({ count, skipped, field, value }) {
  return [cardHeading('CONFIRM BULK UPDATE', '📦'),
    quote([`🎴 **Characters to update:** ${count}`,
      skipped ? `⚠️ **Not found (skipped):** ${skipped}` : '',
      `🔧 **Field:** \`${mdEscape(field)}\``,
      `↦ **New value:** \`${mdEscape(String(value))}\``].filter(Boolean).join('\n'))].join('\n');
}

/** Fiona's BULK UPDATE COMPLETE card. */
export function bulkUpdateDoneRich({ updated, skipped, field, value }) {
  return [cardHeading('BULK UPDATE COMPLETE', '📦'),
    quote([`🎴 **Characters updated:** ${updated}`,
      skipped ? `⚠️ **Skipped (removed after preview):** ${skipped}` : '',
      `🔧 **Field:** \`${mdEscape(field)}\``,
      `↦ **New value:** \`${mdEscape(String(value))}\``].filter(Boolean).join('\n'))].join('\n');
}

export function bulkUpdateCancelledRich() {
  return [cardHeading('BULK UPDATE CANCELLED', 'ℹ️'), quote('No catalog or collector records were changed.')].join('\n');
}

/** Fiona's Admin credit card (/add). */
export function adminCreditRich({ targetName, targetId, added, coins, stars }) {
  const n = (value) => Number(value).toLocaleString('en-US');
  return [cardHeading('Admin credit', '⚡'),
    quote([
      `👤 **Target:** ${mdEscape(targetName)} (\`${targetId}\`)`,
      `✨ **Updated:** ${added}`,
      `💰 **Coins:** \`${n(coins)}\``,
      `⭐ **Stars:** \`${n(stars)}\``,
    ].join('\n'))].join('\n');
}

/** Fiona's Bio bonus prompt (not in the bio yet). */
export function bioPromptRich(handle) {
  return [cardHeading('Bio bonus', '💫'),
    quote(`Put \`@${handle}\` in your Telegram bio, then run /bio to claim **+${BIO_BONUS_STARS} ⭐** and **+${BIO_BONUS_COINS.toLocaleString('en-US')} 🪙**.`)].join('\n');
}

/** Fiona's Bio bonus card when the bonus was already granted. */
export function bioAlreadyRich(handle) {
  return [cardHeading('Bio bonus', '✅'),
    quote(`Your **+${BIO_BONUS_STARS} ⭐ Stars and +${BIO_BONUS_COINS.toLocaleString('en-US')} coins** bio bonus is already active — thanks for keeping \`@${handle}\` in your bio!`)].join('\n');
}

/** Fiona's Bio bonus claimed card: granted now. */
export function bioClaimedRich() {
  return [cardHeading('Bio bonus claimed', '💫'),
    quote([
      '🎉 **Thanks for the shout-out!**',
      '',
      `⭐ **+${BIO_BONUS_STARS} Stars**`,
      `💰 **+${BIO_BONUS_COINS.toLocaleString('en-US')} Coins**`,
      'added to your wallet.',
      '_Check it with /balance — Stars convert to coins with /exchange (minimum 100 ⭐)._',
    ].join('\n'))].join('\n');
}

/** Fiona's Runtime health card (/health), from [metric, value] pairs. */
export function runtimeHealthRich(pairs) {
  return [cardHeading('Runtime health', '📈'), statTable(pairs), '', note('Sampled just now.')].join('\n');
}

/** Fiona's Edit collector powers card: each permission and its state. */
export function editCollectorPowersRich(name, powers) {
  const labels = [['moderate', 'Moderate'], ['spawn', 'Spawn'], ['chars', 'Characters'], ['economy', 'Economy']];
  const rows = labels.map(([key, label]) => `${powers[key] ? '✅' : '⬜'} **${label}**`);
  return [cardHeading('Edit collector powers', '🛡️'),
    quote([`**Target:** ${mdEscape(name)}`, ...rows].join('\n'))].join('\n');
}

/** Upload wizard step card (1/3 name, 2/3 series, 3/3 rarity). */
/** Host question asked after a media reply to /gupload (HTML). */
export function uploadHostPromptHtml(kind) {
  const what = kind === 'photo' ? 'image' : kind === 'animation' ? 'GIF' : 'video';
  return `<blockquote><b>📤 Where should this ${what} be hosted?</b></blockquote>\nTelegram keeps the file as it is. A host returns a permanent link instead.`;
}

/** One button per host this owner can use, plus cancel. */
export function uploadHostKeyboard(hosts) {
  const labels = { telegram: 'Telegram', imgbb: 'ImgBB', catbox: 'Catbox', endtrz: 'Endtrz' };
  const rows = hosts.map((h) => [{ text: labels[h] ?? h, callback_data: `up:host:${h}`, style: 'primary' }]);
  rows.push([{ text: '✖ Cancel', callback_data: 'up:x' }]);
  return { inline_keyboard: rows };
}

export function uploadStepRich(step, text) {
  return [cardHeading(`Upload wizard · ${step}/3`, '🎴'), quote(text)].join('\n');
}

export function uploadCancelKeyboard() {
  return { inline_keyboard: [[{ text: '✖ Cancel', callback_data: 'up:x' }]] };
}

/** Fiona's "Review character details" card before the character is saved. */
export function uploadReviewRich({ name, series, rarity }) {
  return [cardHeading('Review character details', '🔎'),
    quote([`🎴 **${mdEscape(name)}**`, `📚 **Series:** ${mdEscape(series)}`, `✨ **Rarity:** ${mdEscape(rarity)}`,
      '', 'Confirm to add it, or cancel.'].join('\n'))].join('\n');
}

/** Fiona's /find card: the ID after the highest one in use. */
export function nextIdRich(id) {
  return [cardHeading('Next character ID', '🔎'), quote(`\`#${id}\``)].join('\n');
}

export function uploadDoneRich({ id, name, series, rarity }) {
  return [cardHeading('Character added', '✅'),
    quote(`🎴 **${mdEscape(name)}** · ${mdEscape(series || '—')} · ${mdEscape(rarity)} (id \`${id}\`)`)].join('\n');
}

export function uploadCancelledRich() {
  return [cardHeading('Upload cancelled', 'ℹ️'), quote('No media was downloaded or published.')].join('\n');
}

export function uploadFailedRich(message) {
  return [cardHeading('Upload failed', '⚠️'), quote(mdEscape(message))].join('\n');
}

/** Inline toggles for one sudo's powers (/sudopowers). */
export function sudoPowersKeyboard(userId, powers) {
  const flag = (key, label) => ({ text: `${powers[key] ? '✅' : '⬜'} ${label}`, callback_data: `spw:${userId}:${key}` });
  return { inline_keyboard: [
    [flag('moderate', 'Moderate'), flag('spawn', 'Spawn')],
    [flag('chars', 'Characters'), flag('economy', 'Economy')],
    [{ text: '✔ Done', callback_data: 'spw:done' }],
  ] };
}

/** Fiona's confirm card before a staff add or removal is applied. */
export function staffChangePromptRich(kind, name, flags = []) {
  const who = mdEscape(name);
  const detail = kind === 'remove'
    ? `${who} will lose all sudo powers.`
    : `${who} will get: ${flags.join(' · ') || 'moderate · spawn'}.`;
  return [cardHeading(kind === 'remove' ? 'Remove staff?' : 'Add staff?', '🛡️'), quote(detail)].join('\n');
}

/** Confirm / cancel buttons. Callback codes stay well under Telegram's 64-byte limit. */
export function staffChangeKeyboard(confirmData) {
  return { inline_keyboard: [[
    { text: '✔ Confirm', callback_data: confirmData },
    { text: '✖ Cancel', callback_data: 'sc:x' },
  ]] };
}

export function staffChangeCancelledRich() {
  return [cardHeading('Staff change cancelled', 'ℹ️'), quote('No sudo records were changed.')].join('\n');
}

export function staffChangeDoneRich(kind, name, flags = []) {
  const who = mdEscape(name);
  const detail = kind === 'remove' ? `${who} is no longer staff.` : `${who} is now staff: ${flags.join(' · ') || 'moderate · spawn'}.`;
  return [cardHeading('Staff updated', '✅'), quote(detail)].join('\n');
}

export function sudoClosedRich() {
  return [cardHeading('Sudo controls closed', 'ℹ️'), quote('No pending change remains.')].join('\n');
}

export function staffChangeFailedRich() {
  return [cardHeading('Staff change failed', '❌'), quote('No success was reported. Nothing was saved.')].join('\n');
}

/** Owner "Inspect user" snapshot (Fiona's User snapshot card). */
export function userSnapshotRich({ id, name, coins, stars, characters, premiumLine }) {
  return [cardHeading('User snapshot', '🔎'),
    quote([`👤 **${mdEscape(name)}** · \`${id}\``, '',
      `💰 Coins · \`${coins}\``, `⭐ Stars · \`${stars}\``,
      `🎴 Characters · \`${characters}\``, `👑 Premium · ${mdEscape(premiumLine)}`].join('\n'))].join('\n');
}

export function adjustPickRich() {
  return [cardHeading('Adjust balance', '💰'), quote('Choose what to adjust.')].join('\n');
}

export function inspectPromptRich() {
  return [cardHeading('Inspect user', '🔎'), quote('Send the user ID or @username to inspect.')].join('\n');
}

export function adjustPromptRich(step, kind) {
  const what = kind === 'c' ? 'coins' : 'stars';
  const text = step === 'target'
    ? 'Send the user ID or @username to adjust.'
    : `Send the ${what} to add, or a minus to deduct — for example \`25k\` or \`-500\`.`;
  return [cardHeading('Adjust balance', '💰'), quote(text)].join('\n');
}

/** Fiona's confirm step before a balance change is applied. */
export function adjustConfirmRich({ kind, targetName, amount }) {
  const what = kind === 'c' ? 'coins' : 'stars';
  const sign = amount < 0 ? '−' : '+';
  return [cardHeading('Confirm adjustment', '💰'),
    quote(`${sign}**${Math.abs(amount)}** ${what} for ${mdEscape(targetName)}.\nTap Confirm to apply, or cancel.`)].join('\n');
}

export function adjustDoneRich({ kind, targetName, amount, newBalance }) {
  const what = kind === 'c' ? 'coins' : 'stars';
  const sign = amount < 0 ? '−' : '+';
  return [cardHeading('Done', '✅'),
    quote(`${sign}${Math.abs(amount)} ${what} for ${mdEscape(targetName)} — balance now \`${newBalance}\`\n\n*Logged to audit.*`)].join('\n');
}

export function adjustCancelledRich() {
  return [cardHeading('Adjustment cancelled', 'ℹ️'), quote('Nothing was changed.')].join('\n');
}

/** Progress cards Fiona shows while a change is being applied. */
export function deletingRich(id) {
  return [cardHeading('DELETING', '🗑️'), quote(`⏳ Removing character #${id}…`)].join('\n');
}

export function applyingUpdateRich(id) {
  return [cardHeading('APPLYING UPDATE', '⏳'), quote(`⏳ Updating character #${id}…`)].join('\n');
}

export function applyingBulkRich(count) {
  return [cardHeading('APPLYING BULK UPDATE', '⏳'), quote(`⏳ Updating ${count} character(s)…`)].join('\n');
}

/** Fiona's card when /cancel ends an upload. */
export function submissionCancelledRich() {
  return [cardHeading('Submission cancelled', 'ℹ️'), quote('No media was downloaded or published.')].join('\n');
}

/** Fiona's Gift Character preview caption, shown with the character's photo. */
export function giftPreviewCaption(name) {
  return `<blockquote><b>🎁 Gift Character</b>\n🌸 <b>${htmlEsc(name)}</b></blockquote>`;
}

/** Confirm and cancel buttons under the Gift Character preview. */
export function giftPreviewKeyboard() {
  return { inline_keyboard: [
    [btn('✅ Confirm Gift', 'gift:ok', { style: 'success' })],
    [btn('❌ Cancel Gift', 'gift:x', { style: 'danger' })],
  ] };
}

/**
 * Fiona's refer card, without the lines that have no backing here (the
 * dress-up milestone and the recent-referrals history): earn rates, totals
 * computed from the referral count, and the invite link.
 */
export function referralRich({ count, botUsername, userId, starsPer, coinsPer }) {
  const link = `https://t.me/${botUsername ?? 'this_bot'}?start=${userId}`;
  return [
    cardHeading('Refer & Earn', '🎁'),
    quote([
      'Invite your friends to Summon Bot & earn rewards!',
      '',
      '**Earn Per Referral:**',
      `├ ⭐ **${starsPer} Stars**`,
      `└ 💰 **${Number(coinsPer).toLocaleString('en-US')} Coins**`,
      '',
      '**Your Referral Statistics:**',
      `├ 👥 **Friends Invited:** \`${Number(count).toLocaleString('en-US')} Users\``,
      `├ ⭐ **Total Stars Earned:** \`${(count * starsPer).toLocaleString('en-US')}\``,
      `└ 💰 **Total Coins Earned:** \`${(count * coinsPer).toLocaleString('en-US')} coins\``,
      '',
      '**Your Exclusive Invite Link:**',
      `\`${link}\``,
    ].join('\n')),
  ].join('\n');
}

/** Share, Refresh and Home under the refer card. */
export function referralKeyboard(botUsername, userId) {
  const link = `https://t.me/${botUsername ?? 'this_bot'}?start=${userId}`;
  const text = 'Join Summon Bot with me and claim free rewards! 🎁 Play games and collect characters!';
  const share = `https://t.me/share/url?url=${encodeURIComponent(link)}&text=${encodeURIComponent(text)}`;
  return { inline_keyboard: [
    [{ text: '🚀 Share', url: share, style: 'primary' }, btn('🔄 Refresh', 'refer:refresh', { style: 'success' })],
    [btn('🏠 Home', 'nav:home', { icon: 'HOME' })],
  ] };
}

export function giftCancelledRich() {
  return [cardHeading('Gift cancelled', 'ℹ️'), quote('Nothing was sent.')].join('\n');
}

/** Fiona's Done card after an owner grant. */
export function premiumGrantDoneRich({ tierLabel, name, until }) {
  return [cardHeading('Done', '✅'),
    quote(`🎁 **${mdEscape(tierLabel)}** granted to ${mdEscape(name)}\n⏳ Expires \`${until}\`\n\n*Logged to audit.*`)].join('\n');
}

/** Owner grant wizard panel (steps 1/3 to 3/3 share one layout). */
export function grantStepRich(step, text) {
  const titles = { 1: 'Grant premium — 1/3', 2: 'Grant premium — 2/3', 3: 'Grant premium — 3/3' };
  return [cardHeading(titles[step], '🎁'), quote(text)].join('\n');
}

export function grantCancelledRich() {
  return [cardHeading('Grant cancelled', 'ℹ️'), quote('Nothing was granted.')].join('\n');
}

/** Fiona's broadcast progress card, shown before delivery starts. */
export function broadcastProgressRich(total) {
  return [cardHeading('Broadcast in progress', '📢'),
    quote(`Delivering to **${total}** user(s). This can take a while.`)].join('\n');
}

/** Fiona's "not found" card for a gift, trade or receiver lookup. */
export function targetNotFoundRich(raw) {
  return [cardHeading('Target not found', '❌'),
    quote(`Couldn't resolve \`${mdEscape(String(raw))}\`. Send a numeric user ID or a @username they've used with the bot.`)].join('\n');
}

export function broadcastDoneRich(sent, failed) {
  return [cardHeading('Broadcast complete', '✅'),
    quote(`📣 **${sent}** delivered · **${failed}** failed (blocked the bot?).`)].join('\n');
}

/** Fiona's premium-granted card: tier, expiry and the perks unlocked. */
export function premiumGrantedRich({ tierLabel, emoji = '👑', until, perks = '' }) {
  const lines = [`👑 **${mdEscape(tierLabel)} Premium activated!** ${emoji}`];
  if (until) lines.push(`📅 **Valid until** · \`${until}\``);
  if (perks) lines.push(`💎 **Your perks** · ${mdEscape(perks)}`);
  lines.push('', 'Use `/pinfo` any time to check your membership.');
  return [cardHeading('PREMIUM GRANTED', '👑'), quote(lines.join('\n'))].join('\n');
}

/** Fiona's live staff roster (/sudolist). */
export function staffRosterRich(entries) {
  const lines = entries.map((e) => `${mdEscape(e.name)} — ${e.flags || 'no flags'}`);
  return [cardHeading('Live staff roster', '🛡️'),
    quote([`**Stored roles:** \`${entries.length}\``, ...lines].join('\n'))].join('\n');
}

export function sudoNotFoundRich() {
  return [cardHeading('Sudo account not found', '⚠️'),
    quote('No collector profile matches that user. They need to /start the bot first.')].join('\n');
}

/** Fiona's collection-reset preview: what will be deleted, before confirming. */
export function collectionResetPreviewRich({ targetName, targetId, cards }) {
  return [cardHeading('Confirm collection reset', '⚠️'),
    quote([
      `**Collector:** ${mdEscape(targetName)} (\`${targetId}\`)`,
      `**Copies to remove:** \`${cards}\``,
      '',
      'This deletes their full data: characters, coins, stars, profile, and daily history. This confirmation expires in one minute.',
    ].join('\n'))].join('\n');
}

export function collectionResetCancelledRich() {
  return [cardHeading('Collection reset cancelled', '✅'), quote('No collector data was changed.')].join('\n');
}

export function collectionResetDoneRich(targetId) {
  return [cardHeading('Collection reset', '🧹'),
    quote(`Full data for user \`${targetId}\` deleted.`)].join('\n');
}

export function collectorNotFoundRich() {
  return [cardHeading('Collector not found', '⚠️'), quote('No collection was changed.')].join('\n');
}

/** Fiona's quiet, fixed-width set bar. */
export function setBar(owned, total) {
  const filled = total > 0 ? Math.min(8, Math.max(0, Math.round((owned * 8) / total))) : 0;
  return `${'▰'.repeat(filled)}${'▱'.repeat(8 - filled)}`;
}

/** Fiona's sets keyboard: the view tabs, the pager and the footer row. */
export function setsKeyboard(view = 'progress', page = 0, pages = 1, counts = {}) {
  const tabs = [
    ['progress', 'In progress', 'TARGET'],
    ['completed', 'Completed', 'TROPHY'],
    ['all', 'All sets', 'GRID'],
  ].map(([key, label, icon]) => btn(
    `${view === key ? '✓ ' : ''}${label} · ${counts[key] ?? 0}`,
    `sets:${key}:0`,
    { style: view === key ? 'success' : 'primary', icon },
  ));
  const rows = [tabs];
  if (pages > 1) {
    const nav = [];
    if (page > 0) nav.push(btn('Previous', `sets:${view}:${page - 1}`, { style: 'primary', icon: 'LEFT_CHEVRON' }));
    nav.push(btn(`Page ${page + 1}/${pages}`, `sets:${view}:${page}`, { style: 'primary', icon: 'GRID' }));
    if (page + 1 < pages) nav.push(btn('Next', `sets:${view}:${page + 1}`, { style: 'primary', icon: 'RIGHT_CHEVRON' }));
    rows.push(nav);
  }
  rows.push([
    btn('Open collection', 'nav:collection', { style: 'primary', icon: 'USERS_GROUP' }),
    btn('Refresh', `sets:${view}:${page}`, { style: 'success', icon: 'REFRESH' }),
  ]);
  return { inline_keyboard: rows };
}

export function achievementsRich(haveSet) {
  const lines = ACHIEVEMENTS.map(([key, label]) => `${haveSet.has(key) ? '✅' : '▫️'} ${mde(label)}`);
  const unlocked = ACHIEVEMENTS.filter(([key]) => haveSet.has(key)).length;
  return [
    cardHeading(`Badges (${unlocked}/${ACHIEVEMENTS.length})`, '🏅'),
    bulletList(lines),
    quote('🎁 Unlocked badges pay coins in the Mini App 🎮 Games tab.'),
  ].join('\n');
}

export function questsRich(user) {
  const done = (n, goal, claimed) => (claimed ? '✅ claimed' : n >= goal ? '🎁 ready to claim' : `▫️ ${Math.min(n, goal)}/${goal}`);
  return [
    cardHeading("Today's quests", '🎯'),
    bulletList([
      `🎴 Catch a character — ${done(user.questCatch, QUESTS.catch.goal, user.questCatchClaimed)} (+${formatCoins(QUESTS.catch.reward)}🪙)`,
      `💬 Send group messages — ${done(user.questMsgs, QUESTS.msgs.goal, user.questMsgsClaimed)} (+${formatCoins(QUESTS.msgs.reward)}🪙)`,
      'Claim rewards with the buttons below.',
    ]),
  ].join('\n');
}

/** Fiona /checkspawn dashboard: alive state, flee timer, next-spawn progress. */
export function checkspawnRich({ spawn = null, left = 0, group = null, hintUsed = false } = {}) {
  const lines = [cardHeading('Spawn dashboard', '🎴')];
  if (spawn && left > 0) {
    lines.push(
      statTable([
        ['Status', '🎴 A character is alive!'],
        ['Flees in', formatDuration(left)],
        ['Hint', hintUsed ? 'already used' : `${formatCoins(HINT_PRICE)}🪙 (button below)`],
      ]),
      '',
      section('Time left', '⏳'),
      `${sparkBar(left, Math.max(1, group?.spawnSeconds || left), 14)} ${left}s`,
      quote('Type its **exact name** in chat to claim it — first correct guess wins.'),
    );
  } else {
    lines.push(quote(spawn ? 'It just ran away… chat to spawn another.' : 'Nothing alive right now — chat to trigger a spawn.'));
  }
  if (group) {
    lines.push(
      '',
      section('Next spawn', '💬'),
      `${sparkBar(group.msgCount ?? 0, Math.max(1, group.spawnEvery), 14)} ${group.msgCount ?? 0}/${group.spawnEvery}`,
      quote(`Every ${group.spawnEvery} messages in this group (catches do not count).`),
    );
  }
  return lines.filter((l) => l !== '').join('\n');
}

export function tourRich(index) {
  const step = TOUR_STEPS[Math.min(Math.max(0, index), TOUR_STEPS.length - 1)];
  return [
    cardHeading(mde(step.title), ''),
    quote(mde(step.body)),
    '',
    `*Step ${index + 1}/${TOUR_STEPS.length}*`,
  ].join('\n');
}

export { card as richCard };

/** Fiona's "Almost done" reply: text typed while a confirm button is waiting. */
export function almostDoneRich() {
  return [cardHeading('Almost done', '👆'),
    'Tap **✅ Confirm** or **✖ Cancel** in the panel above.'].join('\n');
}
