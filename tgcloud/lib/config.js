// Bot configuration for Telegram Serverless (tgcloud).
//
// Telegram's own serverless runtime has no env-var/secret API for bot code —
// the Bot API token is held by the platform itself. Owner-only settings live
// in the `meta` table instead and are cached briefly per isolate:
//
//   owner_id        numeric Telegram user id of the bot owner. Defaults to
//                   OWNER_ID below; change it with /settings or /setowner.
//   log_channel_id  optional channel/group id for audit logs
//   support_url     optional support link shown on the home panel
//   webapp_url      optional Mini App URL (defaults to the tgcloud static host)

// Default owner. A value saved in the DB (/setowner or /settings) takes precedence.
export const OWNER_ID = 6265999542;

const cache = new Map();
const TTL_MS = 60_000;

export async function metaCached(store, key) {
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < TTL_MS) return hit.value;
  const value = await store.metaGet(key);
  cache.set(key, { value, at: Date.now() });
  return value;
}

export function metaInvalidate(key) {
  cache.delete(key);
}

export async function getOwnerId(store) {
  const fromMeta = await metaCached(store, 'owner_id');
  const parsed = Number(fromMeta ?? '');
  if (Number.isFinite(parsed) && parsed > 0) return Math.floor(parsed);
  return OWNER_ID || 0;
}

export async function isOwner(store, userId) {
  if (!userId) return false;
  const ownerId = await getOwnerId(store);
  return ownerId !== 0 && userId === ownerId;
}

export async function getLogChannelId(store) {
  const raw = await metaCached(store, 'log_channel_id');
  const parsed = Number(raw ?? '');
  return Number.isFinite(parsed) && parsed !== 0 ? Math.floor(parsed) : 0;
}

export async function getSupportUrl(store) {
  return ((await metaCached(store, 'support_url')) ?? '').trim();
}

export async function getUpdatesUrl(store) {
  return ((await metaCached(store, 'updates_url')) ?? '').trim();
}

export async function getWebappUrl(store) {
  const raw = ((await metaCached(store, 'webapp_url')) ?? '').trim();
  return raw.replace(/\/$/, '');
}
