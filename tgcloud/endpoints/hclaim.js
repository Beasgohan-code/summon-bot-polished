// POST /api/hclaim — Fiona quota free claim (premium draws high rarities).
import { EndpointError } from 'sdk';
import { store } from '../lib/store.js';
import { requireUser } from '../lib/endpoint.js';
import { hclaim, syncAchievements } from '../lib/services.js';

export default async function (input, ctx) {
  const user = await requireUser(ctx);
  const nowSec = Math.floor(Date.now() / 1000);
  const result = await hclaim(store, user, nowSec);
  if (result.status === 'quota') {
    throw new EndpointError(`Daily quota reached — next claim in ${result.waitSeconds}s.`, { code: 'QUOTA' });
  }
  if (result.status !== 'ok') {
    throw new EndpointError('No characters available right now.', { code: 'EMPTY' });
  }
  await syncAchievements(store, user, nowSec);
  return {
    ok: true, quota: result.quota, usedToday: result.usedToday, premium: result.premium,
    character: {
      id: result.character.id, name: result.character.name, art: result.character.art,
      rarity: result.character.rarity, series: result.character.series,
    },
  };
}
