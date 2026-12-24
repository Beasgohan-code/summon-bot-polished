// Helpers for Mini App endpoints (tgcloud/endpoints/*.js).
// ctx.initData.user is platform-verified by Telegram Serverless — invalid
// signed data never reaches the endpoint (the platform answers 401 itself).
import { EndpointError } from 'sdk';
import { store } from './store.js';
import { ensureUser } from './services.js';
import { ensureSeeded } from './seed.js';
import { nowSec } from './game.js';

export async function requireUser(ctx) {
  const tgUser = ctx?.initData?.user;
  if (!tgUser?.id) throw new EndpointError('Not signed in — open the Mini App inside Telegram.', { code: 'UNAUTHORIZED' });
  await ensureSeeded(store).catch(() => undefined);
  const user = await ensureUser(store, tgUser, nowSec());
  if (user.banned) throw new EndpointError('This account is banned.', { code: 'FORBIDDEN' });
  return user;
}

export function publicCharacter(c) {
  if (!c) return null;
  return {
    id: c.id, name: c.name, series: c.series, rarity: c.rarity,
    art: c.art, photo: c.photo, catchCount: c.catchCount,
  };
}
