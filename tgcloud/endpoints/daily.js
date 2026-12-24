// POST /api/daily — claim the daily reward (idempotent per cooldown window).
import { EndpointError } from 'sdk';
import { store } from '../lib/store.js';
import { requireUser } from '../lib/endpoint.js';
import { claimDaily, syncAchievements } from '../lib/services.js';

export default async function (input, ctx) {
  const user = await requireUser(ctx);
  const nowSec = Math.floor(Date.now() / 1000);
  const result = await claimDaily(store, user, nowSec);
  if (result.status === 'wait') {
    throw new EndpointError(`Daily ready in ${result.waitSeconds}s.`, { code: 'COOLDOWN' });
  }
  await syncAchievements(store, user, nowSec);
  return { ok: true, payout: result.payout, streak: result.streak, balance: result.balance };
}
