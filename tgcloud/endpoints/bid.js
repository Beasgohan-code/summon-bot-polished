// POST /api/bid — { auctionId, amount } places an escrowed bid.
import { EndpointError } from 'sdk';
import { store } from '../lib/store.js';
import { requireUser } from '../lib/endpoint.js';
import { placeBid } from '../lib/services.js';

export default async function (input, ctx) {
  const user = await requireUser(ctx);
  const auctionId = Number(input?.auctionId);
  const amount = Number(input?.amount);
  if (!Number.isInteger(auctionId) || !Number.isFinite(amount) || amount <= 0) {
    throw new EndpointError('Invalid bid.', { code: 'BAD_REQUEST' });
  }
  const result = await placeBid(store, user, auctionId, amount, Math.floor(Date.now() / 1000));
  if (result.status !== 'ok') {
    throw new EndpointError(`Bid failed (${result.status}).`, { code: result.status.toUpperCase() });
  }
  const fresh = await store.getUser(user.id);
  return { ok: true, auctionId, amount, balance: fresh?.balance ?? user.balance, endsAt: result.auction.endsAt };
}
