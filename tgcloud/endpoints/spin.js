// POST /api/spin — Fiona weighted daily spin.
import { EndpointError } from 'sdk';
import { store } from '../lib/store.js';
import { requireUser } from '../lib/endpoint.js';
import { markSpin } from '../lib/services.js';

export default async function (input, ctx) {
  const user = await requireUser(ctx);
  const result = await markSpin(store, user, Math.floor(Date.now() / 1000));
  if (result.status === 'wait') {
    throw new EndpointError(`Spin ready in ${result.waitSeconds}s.`, { code: 'COOLDOWN' });
  }
  return { ok: true, reward: result.reward, baseReward: result.baseReward, balance: result.balance };
}
