// Panel renderers shared by message commands and callback navigation.
import {
  ACHIEVEMENTS, MARKET_ITEMS, PIN_CAP, RARITY_BY_KEY, formatCoins, minBid, premiumActive,
} from './game.js';
import {
  buyListing, collectionView, getInventory, markSpin, pinnedOf, placeBid, searchCharacters, syncAchievements,
} from './services.js';
import { store, now, showPanel, say, toast, badgeLine, sendCharacterPhoto } from './core.js';
import {
  btn, collectionKeyboard, esc, giftPreviewCaption, giftPreviewKeyboard, leaderboardKeyboard, leaderboardRich, mention, ownerKeyboard, pinnedEmptyRich, pinnedKeyboard, pinnedRich,
  setsKeyboard, setsRich, standingLine,
} from './ui.js';
import { cardHeading, mdEscape, quote, section, statTable } from './rich.js';
import {
  auctionsRich, gearRich, inventoryRich, marketRich, sipsRich,
} from './ui_rich.js';

const PAGE_SIZE = 10;
const SETS_PAGE_SIZE = 5;

/**
 * Fiona's sets dashboard: her card and her view tabs.
 *
 * The view (progress / completed / all) and the page travel in the callback
 * data, so the tabs re-render the same card in place.
 */
export function renderSetsPanel(progress, view = 'progress', page = 0) {
  const rows = progress ?? [];
  const views = {
    progress: rows.filter((r) => !r.complete),
    completed: rows.filter((r) => r.complete),
    all: rows,
  };
  const counts = {
    progress: views.progress.length,
    completed: views.completed.length,
    all: views.all.length,
  };
  const selected = views[view] ?? views.progress;
  const pages = Math.max(1, Math.ceil(selected.length / SETS_PAGE_SIZE));
  const safePage = Math.min(Math.max(0, page), pages - 1);
  const slice = selected.slice(safePage * SETS_PAGE_SIZE, (safePage + 1) * SETS_PAGE_SIZE);
  return {
    text: setsRich(slice, { view, page: safePage, pages, counts, all: rows }),
    keyboard: setsKeyboard(view, safePage, pages, counts),
  };
}

/**
 * Fiona's leaderboard panel.
 *
 * Every tab is her rank card: the heading, the subtitle quote, the personal
 * standing callout, the ranked rows inside one quote and her closing line.
 * The tabs under it are her small-caps buttons.
 */
