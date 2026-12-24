// POST /api/sell — { cardId } sells ONE spare copy at the unified 10% rate
// (same rule as /sell in the bot chat — last copies are protected).
import { EndpointError } from 'sdk';
import { store } from '../lib/store.js';
import { requireUser } from '../lib/endpoint.js';
import { sellCard } from '../lib/services.js';

export default async function (input, ctx) {
  const user = await requireUser(ctx);
  const cardId = Number(input?.cardId);
  if (!Number.isInteger(cardId) || cardId <= 0) {
    throw new EndpointError('Missing card id.', { code: 'BAD_INPUT' });
  }
  const result = await sellCard(store, user, cardId);
  if (result.status === 'last_copy') {
    throw new EndpointError('Last copy protected — only spare copies can be sold.', { code: 'LAST_COPY' });
  }
  if (result.status === 'locked') {
    throw new EndpointError('That card is locked (listed or in an auction).', { code: 'LOCKED' });
  }
  if (result.status !== 'ok') {
    throw new EndpointError(`Sell failed (${result.status}).`, { code: result.status.toUpperCase() });
  }
  const fresh = await store.getUser(user.id);
  return {
    ok: true,
    amount: result.amount,
    characterName: result.characterName,
    copiesLeft: result.copiesLeft,
    balance: fresh?.balance ?? user.balance,
  };
}
