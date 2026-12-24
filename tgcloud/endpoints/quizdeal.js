// POST /api/quizdeal — Quiz Rush: deal a who-is-this question (answer hidden server-side).
import { EndpointError } from 'sdk';
import { store } from '../lib/store.js';
import { requireUser } from '../lib/endpoint.js';
import { quizDeal } from '../lib/services.js';
import { RARITY_BY_KEY } from '../lib/game.js';

export default async function (input, ctx) {
  const user = await requireUser(ctx);
  const deal = await quizDeal(store, user.id, Math.floor(Date.now() / 1000));
  if (!deal) throw new EndpointError('Not enough characters for a quiz yet.', { code: 'EMPTY' });
  const rarity = RARITY_BY_KEY[deal.character.rarity];
  return {
    ok: true,
    questionId: deal.questionId,
    art: deal.character.art,
    photo: deal.character.photo,
    rarity: deal.character.rarity,
    rarityEmoji: rarity?.emoji ?? '🎴',
    rarityLabel: rarity?.label ?? deal.character.rarity,
    series: deal.character.series,
    options: deal.options,
  };
}