export async function renderLeaderboardPanel(tab = 'cards', userId = null) {
  const medal = (i) => (i === 0 ? '🥇' : i === 1 ? '🥈' : i === 2 ? '🥉' : `<code>${String(i + 1).padStart(2, '0')}</code>`);
  const number = (value) => Number(value || 0).toLocaleString('en-US');
  const nameCell = (u, you) => (you ? `👉 **${esc(u.firstName || 'collector')}** _(you)_` : `**${esc(u.firstName || 'collector')}**`);
  const views = {
    cards: {
      title: 'GLOBAL COLLECTOR RANK',
      subtitle: 'The top 10 Summon collectors',
      empty: 'No collectors yet. Be the first to claim the crown!',
      footer: 'Every character counts. Keep collecting and climb the leaderboard! ✨',
      symbol: '💠',
      noun: 'cards',
    },
    groups: {
      title: 'GROUP LEADERBOARD',
      subtitle: 'Communities collecting together',
      empty: 'No group rankings available yet.',
      footer: 'Invite your friends and grow your collection together 💫',
    },
    coins: {
      title: 'COIN CHAMPIONS',
      subtitle: 'The richest collectors',
      empty: 'No coin rankings available yet.',
      footer: 'Keep playing to stack up more coins 💸',
      symbol: '💰',
      noun: 'coins',
    },
    stars: {
      title: 'STAR LEADERBOARD',
      subtitle: 'Top holders of Summon stars',
      empty: 'No star rankings available yet.',
      footer: 'Keep collecting stars to climb the leaderboard ✨',
      symbol: '⭐',
      noun: 'stars',
    },
  };
  const view = views[tab] ?? views.cards;
  const rows = [];
  let standing = '';

  if (tab === 'groups') {
    const groups = (await store.metaList('gscore:').catch(() => []))
      .map((r) => ({ cid: Number(r.key.slice('gscore:'.length)), n: Number(r.value) || 0 }))
      .filter((r) => Number.isFinite(r.cid) && r.n > 0)
      .sort((a, b) => b.n - a.n)
      .slice(0, 10);
    for (const [index, group] of groups.entries()) {
      const g = await store.getGroup(group.cid).catch(() => null);
      rows.push(`${medal(index)} **${esc(g?.title || `Group ${group.cid}`)}** · **${number(group.n)}**`);
    }
  } else if (tab === 'coins') {
    const users = await store.topUsers('balance', 10);
    for (const [index, u] of users.entries()) {
      rows.push(`${medal(index)} ${nameCell(u, u.id === userId)} · **💰 ${number(u.balance)}**`);
    }
    standing = await standingFor('balance', userId, view.symbol, view.noun);
  } else if (tab === 'stars') {
    const starRows = (await store.metaList('stars:').catch(() => []))
      .map((r) => ({ uid: Number(r.key.slice('stars:'.length)), n: Number(r.value) || 0 }))
      .filter((r) => Number.isInteger(r.uid) && r.n > 0)
      .sort((a, b) => b.n - a.n)
      .slice(0, 10);
    for (const [index, row] of starRows.entries()) {
      const u = await store.getUser(row.uid).catch(() => null);
      const label = u ? nameCell(u, u.id === userId) : `\`${row.uid}\``;
      rows.push(`${medal(index)} ${label} · **⭐ ${number(row.n)}**`);
    }
    standing = await starsStanding(userId, view.symbol, view.noun);
  } else {
    const users = await store.topUsers('claims', 10);
    for (const [index, u] of users.entries()) {
      rows.push(`${medal(index)} ${nameCell(u, u.id === userId)} · **${number(u.claims)}**`);
    }
    standing = await standingFor('claims', userId, view.symbol, view.noun);
  }

  return {
    text: leaderboardRich({
      title: view.title,
      subtitle: view.subtitle,
      rows,
      standing,
      empty: view.empty,
      footer: view.footer,
    }),
    keyboard: leaderboardKeyboard(tab),
  };
}

/** Fiona's personal standing for a user-ranked board. */
async function standingFor(by, userId, symbol, noun) {
  if (!userId) return '';
  const all = await store.topUsers(by, 1000);
  const index = all.findIndex((u) => u.id === userId);
  if (index < 0) return '';
  const me = all[index];
  return standingLine({
    position: index + 1,
    total: all.length,
    value: Number(by === 'claims' ? me.claims : me.balance || 0).toLocaleString('en-US'),
    symbol,
    noun,
  });
}

/** Fiona's personal standing on the stars board. */
async function starsStanding(userId, symbol, noun) {
  if (!userId) return '';
  const stars = Number((await store.metaGet(`stars:${userId}`).catch(() => 0)) ?? 0) || 0;
  if (!stars) return '';
  const rows = (await store.metaList('stars:').catch(() => []))
    .map((r) => ({ uid: Number(r.key.slice('stars:'.length)), n: Number(r.value) || 0 }))
    .filter((r) => Number.isInteger(r.uid) && r.n > 0)
    .sort((a, b) => b.n - a.n);
  const position = rows.findIndex((r) => r.uid === userId);
  if (position < 0) return '';
  return standingLine({
    position: position + 1,
    total: rows.length,
    value: stars.toLocaleString('en-US'),
    symbol,
    noun,
  });
}

