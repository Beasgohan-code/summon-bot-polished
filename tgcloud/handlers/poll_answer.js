// handlers/poll_answer.js — /nguess quiz rewards (claimed exactly once).
import { claimQuiz } from '../lib/services.js';
import { store, prepare, sendTextSafe } from '../lib/core.js';
import { formatCoins } from '../lib/game.js';

export default async function (pollAnswer, ctx) {
  const boot = await prepare(ctx.update, pollAnswer.user, null);
  if (!boot) return;
  const userId = pollAnswer.user?.id;
  if (!userId) return;
  const result = await claimQuiz(
    store, pollAnswer.poll_id, userId, pollAnswer.option_ids?.[0] ?? -1,
    Math.floor(Date.now() / 1000),
  );
  if (result.status === 'ok') {
    await sendTextSafe(userId, `🎉 Correct! +${formatCoins(result.reward)}🪙`).catch(() => undefined);
  }
}
