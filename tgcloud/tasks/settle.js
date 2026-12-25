// tasks/settle.js — scheduled every 5 minutes (see tgcloud.jsonc):
// settles due auctions with escrow payouts, notifies both sides, purges
// stale FSM states / processed updates. Telegram Serverless has no timers,
// so schedules (not setTimeout) are the correct primitive.
import { settleDueAuctions } from '../lib/services.js';
import { store, sendTextSafe } from '../lib/core.js';
import { formatCoins } from '../lib/game.js';
import { esc } from '../lib/ui.js';
import db, { sql } from 'sdk/db';

export default async function () {
  const nowSec = Math.floor(Date.now() / 1000);
  const settled = await settleDueAuctions(store, nowSec);
  for (const s of settled) {
    if (s.winnerId) {
      await sendTextSafe(s.winnerId, `🔨 You won auction #${s.auctionId} for <b>${esc(s.characterName)}</b> — ${formatCoins(s.price)}🪙. Card delivered to your /collection!`).catch(() => undefined);
      await sendTextSafe(s.sellerId, `🔨 Auction #${s.auctionId} settled: <b>${esc(s.characterName)}</b> sold for ${formatCoins(s.price)}🪙. Coins credited!`).catch(() => undefined);
    } else {
      await sendTextSafe(s.sellerId, `🔨 Auction #${s.auctionId} ended with no bids — <b>${esc(s.characterName)}</b> back in your /collection.`).catch(() => undefined);
    }
  }
  await store.purgeStaleStates(nowSec).catch(() => undefined);
  // Waifu plugin hygiene: drop expired social invitations and abandoned
  // WordSeek boards so a stale puzzle can't swallow a later group message.
  await db.run(sql`DELETE FROM fun_requests WHERE expires_at <= ${nowSec}`).catch(() => undefined);
  await db.run(sql`DELETE FROM wordseek_games WHERE status != 'active' OR last_activity <= ${nowSec - 3600}`).catch(() => undefined);
  return { settled: settled.length };
}
