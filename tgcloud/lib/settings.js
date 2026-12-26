// settings.js — one registry for every runtime setting the owner can change.
//
// These values live in the DB `meta` table (there are no env vars on
// Telegram Serverless). Before this module each setting had its own command;
// now the owner can open /settings, tap a setting, and type its value — or
// type `/set <key> <value>` in one go. Each setting keeps the same rules the
// old command enforced.
import { metaInvalidate, getOwnerId } from './config.js';

export const SECRET_MASK = '••••••';

/**
 * kind: 'int' (whole number), 'url' (http/https link), 'text', 'secret' (stored,
 * never shown back). `clearable: false` means the value must always be set.
 */
export const SETTINGS = [
  { key: 'owner_id', label: 'Owner Telegram ID', icon: '👑', kind: 'int', min: 1, clearable: false,
    hint: 'numeric Telegram user id of the bot owner' },
  { key: 'log_channel_id', label: 'Audit log channel', icon: '📜', kind: 'int', negative: true,
    hint: 'channel or group id (e.g. -1001234567890)' },
  { key: 'support_url', label: 'Support link', icon: '🆘', kind: 'url', hint: 'https://… link shown on the home panel' },
  { key: 'updates_url', label: 'Updates channel', icon: '📣', kind: 'url', hint: 'https://… link shown as the Updates button on /start' },
  { key: 'webapp_url', label: 'Mini App URL', icon: '🌐', kind: 'url', hint: 'https://… Mini App address' },
  { key: 'claim_group', label: 'Claim group', icon: '🎁', kind: 'int', negative: true,
    hint: 'chat id where /hclaim is allowed' },
  { key: 'event_mult', label: 'Event multiplier', icon: '🎉', kind: 'int', min: 1, max: 10,
    hint: '1–10 (1 or clear = no event)' },
  { key: 'ai:url', label: 'AI endpoint', icon: '🤖', kind: 'url', hint: 'https://… chat-completions endpoint' },
  { key: 'ai:model', label: 'AI model', icon: '🧠', kind: 'text', hint: 'model name, e.g. gpt-4o-mini' },
  { key: 'ai:key', label: 'AI API key', icon: '🔑', kind: 'secret', hint: 'API key — stored, never shown back' },
  { key: 'imgbb:keys', label: 'ImgBB API keys', icon: '🖼️', kind: 'secret',
    hint: 'comma-separated ImgBB keys, e.g. key1,key2 — stored, never shown back' },
  { key: 'endtrz:key', label: 'Endtrz API key', icon: '🎞️', kind: 'secret', hint: 'Endtrz file-host key — stored, never shown back' },
];

export const SETTING_BY_KEY = Object.fromEntries(SETTINGS.map((s) => [s.key, s]));

const CLEAR_WORDS = new Set(['clear', 'off', 'none', 'unset', '-']);
const MAX_TEXT = 300;

/**
 * Validate a raw typed value for a setting.
 * Returns { ok: true, value } where value is the string to store ('' = clear),
 * or { ok: false, error } with a message the owner can act on.
 */
export function parseSettingValue(setting, raw) {
  const text = String(raw ?? '').trim();
  if (CLEAR_WORDS.has(text.toLowerCase())) {
    if (setting.clearable === false) return { ok: false, error: `${setting.label} can't be cleared — send a new value.` };
    return { ok: true, value: '' };
  }
  if (!text) return { ok: false, error: 'Send a value (or `clear` to remove it).' };
  if (text.length > MAX_TEXT) return { ok: false, error: `That is too long (max ${MAX_TEXT} characters).` };

  if (setting.kind === 'int') {
    const n = Number(text);
    if (!Number.isInteger(n)) return { ok: false, error: `${setting.label} must be a whole number.` };
    if (!setting.negative && n < 0) return { ok: false, error: `${setting.label} can't be negative.` };
    if (setting.min !== undefined && n < setting.min) return { ok: false, error: `${setting.label} must be at least ${setting.min}.` };
    if (setting.max !== undefined && n > setting.max) return { ok: false, error: `${setting.label} must be at most ${setting.max}.` };
    if (setting.key === 'event_mult' && n === 1) return { ok: true, value: '' };
    return { ok: true, value: String(n) };
  }
  if (setting.kind === 'url') {
    if (!/^https?:\/\/\S+$/i.test(text)) return { ok: false, error: `${setting.label} must start with https://` };
    return { ok: true, value: text.replace(/\/$/, '') };
  }
  return { ok: true, value: text };
}

/**
 * Read every setting with its current display value.
 * Secrets are reported as set/unset only; owner_id falls back to the built-in default.
 */
export async function readSettings(store) {
  const rows = [];
  for (const setting of SETTINGS) {
    const raw = (await store.metaGet(setting.key).catch(() => null)) ?? '';
    let value = String(raw).trim();
    let source = value ? 'set' : 'unset';
    if (setting.key === 'owner_id') {
      const effective = await getOwnerId(store);
      if (effective) {
        value = String(effective);
        source = value === String(raw).trim() ? 'set' : 'default';
      }
    }
    if (setting.kind === 'secret' && value) value = SECRET_MASK;
    rows.push({ ...setting, value, source, isSet: Boolean(value) });
  }
  return rows;
}

/**
 * Save one setting. Returns { ok, message } for the owner.
 */
export async function saveSetting(store, key, raw) {
  const setting = SETTING_BY_KEY[key];
  if (!setting) return { ok: false, message: `Unknown setting <code>${key}</code>.` };
  const parsed = parseSettingValue(setting, raw);
  if (!parsed.ok) return { ok: false, message: parsed.error };
  await store.metaSet(setting.key, parsed.value);
  metaInvalidate(setting.key);
  const shown = setting.kind === 'secret' ? (parsed.value ? 'updated (hidden)' : 'cleared') : (parsed.value || 'cleared');
  return { ok: true, message: `✅ ${setting.label}: <b>${escapeHtml(shown)}</b>`, value: parsed.value };
}

function escapeHtml(text) {
  return String(text).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}