export async function renderCollectionPanel(target, page, filter) {
  const [entriesAll, catalogue] = await Promise.all([
    collectionView(store, target.id),
    store.listCharacters(),
  ]);
  const totalCopies = entriesAll.reduce((sum, e) => sum + e.copies, 0);
  const isRarityFilter = filter === 'all' || Boolean(RARITY_BY_KEY[filter]);
  const entries = entriesAll.filter((e) =>
    filter === 'all'
      ? true
      : isRarityFilter
        ? e.character.rarity === filter
        : e.character.series.toLowerCase().includes(filter.toLowerCase())
          || e.character.name.toLowerCase().includes(filter.toLowerCase()));
  if (filter !== 'all' && !entries.length) {
    // Fiona's "Collection filter" card: nothing matches, so offer to clear the filter.
    const label = RARITY_BY_KEY[filter]?.label ?? filter;
    const what = isRarityFilter ? `rarity: <b>${esc(label)}</b>` : `<b>${esc(label)}</b>`;
    return {
      text: `<blockquote><b>🔎 Collection filter</b>\nNo characters found with ${what}. Clear this filter to browse your full collection.</blockquote>`,
      keyboard: { inline_keyboard: [[btn('Remove filter', 'coll:p:0:all', { style: 'danger', icon: 'CLOSE' })]] },
      totalCopies,
    };
  }
  const pages = Math.max(1, Math.ceil(entries.length / PAGE_SIZE));
  const safePage = Math.min(Math.max(0, page), pages - 1);
  const slice = entries.slice(safePage * PAGE_SIZE, (safePage + 1) * PAGE_SIZE);
  const catalogueBySeries = new Map();
  for (const c of catalogue) catalogueBySeries.set(c.series, (catalogueBySeries.get(c.series) ?? 0) + 1);
  const ownedBySeries = new Map();
  for (const e of entriesAll) ownedBySeries.set(e.character.series, (ownedBySeries.get(e.character.series) ?? 0) + 1);
  // Fiona's harem_display: "🎒 Name's Collection | filter (Total: n)", then series
  // groups with owned/total, one line per character (ID, rarity, copies), then the page.
  const filteredCopies = entries.reduce((sum, e) => sum + e.copies, 0);
  const titleMode = filter === 'all' ? '' : ` | ${esc(RARITY_BY_KEY[filter]?.label ?? filter)}`;
  const lines = [
    `🎒 <b>${esc(target.firstName || 'Collector')}'s Collection</b>${titleMode} (Total: ${filteredCopies.toLocaleString('en-US')})`,
  ];
  if (!slice.length) {
    lines.push('', 'No cards yet — chat in a group until one spawns, then type its name!');
  }
  const groups = new Map();
  for (const e of slice) {
    if (!groups.has(e.character.series)) groups.set(e.character.series, []);
    groups.get(e.character.series).push(e);
  }
  for (const [series, rows] of groups) {
    const owned = ownedBySeries.get(series) ?? rows.length;
    const total = catalogueBySeries.get(series) ?? owned;
    lines.push('', ` <b>${esc(series)}</b>  ${owned}/${total}`);
    for (const e of rows) {
      const rarity = RARITY_BY_KEY[e.character.rarity];
      lines.push(`◈ <code>${e.character.id}</code> ⌠${rarity?.emoji ?? '❔'}⌡ ${esc(e.character.name)} ×${e.copies}`);
    }
  }
  lines.push('', `<b>Page: ${safePage + 1}/${pages}</b>`);
  const text = lines.join('\n');
  return { text, keyboard: collectionKeyboard(safePage, pages, filter, target.id), totalCopies };
}
export async function renderMarketPanel() {
  const listings = await store.listListings(8);
  const rows = [];
  for (const listing of listings) {
    const card = await store.getCard(listing.cardId);
    const character = card ? await store.getCharacter(card.characterId) : null;
    const rarity = character ? RARITY_BY_KEY[character.rarity] : null;
    rows.push({
      id: listing.id,
      art: character?.art ?? '❔',
      name: character?.name ?? 'Unknown',
      rarityEmoji: rarity?.emoji ?? '',
      rarityLabel: rarity?.label ?? '—',
      price: listing.price,
    });
  }
  const kb = { inline_keyboard: [
    ...listings.map((l) => [{ text: `🛒 Buy #${l.id} · ${formatCoins(l.price)}`, callback_data: `mkt:buy:${l.id}`, style: 'success' }]),
    [{ text: '🏠 Home', callback_data: 'nav:home' }],
  ] };
  return { text: marketRich(rows), keyboard: kb };
}
export async function renderAuctionsPanel() {
  const auctions = await store.listOpenAuctions(8);
  const t = now();
  const rows = [];
  for (const auction of auctions) {
    const card = await store.getCard(auction.cardId);
    const character = card ? await store.getCharacter(card.characterId) : null;
    rows.push({
      id: auction.id,
      art: character?.art ?? '❔',
      name: character?.name ?? 'Unknown',
      currentBid: auction.currentBid,
      startPrice: auction.startPrice,
      left: Math.max(0, auction.endsAt - t),
      leading: Boolean(auction.bidderId),
    });
  }
  const kb = { inline_keyboard: [
    ...auctions.map((a) => {
      const next = minBid(a.currentBid, a.startPrice);
      return [
        btn(`Bid ${formatCoins(next)}`, `auc:bid:${a.id}:${next}`, { style: 'primary', icon: 'COIN' }),
        btn('Custom bid', `auc:custom:${a.id}`, { style: 'primary', icon: 'EDIT_PENCIL' }),
      ];
    }),
    [btn('🏠 Home', 'nav:home', { icon: 'HOME' })],
  ] };
  return { text: auctionsRich(rows), keyboard: kb };
}
/** Aggregate counters shown on the owner dashboard. */
async function ownerStats() {
  const t = now();
  const [users, premium, groups, characters, cards, auctions] = await Promise.all([
    store.countUsers(),
    store.premiumCount(t),
    store.listGroups(),
    store.countCharacters(),
    store.countCards(),
    store.listOpenAuctions(100),
  ]);
  const eventMult = Number((await store.metaGet('event_mult').catch(() => null)) ?? '1') || 1;
  const backupOn = (await store.metaGet('backup_enabled').catch(() => null)) !== '0';
  const backupLast = Number((await store.metaGet('backup_lastrun').catch(() => null)) ?? '0') || 0;
  return {
    users, premium, groups: groups.length, characters, cards,
    openAuctions: auctions.length, eventMult, backupOn, backupLast,
  };
}

