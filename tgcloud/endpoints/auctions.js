// POST /api/auctions — live auctions with character data.
import { store } from '../lib/store.js';
import { requireUser } from '../lib/endpoint.js';
import { minBid } from '../lib/game.js';

export default async function (input, ctx) {
  const user = await requireUser(ctx);
  const rows = await store.listOpenAuctions(50);
  const items = [];
  for (const auction of rows) {
    const card = await store.getCard(auction.cardId);
    const character = card ? await store.getCharacter(card.characterId) : null;
    if (!character) continue;
    items.push({
      auctionId: auction.id, startPrice: auction.startPrice, currentBid: auction.currentBid,
      endsAt: auction.endsAt, mine: auction.sellerId === user.id,
      winning: auction.bidderId === user.id,
      minNext: minBid(auction.currentBid, auction.startPrice),
      name: character.name, rarity: character.rarity, art: character.art, photo: character.photo,
    });
  }
  return { items };
}
