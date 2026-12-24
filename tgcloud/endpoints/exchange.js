// POST /api/exchange — { stars } converts Telegram Stars wallet to coins.
import { EndpointError } from 'sdk';
import { store } from '../lib/store.js';
import { requireUser } from '../lib/endpoint.js';
import { exchangeStars, getStars } from '../lib/services.js';

export default async function (input, ctx) {
  const user = await requireUser(ctx);
  const stars = Math.floor(Number(input?.stars) || 0);
  const result = await exchangeStars(store, user, stars);
  if (result.status === 'min') {
    throw new EndpointError('Minimum exchange is 100 Stars.', { code: 'MIN' });
  }
  if (result.status !== 'ok') {
    throw new EndpointError(`Not enough Stars (you have ${await getStars(store, user.id)}).`, { code: 'POOR' });
  }
  return {
    ok: true, stars, coins: result.coins, balance: result.balance,
    starsBalance: await getStars(store, user.id),
  };
}