export async function renderOwnerPanel() {
  const s = await ownerStats();
  const text = `<blockquote><b>🕹️ Owner panel — Summon Bot</b></blockquote>`
    + `👥 Users: <b>${s.users}</b>${s.premium ? ` (👑 ${s.premium})` : ''}\n`
    + `💬 Groups: <b>${s.groups}</b>\n🎴 Characters: <b>${s.characters}</b>\n🃏 Cards: <b>${s.cards}</b>\n`
    + `🔨 Open auctions: <b>${s.openAuctions}</b>\n🎉 Event multiplier: <b>×${s.eventMult}</b>${s.eventMult > 1 ? ' (active!)' : ''}\n`
    + `💾 Daily backup: <b>${s.backupOn ? 'ON' : 'OFF'}</b>${s.backupLast ? ` · last ${new Date(s.backupLast * 1000).toISOString().slice(0, 10)}` : ''}\n\n`
    + `<i>Commands: /gencode · /broadcast · /export · /event · /addsudo · /setemoji · /synccommands</i>`;
  return { text, keyboard: ownerKeyboard() };
}

/** Rich (Bot API 10.x markdown) owner dashboard for the /owner command. */
export async function renderOwnerRich() {
  const s = await ownerStats();
  return [
    cardHeading('Owner panel — Summon Bot', '🕹️'),
    statTable([
      ['👥 Users', `${s.users}${s.premium ? ` (👑 ${s.premium} premium)` : ''}`],
      ['💬 Groups', s.groups],
      ['🎴 Characters', s.characters],
      ['🃏 Cards', s.cards],
      ['🔨 Open auctions', s.openAuctions],
      ['🎉 Event multiplier', `×${s.eventMult}${s.eventMult > 1 ? ' (active!)' : ''}`],
      ['💾 Daily backup', `${s.backupOn ? 'ON' : 'OFF'}${s.backupLast ? ` · last ${new Date(s.backupLast * 1000).toISOString().slice(0, 10)}` : ''}`],
    ]),
    '',
    section('Quick actions', '⚡'),
    '- `/gencode` codes · `/broadcast` all users · `/export` full backup',
    '- `/event <1-10|off>` coin multiplier · `/addsudo` staff · `/setemoji` premium emoji',
    '- `/synccommands` refresh the command menu · `/backupstatus` backup history',
  ].join('\n');
}

