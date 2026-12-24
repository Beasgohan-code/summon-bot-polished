// POST /api/memorydeal — deal a Memory Match board (faces stay server-side).
import { EndpointError } from 'sdk';
import { store } from '../lib/store.js';
import { requireUser } from '../lib/endpoint.js';
import { memoryDeal } from '../lib/services.js';

export default async function (input, ctx) {
  const user = await requireUser(ctx);
  const deal = await memoryDeal(store, user.id, Math.floor(Date.now() / 1000));
  if (!deal) throw new EndpointError('Not enough characters for a board yet.', { code: 'EMPTY' });
  return { ok: true, gameId: deal.gameId, pairs: deal.pairs, tiles: deal.tiles };
}
