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
// Keys are semantic names (crown, gem, dice, ...) so swapping packs later is
// a config change, not a code change.
import { metaCached, metaInvalidate } from './config.js';

let disabled = false;
const idCache = new Map();

export function emojiDisabled() { return disabled; }
export function disableEmoji() { disabled = true; }
export function resetEmoji() { disabled = false; idCache.clear(); }

export async function emojiId(store, key) {
  if (disabled) return '';
  const hit = idCache.get(key);
  if (hit && Date.now() - hit.at < 60_000) return hit.value;
  const raw = ((await metaCached(store, `emoji:${key}`)) ?? '').trim();
  const value = /^\d{5,}$/.test(raw) ? raw : '';
  idCache.set(key, { value, at: Date.now() });
  return value;
}

export async function setEmojiId(store, key, id) {
  const cleanKey = String(key).trim().toLowerCase();
  if (!/^[a-z0-9_-]{1,32}$/.test(cleanKey)) return false;
  if (!/^\d{5,}$/.test(String(id).trim())) return false;
  await store.metaSet(`emoji:${cleanKey}`, String(id).trim());
  idCache.delete(cleanKey);
  metaInvalidate(`emoji:${cleanKey}`);
  return true;
}

export async function deleteEmojiId(store, key) {
  const cleanKey = String(key).trim().toLowerCase();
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
