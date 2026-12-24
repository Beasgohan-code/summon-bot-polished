// POST /api/reel — Lucky Reel slot spin (server-rolled, daily play cap).
import { EndpointError } from 'sdk';
import { store } from '../lib/store.js';
import { requireUser } from '../lib/endpoint.js';
import { reelPlay } from '../lib/services.js';

export default async function (input, ctx) {
  const user = await requireUser(ctx);
  const result = await reelPlay(store, user, Math.floor(Date.now() / 1000));
  if (result.status === 'limit') {
    throw new EndpointError('No spins left today — come back tomorrow!', { code: 'LIMIT' });
  }
  return {
    ok: true,
    symbols: result.symbols.map((s) => ({ key: s.key, label: s.label, emoji: s.emoji })),
    payout: result.payout,
    rawPayout: result.rawPayout,
    playsLeft: result.playsLeft,
    balance: result.balance,
    capped: result.capped,
  };
}
