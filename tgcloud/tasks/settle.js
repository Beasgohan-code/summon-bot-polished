// tasks/settle.js — scheduled every 5 minutes (see tgcloud.jsonc):
// settles due auctions with escrow payouts, notifies both sides, purges
// stale FSM states / processed updates. Telegram Serverless has no timers,
// so schedules (not setTimeout) are the correct primitive.
import { settleDueAuctions } from '../lib/services.js';
import { store, sendRich } from '../lib/core.js';
import { auctionSettledRich } from '../lib/ui.js';

export default async function () {
  const nowSec = Math.floor(Date.now() / 1000);
  const settled = await settleDueAuctions(store, nowSec);
  for (const s of settled) {
    const name = s.characterName;
    if (s.winnerId) {
      const body = auctionSettledRich('won', { code: s.auctionId, name, price: s.price });
      await sendRich(s.winnerId, body).catch(() => undefined);
      const seller = auctionSettledRich('sold', { code: s.auctionId, name, price: s.price });
      await sendRich(s.sellerId, seller).catch(() => undefined);
    } else {
      await sendRich(s.sellerId, auctionSettledRich('closed', { code: s.auctionId, name })).catch(() => undefined);
    }
  }
  await store.purgeStaleStates(nowSec).catch(() => undefined);
  return { settled: settled.length };
}
