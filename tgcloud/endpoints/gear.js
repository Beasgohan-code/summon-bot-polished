// Gear shop: GET state (items + inventory + stars wallet); POST { item } buys.
import { EndpointError } from 'sdk';
import { store } from '../lib/store.js';
import { requireUser } from '../lib/endpoint.js';
import { buyItem, getInventory, getStars } from '../lib/services.js';
import { EXCHANGE_MIN_STARS, EXCHANGE_RATE, MARKET_ITEMS, premiumActive } from '../lib/game.js';

async function gearState(user) {
  const nowSec = Math.floor(Date.now() / 1000);
  const premium = premiumActive(user.premiumUntil, nowSec);
  const inv = await getInventory(store, user.id, nowSec);
  const owned = new Map();
  for (const row of inv) {
    const cur = owned.get(row.item) ?? { uses: 0, expires: 0 };
    cur.uses += row.uses;
    cur.expires = Math.max(cur.expires, row.expires);
    owned.set(row.item, cur);
  }
  return {
    balance: user.balance,
    premium,
    stars: await getStars(store, user.id),
    exchangeRate: EXCHANGE_RATE,
    exchangeMin: EXCHANGE_MIN_STARS,
    items: MARKET_ITEMS.map((it) => ({
      key: it.key, name: it.name, desc: it.desc, uses: it.uses, max: it.max,
      cost: premium ? 0 : it.cost,
      owned: owned.get(it.key)?.uses ?? 0,
      expires: owned.get(it.key)?.expires ?? 0,
    })),
  };
}

export default async function (input, ctx) {
  const user = await requireUser(ctx);
  if (input?.item) {
    const result = await buyItem(store, user, String(input.item), Math.floor(Date.now() / 1000));
    if (result.status !== 'ok') {
      throw new EndpointError(`Buy failed (${result.status}).`, { code: result.status.toUpperCase() });
    }
    const fresh = (await store.getUser(user.id)) ?? user;
    return { ok: true, cost: result.cost, ...(await gearState(fresh)) };
  }
  return gearState(user);
}
