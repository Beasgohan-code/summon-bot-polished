// Rich panel builders, part 2 — collection, market, auctions, gear, inventory,
// catalogue search, shop and the command index. Same heading + table rhythm as
// the panels in ui.js; kept in their own module so each file stays small and
// easy to read.
import {
  bulletList, cardHeading, mdEscape, quote, section, sparkBar, statTable,
  table as richTable,
} from './rich.js';
import { formatCoins, formatDuration } from './game.js';

const mde = mdEscape;

/** /collection — album grouped by series, with per-series progress. */
export function collectionRich({ ownerName, totalCopies, entries, page, pages, filter, seriesProgress }) {
  const lines = [
    cardHeading(`${mde(ownerName || 'Collector')}'s Collection`, '🎴'),
    statTable([
      ['🃏 Total cards', totalCopies],
      ['✨ Unique', entries.length],
      ['📄 Page', `${page + 1}/${Math.max(1, pages)}`],
      ['🎯 Filter', filter && filter !== 'all' ? mde(filter) : 'all rarities'],
    ]),
  ];
  if (!entries.length) {
    lines.push('', quote('No cards yet — chat in a group until one spawns, then type its name!'));
    return lines.join('\n');
  }
  if (seriesProgress?.length) {
    lines.push('', section('Series progress', '🗂️'));
    lines.push(richTable(
      ['Series', 'Progress'],
      seriesProgress.map((s) => [mde(s.series), `${sparkBar(s.owned, s.total, 8)} ${s.owned}/${s.total}`]),
    ));
  }
  lines.push('', section('Cards on this page', '🎴'));
  lines.push(bulletList(entries.map((e) => {
    const spare = e.copies > 1 ? ` · 💸 ${e.copies - 1} spare` : '';
    return `\`${e.firstCardId}\` ${e.art} **${mde(e.name)}** · ${mde(e.series)} · ${e.rarityEmoji} ${mde(e.rarityLabel)} ×${e.copies}${spare}`;
  })));
  return lines.join('\n');
}

/** /marketlist — player listings. */
export function marketRich(listings) {
  const lines = [cardHeading('Player market', '🏷️')];
  if (!listings.length) {
    lines.push(quote('No listings right now. List one with `/sellcard <card id> <price>`.'));
    return lines.join('\n');
  }
  lines.push(richTable(
    ['#', 'Character', 'Rarity', 'Price'],
    listings.map((l) => [
      `#${l.id}`,
      `${l.art} ${mde(l.name)}`,
      `${l.rarityEmoji} ${mde(l.rarityLabel)}`,
      `${formatCoins(l.price)}🪙`,
    ]),
  ));
  lines.push('', quote('Tap a Buy button below — purchases are escrowed and instant.'));
  return lines.join('\n');
}

/** /auction — live auctions. */
/**
 * Fiona's "Live auctions" card: one quote with an entry per auction and
 * her closing line.
 */
export function auctionsRich(auctions) {
  const lines = [cardHeading('Live auctions', '🏺')];
  if (!auctions.length) {
    lines.push('📭 No live auctions right now. List one with `/auction <card id> <start price>`.');
    return lines.join('\n');
  }
  const entries = auctions.map((a) => (
    `${a.leading ? '👑' : '🔨'} \`#${a.id}\` · **${mde(a.name)}**\n`
    + `   Bid \`${formatCoins(a.currentBid)}\` 🪙 · ⏳ ${formatDuration(a.left)}`
  ));
  lines.push('> ' + entries.join('\n> \n'));
  lines.push('', 'Tap a button to open an auction, or bid with `/bid <auction id> <amount>`.');
  return lines.join('\n');
}

/** /market — gear shop. */
export function gearRich({ items, premium }) {
  const lines = [
    cardHeading('Market', '🛍️'),
    quote(premium ? '👑 Premium: **all items free** · expire in 24h' : 'Items expire 24h after purchase. Premium members pay nothing.'),
    '',
    richTable(
      ['Item', 'Price', 'Uses', 'Owned'],
      items.map((i) => [
        `${i.emoji} ${mde(i.name)}`,
        premium ? 'FREE' : `${formatCoins(i.cost)}🪙`,
        `×${i.uses}`,
        `${i.owned}/${i.max}`,
      ]),
    ),
    '',
    section('What they do', '✨'),
    bulletList(items.map((i) => `**${mde(i.name)}** — ${mde(i.desc)}`)),
  ];
  return lines.join('\n');
}

/** /inv — Fiona's inventory card: Premium, Harem totals, then the BAG with each item's description. */
export function inventoryRich({ rows, premium, unique = 0, copies = 0 }) {
  const lines = [
    cardHeading('YOUR INVENTORY', '🎒'),
    '',
    premium ? '👑 **Premium:** `Active`' : '⭐ **Premium:** `Not active` (see `/buypremium`)',
    `🎴 **Harem:** \`${Number(unique).toLocaleString('en-US')}\` unique / \`${Number(copies).toLocaleString('en-US')}\` copies`,
    '',
    section('BAG', '🎒'),
  ];
  if (!rows.length) {
    lines.push('', '_Your backpack is empty. Buy items from /market!_');
  } else {
    for (const r of rows) {
      lines.push('', `${mde(r.label ?? `${r.emoji} ${r.name}`)} **×${r.uses}** (⌛ ${r.hours}h left)`);
      if (r.desc) lines.push(quote(mde(r.desc)));
    }
  }
  lines.push('', '💡 _/bomb · /skipticket · /steal — replies or @username also work_');
  return lines.join('\n');
}

/** /sips — paginated catalogue search. */
export function sipsRich({ query, results, slice, page, pages, owned, offset }) {
  const lines = [
    cardHeading('Search', '🔍'),
    quote(`**${results}** match(es) for “${mde(String(query).slice(0, 60))}”`),
    `${sparkBar(page + 1, Math.max(1, pages), 10)} ${page + 1}/${pages}`,
  ];
  if (!slice.length) {
    lines.push('', quote('No characters match that search.'));
    return lines.join('\n');
  }
  lines.push('', richTable(
    ['#', 'Character', 'Series', 'Rarity', 'Yours'],
    slice.map((ch, i) => [
      String(offset + i + 1).padStart(2, '0'),
      `${ch.art} ${mde(ch.name)}`,
      mde(ch.series),
      `${ch.rarityEmoji} ${mde(ch.rarityLabel)}`,
      owned ? `×${owned}` : '—',
    ]),
  ));
  return lines.join('\n');
}

/** /shop — rarity storefront. */
export function shopRich({ balance, premium, rarities }) {
  return [
    cardHeading('Shop', '🛍️'),
    statTable([
      ['🪙 Balance', formatCoins(balance)],
      ['👑 Premium', premium ? '−10% applied' : 'none — /premium'],
    ]),
    '',
    richTable(
      ['Rarity', 'Price', 'Was'],
      rarities.map((r) => [
        `${r.emoji} ${mde(r.label)}`,
        `${formatCoins(r.price)}🪙`,
        r.price !== r.basePrice ? `${formatCoins(r.basePrice)}🪙` : '—',
      ]),
    ),
    '',
    quote('Pick a rarity below — you receive a random character of it, instantly. Event rarities only spawn in chat.'),
  ].join('\n');
}

/** /commands — the full command index, grouped. */
export function commandsRich(groups) {
  const lines = [cardHeading('All commands', '📖')];
  for (const g of groups) {
    lines.push('', section(g.title, g.emoji));
    lines.push(bulletList(g.items.map(([cmd, desc]) => `\`/${cmd}\` — ${mde(desc)}`)));
  }
  return lines.join('\n');
}
