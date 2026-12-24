// POST /api/market — live player listings with character data.
import { store } from '../lib/store.js';
import { requireUser } from '../lib/endpoint.js';

export default async function (input, ctx) {
  const user = await requireUser(ctx);
  const listings = await store.listListings(50);
  const items = [];
  for (const listing of listings) {
    const card = await store.getCard(listing.cardId);
    const character = card ? await store.getCharacter(card.characterId) : null;
    if (!character) continue;
    items.push({
      listingId: listing.id, price: listing.price,
      name: character.name, series: character.series, rarity: character.rarity,
      art: character.art, photo: character.photo,
      mine: listing.sellerId === user.id,
    });
  }
  return { items };
}
