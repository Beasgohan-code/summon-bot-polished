// POST /api/jackpot — Fiona dice jackpot (faces rolled server-side).
import { EndpointError } from 'sdk';
import { store } from '../lib/store.js';
import { requireUser } from '../lib/endpoint.js';
import { rollJackpot } from '../lib/services.js';
import { JACKPOT_MIN_SCORE } from '../lib/game.js';

export default async function (input, ctx) {
  const user = await requireUser(ctx);
  const faces = [0, 0, 0].map(() => 1 + Math.floor(Math.random() * 6));
  const result = await rollJackpot(store, user, faces, Math.floor(Date.now() / 1000));
  if (result.status === 'limit') {
    throw new EndpointError(`Daily limit reached — next plays in ${result.waitSeconds}s.`, { code: 'LIMIT' });
  }
  return {
    ok: true, faces, score: result.score, payout: result.payout, jackpot: result.jackpot,
    playsLeft: result.playsLeft, balance: result.balance, minScore: JACKPOT_MIN_SCORE,
  };
}
