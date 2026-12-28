// ownerAlert.js — Fiona's owner alert: a short DM to the owner when a handler fails.
// Repeats of the same alert key are dropped for 5 minutes, as in Fiona's cooldown.
import { store } from './store.js';
import { getOwnerId } from './config.js';
import { sendRich } from './core.js';
import { cardHeading, quote } from './rich.js';

export const ALERT_COOLDOWN_MS = 300_000;
const cooldowns = new Map();

/** Send the owner an alert card. Returns true when a message was sent. */
export async function notifyOwnerAlert(key, title, detail = '') {
  const owner = Number(await getOwnerId(store).catch(() => 0)) || 0;
  if (owner <= 0) return false;
  const now = Date.now();
  const last = cooldowns.get(key);
  if (last !== undefined && now - last < ALERT_COOLDOWN_MS) return false;
  cooldowns.set(key, now);
  const stamp = new Date(now).toISOString().replace('T', ' ').slice(0, 19) + ' UTC';
  const lines = [String(title || 'Alert').trim()];
  if (detail) lines.push(String(detail).trim().slice(0, 300));
  lines.push(stamp);
  const md = [cardHeading('Summon Bot alert', '🚨'), quote(lines.join('\n'))].join('\n');
  await sendRich(owner, md).catch(() => undefined);
  return true;
}

/** Test hook: clear the cooldown table. */
export function resetOwnerAlerts() { cooldowns.clear(); }
