// Premium (custom) emoji with automatic normal-emoji fallback.
//
// Telegram rule (Bot API 9.4+): a bot may use premium custom emoji in
// private/group/supergroup chats when the BOT OWNER has Telegram Premium.
// In message text the markup is <tg-emoji emoji-id="ID">fallback</tg-emoji>;
// on inline buttons it is the separate `icon_custom_emoji_id` field.
//
// Failure mode that matters: an invalid/fake emoji id fails the WHOLE send
// (CUSTOM_EMOJI_ID_INVALID) — it does not silently fall back. So:
//   1. ids are owner-configured (meta table, /setemoji) and digit-validated;
//   2. every send that includes them is retried once with tags stripped
//      (handled in core.js `sendTextSafe`);
//   3. after one failure the ids are ignored for the rest of this run.
//
// Keys are semantic names (CROWN_OWNER, GRID, DICE_LUCK, ...) so swapping
// packs later is a config change, not a code change.
//
// Fiona parity: the ids are NOT owner-supplied — the reference bot ships a
// fixed registry of 175 icons (lib/premiumEmoji.js). The owner may override
// any of them with `/setemoji`, and clearing an override removes the icon
// instead of falling back to the built-in one.
import { metaCached, metaInvalidate } from './config.js';
import { premiumId } from './premiumEmoji.js';

let disabled = false;
const idCache = new Map();

export function emojiDisabled() { return disabled; }
export function disableEmoji() { disabled = true; }
export function resetEmoji() { disabled = false; idCache.clear(); }

/**
 * The custom emoji id for a semantic key.
 *
 * An owner override wins; without one the built-in registry id is used; an
 * override that was explicitly cleared ('') means "no icon at all".
 */
export async function emojiId(store, key) {
  if (disabled) return '';
  const hit = idCache.get(key);
  if (hit && Date.now() - hit.at < 60_000) return hit.value;
  const raw = await metaCached(store, `emoji:${key}`);
  let value;
  if (raw === null || raw === undefined) value = premiumId(key);
  else value = /^\d{5,}$/.test(String(raw).trim()) ? String(raw).trim() : '';
  idCache.set(key, { value, at: Date.now() });
  return value;
}

/**
 * Every owner override, keyed by semantic name.
 * Only the keys the owner actually set are returned — the built-in registry
 * is consulted directly by the button builder.
 */
export async function emojiOverrides(store) {
  const rows = await store.metaList('emoji:').catch(() => []);
  const map = {};
  for (const row of rows ?? []) {
    const key = String(row.key ?? '').slice('emoji:'.length);
    const value = String(row.value ?? '').trim();
    if (key) map[key] = /^\d{5,}$/.test(value) ? value : '';
  }
  return map;
}

export async function setEmojiId(store, key, id) {
  const cleanKey = String(key).trim().toUpperCase().replace(/[^A-Z0-9_]/g, '_');
  if (!/^[A-Z0-9_]{1,32}$/.test(cleanKey)) return false;
  if (!/^\d{5,}$/.test(String(id).trim())) return false;
  await store.metaSet(`emoji:${cleanKey}`, String(id).trim());
  idCache.delete(cleanKey);
  metaInvalidate(`emoji:${cleanKey}`);
  return true;
}

export async function deleteEmojiId(store, key) {
  const cleanKey = String(key).trim().toUpperCase().replace(/[^A-Z0-9_]/g, '_');
  await store.metaSet(`emoji:${cleanKey}`, '');
  idCache.delete(cleanKey);
  metaInvalidate(`emoji:${cleanKey}`);
}

/** `<tg-emoji>` wrap when an id is configured, plain fallback otherwise. */
export function pe(id, fallback) {
  if (!id || disabled) return fallback;
  return `<tg-emoji emoji-id="${id}">${fallback}</tg-emoji>`;
}

/** Strip every <tg-emoji> tag, keeping the inner fallback emoji (retry path). */
export function stripCustomEmoji(html) {
  return String(html).replace(/<tg-emoji[^>]*>([\s\S]*?)<\/tg-emoji>/g, '$1');
}

/** True when a Bot API error looks like a premium-emoji rejection. */
export function isEmojiError(err) {
  const text = `${err?.description ?? ''} ${err?.message ?? ''}`;
  return /CUSTOM_EMOJI|emoji/i.test(text);
}
