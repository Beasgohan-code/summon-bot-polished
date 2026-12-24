// POST /api/quizanswer — { questionId, optionIndex } scores the pending question.
import { EndpointError } from 'sdk';
import { store } from '../lib/store.js';
import { requireUser } from '../lib/endpoint.js';
import { quizAnswer } from '../lib/services.js';

export default async function (input, ctx) {
  const user = await requireUser(ctx);
  const result = await quizAnswer(
    store, user, String(input?.questionId ?? ''), Number(input?.optionIndex), Math.floor(Date.now() / 1000),
  );
  if (result.status === 'expired') {
    throw new EndpointError('Question expired — deal a new one.', { code: 'EXPIRED' });
  }
  if (result.status === 'wrong') {
    return { ok: true, correct: false, correctName: result.correctName, streak: 0, payout: 0, balance: result.balance };
  }
  return {
    ok: true, correct: true, correctName: result.correctName,
    streak: result.streak, payout: result.payout, balance: result.balance, capped: result.capped,
  };
}