export async function topText() {
  const [rich, collectors] = await Promise.all([
    store.topUsers('balance', 10),
    store.topUsers('claims', 5),
  ]);
  const medal = (i) => (i === 0 ? '🥇' : i === 1 ? '🥈' : i === 2 ? '🥉' : `${i + 1}.`);
  const lines = rich.map((u, i) => `${medal(i)} ${mention(u)} — ${formatCoins(u.balance)}🪙`).join('\n');
  const claimLines = collectors.map((u, i) => `${medal(i)} ${mention(u)} — ${u.claims} catches`).join('\n');
  return `<blockquote><b>🏆 Richest collectors</b></blockquote>\n${lines || '<i>No players yet.</i>'}\n\n<blockquote><b>🎴 Top catchers</b></blockquote>\n${claimLines}`;
}

export async function doBuyListing(callback, chatId, buyer, listingId) {
  const result = await buyListing(store, buyer, listingId, now());
  if (result.status === 'ok') {
    await syncAchievements(store, result.buyer ?? buyer, now());
    const panel = await renderMarketPanel();
    const text = `🛒 Bought <b>${esc(result.characterName)}</b> for ${formatCoins(result.price)}🪙!\n\n${panel.text}`;
    if (callback) await showPanel(callback, chatId, text, panel.keyboard);
    else await say(chatId, text, panel.keyboard);
  } else if (result.status === 'poor') {
    await toast(callback, 'Not enough coins for that listing.', true);
  } else if (result.status === 'own') {
    await toast(callback, "That's your own listing.", true);
  } else {
    await toast(callback, 'Listing not found (already sold?).', true);
  }
}

export async function doPlaceBid(callback, chatId, bidder, auctionId, amount) {
  const result = await placeBid(store, bidder, auctionId, amount, now());
  if (result.status === 'ok') {
    const panel = await renderAuctionsPanel();
    const text = `🔨 Bid placed on auction #${auctionId}: <b>${formatCoins(amount)}🪙</b>\n\n${panel.text}`;
    if (callback) await showPanel(callback, chatId, text, panel.keyboard);
    else await say(chatId, text, panel.keyboard);
  } else if (result.status === 'low') {
    await toast(callback, `Too low — next bid is ${formatCoins(result.minNext ?? 0)}🪙.`, true);
  } else if (result.status === 'poor') {
    await toast(callback, 'Not enough coins (bids are escrowed).', true);
  } else if (result.status === 'own') {
    await toast(callback, "You can't bid on your own auction.", true);
  } else if (result.status === 'ended') {
    await toast(callback, 'Auction ended — settlement runs every few minutes.', true);
  } else {
    await toast(callback, 'Auction not found or closed.', true);
  }
}

export { badgeLine };
export const _premiumActive = premiumActive;
export const _achievements = ACHIEVEMENTS;

