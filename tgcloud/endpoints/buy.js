// POST /api/buy — { rarity } buys from the shop; { listingId } buys a market listing.
import { EndpointError } from 'sdk';
import { store } from '../lib/store.js';
import { requireUser } from '../lib/endpoint.js';
import { buyListing, buyShop, syncAchievements } from '../lib/services.js';

export default async function (input, ctx) {
  const user = await requireUser(ctx);
  const nowSec = Math.floor(Date.now() / 1000);
  if (input?.listingId != null) {
    const result = await buyListing(store, user, Number(input.listingId), nowSec);
    if (result.status !== 'ok') {
      throw new EndpointError(`Buy failed (${result.status}).`, { code: result.status.toUpperCase() });
    }
    await syncAchievements(store, result.buyer ?? user, nowSec);
    const fresh = await store.getUser(user.id);
    return { ok: true, price: result.price, balance: fresh?.balance ?? user.balance, characterName: result.characterName };
  }
  const rarity = String(input?.rarity ?? '').trim();
  const result = await buyShop(store, user, rarity, nowSec);
  if (result.status !== 'ok') {
    throw new EndpointError(`Buy failed (${result.status}).`, { code: result.status.toUpperCase() });
  }
  await syncAchievements(store, user, nowSec);
  const fresh = await store.getUser(user.id);
  return {
    ok: true, price: result.price, balance: fresh?.balance ?? user.balance,
    character: { name: result.character.name, art: result.character.art, rarity: result.character.rarity, series: result.character.series },
  };
}
