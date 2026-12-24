// POST /api/level — collector level state; { claim:true } claims the next milestone.
import { store } from '../lib/store.js';
import { requireUser } from '../lib/endpoint.js';
import { claimLevelReward, getStars, levelState } from '../lib/services.js';

export default async function (input, ctx) {
  const user = await requireUser(ctx);
  let milestone = null;
  if (input?.claim) {
    const res = await claimLevelReward(store, user);
    if (res.status === 'ok') {
      milestone = { level: res.level, coins: res.coins, stars: res.stars };
    }
  }
  const fresh = (await store.getUser(user.id)) ?? user;
  const state = await levelState(store, user.id);
  return {
    ok: true,
    milestone,
    balance: fresh.balance,
    stars: await getStars(store, user.id),
    ...state,
  };
}
