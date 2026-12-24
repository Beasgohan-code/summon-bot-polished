// POST /api/weekly — weekly coin payout (premium-boosted).
import { EndpointError } from 'sdk';
import { store } from '../lib/store.js';
import { requireUser } from '../lib/endpoint.js';
import { claimWeekly } from '../lib/services.js';

export default async function (input, ctx) {
  const user = await requireUser(ctx);
  const result = await claimWeekly(store, user, Math.floor(Date.now() / 1000));
  if (result.status === 'wait') {
    throw new EndpointError('Weekly already claimed — next payout lands Monday (UTC).', { code: 'COOLDOWN' });
  }
  return { ok: true, amount: result.amount, balance: result.balance };
}
