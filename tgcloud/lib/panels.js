// Panel renderers shared by message commands and callback navigation.
import {
  ACHIEVEMENTS, MARKET_ITEMS, RARITY_BY_KEY, formatCoins, formatDuration, minBid, premiumActive,
} from './game.js';
import {
  buyListing, collectionView, getInventory, markSpin, placeBid, searchCharacters, syncAchievements,
} from './services.js';
import { store, now, showPanel, say, toast, badgeLine } from './core.js';
import {
  backKeyboard, collectionKeyboard, esc, mention, ownerKeyboard, rarityLabel,
} from './ui.js';
import { heading, section, statTable } from './rich.js';

const PAGE_SIZE = 10;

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
  const pages = Math.max(1, Math.ceil(entries.length / PAGE_SIZE));
  const safePage = Math.min(Math.max(0, page), pages - 1);
  const slice = entries.slice(safePage * PAGE_SIZE, (safePage + 1) * PAGE_SIZE);
  const catalogueBySeries = new Map();
  for (const c of catalogue) catalogueBySeries.set(c.series, (catalogueBySeries.get(c.series) ?? 0) + 1);
  const ownedBySeries = new Map();
  for (const e of entriesAll) ownedBySeries.set(e.character.series, (ownedBySeries.get(e.character.series) ?? 0) + 1);

  let text = `🎒 <b>${esc(target.firstName || 'Collector')}'s Collection</b> (Total: ${totalCopies})`;
  if (entriesAll.length === 0) {
    text += `\n\n<i>No cards yet — chat in a group until one spawns, then type its name!</i>`;
    return { text, keyboard: backKeyboard(), totalCopies };
  }
  if (entries.length === 0) {
    text += `\n\n<i>Nothing matches this filter.</i>`;
    return { text, keyboard: collectionKeyboard(safePage, pages, filter), totalCopies };
  }
  let lastSeries = '';
  const lines = [];
  for (const entry of slice) {
    if (entry.character.series !== lastSeries) {
      lastSeries = entry.character.series;
      lines.push(`\n<b>${esc(lastSeries)}</b> ${ownedBySeries.get(lastSeries) ?? 0}/${catalogueBySeries.get(lastSeries) ?? 0}`);
    }
    const rarity = RARITY_BY_KEY[entry.character.rarity];
    const spareHint = entry.copies > 1 ? ` · 💸${entry.copies - 1} spare` : '';
    lines.push(
      `◈ <code>${entry.firstCardId}</code> ${entry.character.art} ${esc(entry.character.name)} ${rarity?.emoji ?? ''} ×${entry.copies}${spareHint}`,
    );
  }
  text += `\n${lines.join('\n')}\n\n<b>Page:</b> ${safePage + 1}/${pages}${filter !== 'all' ? ` · filter: ${esc(filter)}` : ''}`;
  return { text, keyboard: collectionKeyboard(safePage, pages, filter), totalCopies };
}

export async function renderMarketPanel() {
  const listings = await store.listListings(8);
  const rows = [];
  if (listings.length === 0) {
    return {
      text: `<blockquote><b>🏷️ Market</b></blockquote>\n<i>No listings right now. List one with <code>/sellcard &lt;card id&gt; &lt;price&gt;</code>.</i>`,
      keyboard: backKeyboard('nav:home'),
    };
  }
  const lines = [`<blockquote><b>🏷️ Market</b></blockquote>`];
  for (const listing of listings) {
    const card = await store.getCard(listing.cardId);
    const character = card ? await store.getCharacter(card.characterId) : null;
    const seller = await store.getUser(listing.sellerId);
    lines.push(
      `#${listing.id} · ${character ? `${character.art} <b>${esc(character.name)}</b> ${rarityLabel(character.rarity)}` : '?'} — <b>${formatCoins(listing.price)}🪙</b>${seller ? ` · ${mention(seller)}` : ''}`,
    );
    rows.push([{ text: `🛒 Buy #${listing.id} · ${formatCoins(listing.price)}`, callback_data: `mkt:buy:${listing.id}`, style: 'success' }]);
  }
  rows.push([{ text: '🏠 Home', callback_data: 'nav:home' }]);
  return { text: lines.join('\n'), keyboard: { inline_keyboard: rows } };
}

export async function renderAuctionsPanel() {
  const auctions = await store.listOpenAuctions(8);
  const rows = [];
  if (auctions.length === 0) {
    return {
      text: `<blockquote><b>🔨 Auctions</b></blockquote>\n<i>No live auctions. Start one with <code>/auction &lt;card id&gt; &lt;start price&gt;</code>.</i>`,
      keyboard: backKeyboard('nav:home'),
    };
  }
  const t = now();
  const lines = [`<blockquote><b>🔨 Live auctions</b></blockquote>`];
  for (const auction of auctions) {
    const card = await store.getCard(auction.cardId);
    const character = card ? await store.getCharacter(card.characterId) : null;
    const next = minBid(auction.currentBid, auction.startPrice);
    lines.push(
      `#${auction.id} · ${character ? `${character.art} <b>${esc(character.name)}</b>` : '?'} — ${auction.currentBid > 0 ? `top bid <b>${formatCoins(auction.currentBid)}🪙</b>` : `starts <b>${formatCoins(auction.startPrice)}🪙</b>`} · ends in ${formatDuration(Math.max(0, auction.endsAt - t))}`,
    );
    rows.push([
      { text: `🔨 Bid ${formatCoins(next)}`, callback_data: `auc:bid:${auction.id}:${next}`, style: 'success' },
      { text: '✏️ Custom', callback_data: `auc:custom:${auction.id}` },
    ]);
  }
  rows.push([{ text: '🏠 Home', callback_data: 'nav:home' }]);
  return { text: lines.join('\n'), keyboard: { inline_keyboard: rows } };
}

