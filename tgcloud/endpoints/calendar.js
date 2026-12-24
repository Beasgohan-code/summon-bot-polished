// POST /api/calendar — daily reward ladder state; { claim:true } claims today.
import { store } from '../lib/store.js';
import { requireUser } from '../lib/endpoint.js';
import { calendarClaim, calendarState } from '../lib/services.js';

export default async function (input, ctx) {
  const user = await requireUser(ctx);
  const nowSec = Math.floor(Date.now() / 1000);
  let amount = 0;
  let already = false;
  if (input?.claim) {
    const res = await calendarClaim(store, user, nowSec);
    if (res.status === 'already') already = true;
    else amount = res.amount;
  }
  const fresh = (await store.getUser(user.id)) ?? user;
  const state = await calendarState(store, user.id, nowSec);
  return { ok: true, amount, already, balance: fresh.balance, ...state };
}
