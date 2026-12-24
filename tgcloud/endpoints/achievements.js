// POST /api/achievements — badge list with coin rewards; { key } claims one.
import { EndpointError } from 'sdk';
import { store } from '../lib/store.js';
import { requireUser } from '../lib/endpoint.js';
import { claimAchievementReward, syncAchievements } from '../lib/services.js';
import { ACHIEVEMENTS, ACHIEVEMENT_REWARDS } from '../lib/game.js';

export default async function (input, ctx) {
  const user = await requireUser(ctx);
  const nowSec = Math.floor(Date.now() / 1000);
  await syncAchievements(store, user, nowSec);
  let claimedNow = null;
  if (input?.key) {
    const res = await claimAchievementReward(store, user, String(input.key), nowSec);
    if (res.status !== 'ok') {
      throw new EndpointError(`Cannot claim (${res.status}).`, { code: res.status.toUpperCase() });
    }
    claimedNow = { key: String(input.key), reward: res.reward };
  }
  const have = new Set(await store.achievementsOf(user.id));
  let claimedList = [];
  try { claimedList = JSON.parse((await store.metaGet(`achclaim:${user.id}`)) ?? '[]'); } catch { claimedList = []; }
  const claimedSet = new Set(claimedList);
  const fresh = (await store.getUser(user.id)) ?? user;
  return {
    ok: true,
    balance: fresh.balance,
    claimedNow,
    items: ACHIEVEMENTS.map(([key, label]) => ({
      key, label,
      reward: ACHIEVEMENT_REWARDS[key] ?? 0,
      unlocked: have.has(key),
      claimed: claimedSet.has(key),
    })),
  };
}