/** Fiona gear-shop panel for /market (items, not player listings). */
export async function renderGearPanel(user) {
  const t = now();
  const premium = premiumActive(user.premiumUntil, t);
  const inv = await getInventory(store, user.id, t);
  const owned = new Map();
  for (const row of inv) owned.set(row.item, (owned.get(row.item) ?? 0) + row.uses);
  const items = MARKET_ITEMS.map((item) => ({
    key: item.key,
    emoji: item.name.split(' ')[0],
    name: item.name.split(' ').slice(1).join(' ') || item.name,
    cost: item.cost,
    uses: item.uses,
    max: item.max,
    desc: item.desc,
    owned: owned.get(item.key) ?? 0,
  }));
  const kb = { inline_keyboard: [
    ...items.map((i) => [{
      text: `${i.name} · ${premium ? 'FREE' : formatCoins(i.cost)}`,
      callback_data: `mkt:gear:${i.key}`,
      style: 'success',
    }]),
    [{ text: '🎒 My inventory', callback_data: 'mkt:inv' }, { text: '🏷️ Player listings', callback_data: 'nav:plist' }],
    [{ text: '🏠 Home', callback_data: 'nav:home' }],
  ] };
  return { text: gearRich({ items, premium }), keyboard: kb };
}
export async function renderInventoryPanel(user) {
  const t = now();
  const inv = await getInventory(store, user.id, t);
  const premium = premiumActive(user.premiumUntil, t);
  const grouped = new Map();
  for (const row of inv) {
    const cur = grouped.get(row.item) ?? { uses: 0, expires: 0 };
    cur.uses += row.uses;
    cur.expires = Math.max(cur.expires, row.expires);
    grouped.set(row.item, cur);
  }
  const rows = [];
  for (const item of MARKET_ITEMS) {
    const g = grouped.get(item.key);
    if (!g) continue;
    rows.push({
      label: item.name,
      desc: item.desc,
      uses: g.uses,
      hours: Math.max(0, Math.floor((g.expires - t) / 3600)),
    });
  }
  const entries = await collectionView(store, user.id);
  const unique = entries.length;
  const copies = entries.reduce((sum, e) => sum + e.copies, 0);
  const kb = { inline_keyboard: [[btn('🛒 Back to Market', 'mkt:back', { style: 'primary', icon: 'CART' })]] };
  return { text: inventoryRich({ rows, premium, unique, copies }), keyboard: kb };
}
export async function performSpin(user) {
  const result = await markSpin(store, user, now());
  if (result.status === 'wait') {
    // Fiona's "Daily spin used" card: the time left until the next spin.
    const hours = Math.floor(result.waitSeconds / 3600);
    const minutes = Math.floor((result.waitSeconds % 3600) / 60);
    return {
      wait: true,
      waitSeconds: result.waitSeconds,
      text: [cardHeading('Daily spin used', '⏳'),
        quote(`🕓 Your next spin is ready in **${hours}h ${minutes}m**.`)].join('\n'),
    };
  }
  const fresh = (await store.getUser(user.id)) ?? user;
  // Fiona's spin card: greeting, every wheel segment with the hit marked, payout, footer.
  const wheel = [50, 100, 250, 500, 1000, 2500]
    .map((v) => (v === result.baseReward ? `👉 **${formatCoins(v)}** 👈` : formatCoins(v)))
    .join(' · ');
  const boost = result.reward !== result.baseReward ? ' *(👑 premium boost applied)*' : '';
  return {
    wait: false,
    text: [
      cardHeading('Daily spin', '🎰'),
      quote(`🎉 **${mdEscape(user.firstName || 'Collector')}**, the wheel chose you!`),
      `🎡 ${wheel}`,
      quote(`🏆 Payout: **+${formatCoins(result.reward)} coins**${boost}\n💰 Wallet balance: \`${formatCoins(fresh.balance)}\``),
      '*Your next spin unlocks in 24 hours. Good luck next time!*',
    ].join('\n\n'),
  };
}

