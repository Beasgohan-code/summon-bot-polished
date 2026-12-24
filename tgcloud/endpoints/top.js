// POST /api/top — richest collectors (Mini App top tab).
import { store } from '../lib/store.js';
import { requireUser } from '../lib/endpoint.js';

export default async function (input, ctx) {
  await requireUser(ctx);
  const rich = await store.topUsers('balance', 10);
  return {
    items: rich.map((u) => ({ id: u.id, name: u.firstName || 'collector', balance: u.balance, claims: u.claims })),
  };
}
