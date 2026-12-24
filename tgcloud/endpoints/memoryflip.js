// POST /api/memoryflip — { gameId, pos } flips one tile (server tracks pairs).
import { EndpointError } from 'sdk';
import { store } from '../lib/store.js';
import { requireUser } from '../lib/endpoint.js';
import { memoryFlip } from '../lib/services.js';

export default async function (input, ctx) {
  const user = await requireUser(ctx);
  const result = await memoryFlip(
    store, user, String(input?.gameId ?? ''), Number(input?.pos), Math.floor(Date.now() / 1000),
  );
  if (result.status === 'expired' || result.status === 'bad_pos') {
    throw new EndpointError('Game expired — deal a new board.', { code: 'EXPIRED' });
  }
  if (result.status === 'already') return { ok: false, reason: 'already' };
  return {
    ok: true,
    pos: result.pos,
    character: {
      id: result.character.id, name: result.character.name, art: result.character.art,
      photo: result.character.photo, rarity: result.character.rarity, series: result.character.series,
    },
    first: result.first,
    matchedNow: result.matchedNow,
    moves: result.moves,
    pairsLeft: result.pairsLeft,
    complete: result.complete,
    payout: result.payout ?? 0,
    balance: result.balance ?? user.balance,
    capped: result.capped ?? false,
  };
}