/** Fiona /sips: paginated catalogue search card. */
export async function renderSipsPanel(query, page, userId) {
  const results = await searchCharacters(store, String(query ?? ''), 500);
  const perPage = 8;
  const pages = Math.max(1, Math.ceil(results.length / perPage));
  const p = Math.min(Math.max(0, Math.floor(page) || 0), pages - 1);
  const slice = results.slice(p * perPage, p * perPage + perPage);
  const owned = new Map();
  if (userId) {
    for (const c of await store.cardsByUser(userId)) {
      owned.set(c.characterId, (owned.get(c.characterId) ?? 0) + 1);
    }
  }
  const text = sipsRich({
    query,
    results: results.length,
    slice: slice.map((ch) => {
      const rarity = RARITY_BY_KEY[ch.rarity];
      return {
        art: ch.art,
        name: ch.name,
        series: ch.series,
        rarityEmoji: rarity?.emoji ?? '',
        rarityLabel: rarity?.label ?? ch.rarity,
        owned: owned.get(ch.id) ?? 0,
      };
    }),
    page: p,
    pages,
    offset: p * perPage,
  });
  const enc = encodeURIComponent(String(query).slice(0, 40));
  const rows = [];
  const nav = [];
  if (p > 0) nav.push({ text: '⬅️ Prev', callback_data: `sips:p:${p - 1}:${enc}` });
  if (p < pages - 1) nav.push({ text: 'Next ➡️', callback_data: `sips:p:${p + 1}:${enc}`, style: 'primary' });
  if (nav.length) rows.push(nav);
  rows.push([{ text: '🏠 Home', callback_data: 'nav:home' }]);
  return { text, keyboard: { inline_keyboard: rows } };
}
export async function deleteRarityCharacters(rarityKey) {
  const victims = (await store.listCharacters()).filter((c) => c.rarity === rarityKey);
  for (const ch of victims) {
    await store.deleteCharacter(ch.id);
  }
  return { characters: victims.length };
}

/** Fiona /transferall backend: execute a pending whole-collection transfer log. */
export async function performXfer(xid) {
  const raw = await store.metaGet(`xfer:${xid}`).catch(() => null);
  if (!raw) return { ok: false, reason: 'not_found' };
  let log;
  try { log = JSON.parse(raw); } catch { return { ok: false, reason: 'bad_log' }; }
  if (log.status !== 'pending') return { ok: false, reason: log.status };
  let moved = 0;
  for (const cid of log.cards ?? []) {
    const card = await store.getCard(cid);
    if (card && card.userId === log.from && !card.locked) {
      await store.patchCard(cid, { userId: log.to, source: 'transferall' });
      moved += 1;
    }
  }
  const fromUser = await store.getUser(log.from);
  if (fromUser?.favCardId && (log.cards ?? []).includes(fromUser.favCardId)) {
    await store.patchUser(log.from, { favCardId: null });
  }
  log.status = 'done';
  log.at = now();
  await store.metaSet(`xfer:${xid}`, JSON.stringify(log));
  return { ok: true, moved, log };
}

/**
 * Fiona's pinned list. The owner gets an Unpin button per character; other
 * collectors get the list without buttons.
 */
export async function renderPinnedPanel(target, isOwner) {
  const ids = await pinnedOf(store, target.id);
  const entries = [];
  for (const cid of ids) {
    const ch = await store.getCharacter(cid);
    if (ch) entries.push({ id: cid, name: ch.name, rarity: ch.rarity });
  }
  if (!entries.length) return { text: pinnedEmptyRich(), keyboard: undefined };
  const title = isOwner ? 'Your pinned characters' : `${target.firstName || 'Collector'}'s pinned characters`;
  return {
    text: pinnedRich(title, entries, PIN_CAP),
    keyboard: isOwner ? pinnedKeyboard(target.id, entries) : undefined,
  };
}

/**
 * Fiona's /gift step one: remember the pending gift and show the preview with
 * Confirm and Cancel. Nothing moves until the owner taps Confirm.
 */
export async function showGiftPreview(chatId, from, target, cardId) {
  if (target.id === from.id) return { status: 'self' };
  const card = await store.getCard(cardId);
  if (!card || card.userId !== from.id) return { status: 'not_owned' };
  if (card.locked) return { status: 'locked' };
  const character = await store.getCharacter(card.characterId);
  if (!character) return { status: 'not_found' };
  await store.setState({ userId: from.id, chatId, action: `giftok:${cardId}:${target.id}`, data: '', expiresAt: now() + 3600 });
  await sendCharacterPhoto(chatId, character, giftPreviewCaption(character.name), giftPreviewKeyboard());
  return { status: 'ok' };
}
