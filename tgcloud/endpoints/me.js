// POST /api/me — profile + wallet summary for the Mini App home tab.
import { store } from '../lib/store.js';
import { requireUser, publicCharacter } from '../lib/endpoint.js';
import { collectionValue } from '../lib/services.js';
import { premiumActive } from '../lib/game.js';

export default async function (input, ctx) {
  const user = await requireUser(ctx);
  const cards = await store.cardsByUser(user.id);
  const unique = new Set(cards.map((c) => c.characterId)).size;
  let favourite = null;
  if (user.favCardId) {
    const card = await store.getCard(user.favCardId);
    if (card && card.userId === user.id) {
      favourite = publicCharacter(await store.getCharacter(card.characterId));
    }
  }
  const premium = premiumActive(user.premiumUntil, Math.floor(Date.now() / 1000));
  return {
    id: user.id, firstName: user.firstName, username: user.username,
    balance: user.balance, streak: user.streak, bestStreak: user.bestStreak,
    claims: user.claims, lastDaily: user.lastDaily, premium, premiumTier: user.premiumTier || null,
    premiumUntil: user.premiumUntil || null,
    cards: cards.length, unique,
    collectionValue: await collectionValue(store, user.id),
    favourite,
  };
}
