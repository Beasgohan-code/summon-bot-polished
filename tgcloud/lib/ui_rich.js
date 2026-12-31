// Rich panel builders, part 2 — collection, market, auctions, gear, inventory,
// catalogue search, shop and the command index. Same heading + table rhythm as
// the panels in ui.js; kept in their own module so each file stays small and
// easy to read.
import {
  bulletList, cardHeading, mdEscape, quote, section, statTable,
  table as richTable,
} from './rich.js';
import { formatCoins, formatDuration } from './game.js';

const mde = mdEscape;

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
/** Fiona /sips: total, then each match as rarity, index, name, anime and ID. */
export function sipsRich({ query, results, slice, offset }) {
  if (!slice.length) return quote(`No characters found matching: ${mde(String(query).slice(0, 60))}`);
  const lines = [`**Total Characters Found:** ${results}`, ''];
  slice.forEach((ch, i) => {
    lines.push(`◈⌠${ch.rarityEmoji}⌡ **${offset + i + 1}** ${mde(ch.name)}`, `Anime: ${mde(ch.series)}`, `ID: ${ch.id}`, '');
  });
  return quote(lines.join('\n').trimEnd());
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