async function ownerStats() {
  const t = now();
  const [users, groups, characters, cards, premium] = await Promise.all([
    store.countUsers(), store.listGroups().then((g) => g.length),
    store.countCharacters(), store.countCards(), store.premiumCount(t),
  ]);
  const eventMult = Math.min(10, Math.max(1, Number((await store.metaGet('event_mult').catch(() => null)) ?? '1') || 1));
  const backupOn = (await store.metaGet('backup_enabled').catch(() => null)) !== '0';
  const backupLast = Number((await store.metaGet('backup_lastrun').catch(() => null)) ?? '0') || 0;
  const openAuctions = (await store.listOpenAuctions(1000).catch(() => [])).length;
  return { users, groups, characters, cards, premium, eventMult, backupOn, backupLast, openAuctions };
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
    heading(2, '🕹️ Owner panel — Summon Bot'),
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
  const lines = [
    '<blockquote><b>🛍️ Market — gear shop</b></blockquote>',
    premium ? '👑 Premium: <b>all items free</b> · expire in 24h' : 'Items expire 24h after purchase. Premium members pay nothing.',
    '',
  ];
  const rows = [];
  for (const item of MARKET_ITEMS) {
    const have = owned.get(item.key) ?? 0;
    lines.push(`${item.name} <b>${premium ? 'FREE' : formatCoins(item.cost) + '🪙'}</b> · uses ×${item.uses} · owned ${have}/${item.max}\n<i>${item.desc}</i>`);
    rows.push([{
      text: `${item.name.split(' ').slice(1).join(' ') || item.name} · ${premium ? 'FREE' : formatCoins(item.cost)}`,
      callback_data: `mkt:gear:${item.key}`,
      style: 'success',
    }]);
  }
  rows.push([{ text: '🎒 My inventory', callback_data: 'mkt:inv' }, { text: '🏷️ Player listings', callback_data: 'nav:plist' }]);
  rows.push([{ text: '🏠 Home', callback_data: 'nav:home' }]);
  return { text: lines.join('\n'), keyboard: { inline_keyboard: rows } };
}

/** Fiona inventory panel for /inv. */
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
  const lines = ['<blockquote><b>🎒 Inventory</b></blockquote>'];
  if (grouped.size === 0) {
    lines.push('<i>Empty — gear up in /market.</i>');
  }
  for (const item of MARKET_ITEMS) {
    const g = grouped.get(item.key);
    if (!g) continue;
    const hours = Math.max(0, Math.floor((g.expires - t) / 3600));
    lines.push(`${item.name} — <b>×${g.uses}</b> use(s) · ${hours}h left`);
  }
  lines.push('', premium ? '👑 Premium active — shop items are free for you.' : '<i>Premium members pay 0 coins in the market.</i>');
  return {
    text: lines.join('\n'),
    keyboard: { inline_keyboard: [[
      { text: '🛍️ Market', callback_data: 'mkt:back' },
      { text: '💰 Wallet', callback_data: 'nav:wallet' },
    ]] },
  };
}

/** Shared Fiona spin logic for /spin and the wallet button. */
export async function performSpin(user) {
  const result = await markSpin(store, user, now());
  if (result.status === 'wait') {
    return { wait: true, waitSeconds: result.waitSeconds, text: `🎲 Spin is ready in <b>${formatDuration(result.waitSeconds)}</b>.` };
  }
  const fresh = (await store.getUser(user.id)) ?? user;
  const wheel = [50, 100, 250, 500, 1000, 2500]
    .map((v) => (v === result.baseReward ? `👉 <b>${formatCoins(v)}</b> 👈` : formatCoins(v)))
    .join(' · ');
  return {
    wait: false,
    text: `🎲 <b>Today's spin</b>\n${wheel}\n\n+<b>${formatCoins(result.reward)}🪙</b>${result.reward !== result.baseReward ? ' (👑 premium boost)' : ''} · Balance ${formatCoins(fresh.balance)}`,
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
  const filled = pages ? Math.round(((p + 1) / pages) * 10) : 0;
  const bar = '█'.repeat(filled) + '░'.repeat(Math.max(0, 10 - filled));
  const lines = [
    '<blockquote><b>🔎 Catalogue search</b></blockquote>',
    `<b>${results.length}</b> match(es) for “${esc(String(query).slice(0, 60))}”`,
    `<code>${bar}</code> Page <b>${p + 1}/${pages}</b>`,
    '',
  ];
  if (slice.length === 0) lines.push('<i>No characters match that search.</i>');
  slice.forEach((ch, i) => {
    const n = owned.get(ch.id) ?? 0;
    lines.push(`<code>${String(p * perPage + i + 1).padStart(2, '0')}.</code> ${ch.art} <b>${esc(ch.name)}</b> · ${esc(ch.series)} · ${rarityLabel(ch.rarity)} · <code>#${ch.id}</code>${n ? ` · 🎴×${n} yours` : ''}`);
  });
  const enc = encodeURIComponent(String(query).slice(0, 40));
  const rows = [];
  const nav = [];
  if (p > 0) nav.push({ text: '⬅️ Prev', callback_data: `sips:p:${p - 1}:${enc}` });
  if (p < pages - 1) nav.push({ text: 'Next ➡️', callback_data: `sips:p:${p + 1}:${enc}`, style: 'primary' });
  if (nav.length) rows.push(nav);
  rows.push([{ text: '🏠 Home', callback_data: 'nav:home' }]);
  return { text: lines.join('\n'), keyboard: { inline_keyboard: rows } };
}

/** Fiona /rdelete backend: delete every character of a rarity (cards cascade in the store). */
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
