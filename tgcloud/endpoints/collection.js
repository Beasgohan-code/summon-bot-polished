// POST /api/collection — grouped album entries ({ rarity?, q? } filters).
import { store } from '../lib/store.js';
import { requireUser } from '../lib/endpoint.js';
import { collectionView } from '../lib/services.js';
import { RARITY_BY_KEY, duplicateSellValue } from '../lib/game.js';

export default async function (input, ctx) {
  const user = await requireUser(ctx);
  const rarity = String(input?.rarity ?? '').trim();
  const q = String(input?.q ?? '').trim().toLowerCase();
  const entries = await collectionView(store, user.id);
  const items = entries
    .filter((e) => (!rarity || rarity === 'all' || e.character.rarity === rarity)
      && (!q || e.character.name.toLowerCase().includes(q) || e.character.series.toLowerCase().includes(q)))
    .map((e) => ({
      id: e.character.id,
      spareValue: e.copies > 1 ? duplicateSellValue(e.character.rarity) : 0,
      name: e.character.name, series: e.character.series, rarity: e.character.rarity,
      rarityLabel: RARITY_BY_KEY[e.character.rarity]?.label ?? e.character.rarity,
      rarityEmoji: RARITY_BY_KEY[e.character.rarity]?.emoji ?? '',
      art: e.character.art, photo: e.character.photo,
      copies: e.copies, firstCardId: e.firstCardId,
      favourite: e.firstCardId === user.favCardId,
    }));
  const totalCopies = entries.reduce((sum, e) => sum + e.copies, 0);
  return { balance: user.balance, totalCopies, totalUnique: entries.length, items };
}
