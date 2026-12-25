// Fun plugin — port of Fiona / Waifu's `plugins/fun`: consent-first hug/kiss/
// cuddle invitations, lighthearted group reactions, SFW image categories and
// the playful couple-of-the-day cards.
import { fetch } from 'sdk';
import db, { sql } from 'sdk/db';
import { eyebrow } from './rich.js';

export const REQUESTED_ACTIONS = {
  hug: { emoji: '🤗', requestText: 'give you a hug', acceptedText: 'accepted the hug' },
  kiss: { emoji: '💞', requestText: 'give you a kiss', acceptedText: 'accepted the kiss' },
  cuddle: { emoji: '🥰', requestText: 'cuddle with you', acceptedText: 'accepted the cuddle' },
};

export const DIRECT_ACTIONS = {
  pat: { emoji: '🤗', verb: 'gave a warm pat to' },
  highfive: { emoji: '🙌', verb: 'high-fived' },
  slap: { emoji: '👋', verb: 'playfully slapped' },
  bonk: { emoji: '🔨', verb: 'playfully bonked' },
  kickk: { emoji: '🦵', verb: 'playfully kicked' },
  poke: { emoji: '👉', verb: 'playfully poked' },
  wave: { emoji: '👋', verb: 'waved hello to' },
};

// Public reaction image links used by Nobara; unavailable media falls back to text.
export const REACTION_IMAGES = {
  pat: ['https://telegra.ph/file/c7bdefb24ec556e62313b.jpg', 'https://telegra.ph/file/115aabb36802273b61452.jpg'],
  slap: ['https://telegra.ph/file/b36d571ffa6429dbca442.jpg', 'https://telegra.ph/file/2429404d2fc99bb806916.jpg'],
};

// Nobara's SFW category commands. /kill and /waifu already belong to Summon.
export const IMAGE_CATEGORIES = {
  waifus: 'waifu', neko: 'neko', shinobu: 'shinobu', megumin: 'megumin',
  bully: 'bully', cry: 'cry', awoo: 'awoo', lick: 'lick', smug: 'smug',
  yeet: 'yeet', blush: 'blush', smile: 'smile', handhold: 'handhold',
  nom: 'nom', bite: 'bite', glomp: 'glomp', happy: 'happy',
  wink: 'wink', dance: 'dance', cringe: 'cringe',
};

export const ACTION_CATEGORIES = {
  hug: 'hug', kiss: 'kiss', cuddle: 'cuddle', pat: 'pat', slap: 'slap',
  kickk: 'kick', highfive: 'highfive', bonk: 'bonk', poke: 'poke', wave: 'wave',
};

export const FUN_IMAGE_COMMANDS = Object.keys(IMAGE_CATEGORIES);
export const FUN_REQUEST_COMMANDS = Object.keys(REQUESTED_ACTIONS);
export const FUN_DIRECT_COMMANDS = Object.keys(DIRECT_ACTIONS);

export const REQUEST_TTL_SECONDS = 15 * 60;
const MEDIA_HOST = 'i.waifu.pics';

// ------------------------------------------------------------------ cards
export function funMention(user) {
  const name = String(user?.firstName || 'Member').slice(0, 48);
  return `<a href="tg://user?id=${Number(user.id)}">${escapeHtml(name)}</a>`;
}

export function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>"']/g, (ch) => (
    { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]
  ));
}

/**
 * Nyxa showcase panel: the spaced eyebrow, a `## ✨ Title` heading and the
 * body — the same opening every other card in the bot uses.
 */
export function showcasePanel(title, body, emoji = '✨', eyebrowText = 'social') {
  const head = [eyebrow(eyebrowText), `## ${emoji ? `${emoji} ` : ''}${title}`].join('\n');
  return body ? `${head}\n${body}` : head;
}

export function requestCard(request) {
  const sender = funMention({ id: request.senderId, firstName: request.senderName });
  const target = funMention({ id: request.targetId, firstName: request.targetName });
  const body = `<blockquote><b>To</b> · ${target}\n<b>From</b> · ${sender}\n\n${sender} would like to ${escapeHtml(request.requestText)}.</blockquote>\n<blockquote expandable><b>Your choice, your comfort.</b> Accept only if you want to; passing is always okay.</blockquote>\n<i>Only the recipient can respond · this invite expires in ${REQUEST_TTL_SECONDS / 60} minutes.</i>`;
  return showcasePanel(`${capitalize(request.action)} invitation`, body, request.emoji);
}

export function requestResultCard(request, accepted) {
  const sender = funMention({ id: request.senderId, firstName: request.senderName });
  const target = funMention({ id: request.targetId, firstName: request.targetName });
  if (accepted) {
    const body = `<blockquote>${target} <b>${escapeHtml(request.acceptedText)}</b> from ${sender}.</blockquote>\n<blockquote expandable>A clear, mutual moment — keep it kind. 💛</blockquote>`;
    return showcasePanel(`${capitalize(request.action)} accepted`, body, request.emoji);
  }
  const body = `<blockquote>${target} passed on the ${escapeHtml(request.action)} request from ${sender}.</blockquote>\n<blockquote expandable>No pressure. Thanks for being clear. 💛</blockquote>`;
  return showcasePanel('A gentle no', body, request.emoji);
}

export function directActionCard(action, sender, target) {
  const { emoji, verb } = DIRECT_ACTIONS[action];
  const body = `<blockquote>${funMention(sender)} ${escapeHtml(verb)} ${funMention(target)}!</blockquote>\n<blockquote expandable>A lighthearted group reaction — keep it friendly.</blockquote>`;
  return showcasePanel(`${capitalize(action)} moment`, body, emoji);
}

export function coupleCard(pair, { daily = false } = {}) {
  const [firstId, secondId, firstName, secondName, compatibility] = pair;
  const title = daily ? 'Couple of the day' : 'Your playful pairing';
  const mode = daily ? "Today's group duo" : 'Your chosen duo';
  const filled = Math.round((compatibility / 100) * 10);
  const bar = `✨${'●'.repeat(filled)}${'○'.repeat(10 - filled)}✨ ${compatibility}/100`;
  const body = `<blockquote><b>${mode}</b>\n${funMention({ id: firstId, firstName })} <b>×</b> ${funMention({ id: secondId, firstName: secondName })}</blockquote>\n<b>Playful match meter</b> · <code>${compatibility}%</code>\n${bar}\n<i>Just a game — this isn't a real compatibility or relationship test.</i>`;
  return showcasePanel(title, body, '💞');
}

function capitalize(text) {
  return String(text || '').replace(/^./, (ch) => ch.toUpperCase());
}

// ------------------------------------------------------------------ couple rng
// Minimal SHA-256 (no dependencies) — deterministic pair picks, nothing secret.
// tgcloud exposes no crypto submodule, so this stays self-contained.
function sha256Hex(input) {
  const K = [
    0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
    0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
    0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
    0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
    0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
    0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
    0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
    0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
  ];
  const H = [0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19];
  const bytes = new TextEncoder().encode(input);
  const bitLen = bytes.length * 8;
  const padded = new Uint8Array((((bytes.length + 9 + 63) >> 6) << 6));
  padded.set(bytes);
  padded[bytes.length] = 0x80;
  const view = new DataView(padded.buffer);
  view.setUint32(padded.length - 4, bitLen >>> 0);
  view.setUint32(padded.length - 8, Math.floor(bitLen / 0x100000000));
  const w = new Array(64);
  const rotr = (x, c) => (x >>> c) | (x << (32 - c));
  for (let offset = 0; offset < padded.length; offset += 64) {
    for (let i = 0; i < 16; i += 1) w[i] = view.getUint32(offset + i * 4);
    for (let i = 16; i < 64; i += 1) {
      const s0 = rotr(w[i - 15], 7) ^ rotr(w[i - 15], 18) ^ (w[i - 15] >>> 3);
      const s1 = rotr(w[i - 2], 17) ^ rotr(w[i - 2], 19) ^ (w[i - 2] >>> 10);
      w[i] = (w[i - 16] + s0 + w[i - 7] + s1) >>> 0;
    }
    let [a, b, c, d, e, f, g, h] = H;
    for (let i = 0; i < 64; i += 1) {
      const S1 = rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25);
      const ch = (e & f) ^ (~e & g);
      const t1 = (h + S1 + ch + K[i] + w[i]) >>> 0;
      const S0 = rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22);
      const maj = (a & b) ^ (a & c) ^ (b & c);
      const t2 = (S0 + maj) >>> 0;
      h = g; g = f; f = e; e = (d + t1) >>> 0; d = c; c = b; b = a; a = (t1 + t2) >>> 0;
    }
    H[0] = (H[0] + a) >>> 0; H[1] = (H[1] + b) >>> 0; H[2] = (H[2] + c) >>> 0; H[3] = (H[3] + d) >>> 0;
    H[4] = (H[4] + e) >>> 0; H[5] = (H[5] + f) >>> 0; H[6] = (H[6] + g) >>> 0; H[7] = (H[7] + h) >>> 0;
  }
  return H.map((x) => x.toString(16).padStart(8, '0')).join('');
}

export function compatibilityScore(chatId, firstId, secondId, dateKey) {
  const day = dateKey || new Date().toISOString().slice(0, 10);
  const [low, high] = [Number(firstId), Number(secondId)].sort((a, b) => a - b);
  const digest = sha256Hex(`${chatId}:${day}:${low}:${high}`);
  return 50 + Number(BigInt(`0x${digest.slice(0, 4)}`) % 51n);
}

export function pickCouple(chatId, members, dateKey) {
  const day = dateKey || new Date().toISOString().slice(0, 10);
  const ordered = members.map(([id, name]) => [Number(id), String(name)]).sort((a, b) => a[0] - b[0]);
  if (ordered.length < 2) return null;
  const digest = sha256Hex(`${chatId}:${day}`);
  const firstIndex = Number(BigInt(`0x${digest.slice(0, 16)}`) % BigInt(ordered.length));
  const [firstId, firstName] = ordered[firstIndex];
  const remaining = [...ordered.slice(0, firstIndex), ...ordered.slice(firstIndex + 1)];
  const secondIndex = Number(BigInt(`0x${digest.slice(16, 32)}`) % BigInt(remaining.length));
  const [secondId, secondName] = remaining[secondIndex];
  return [firstId, secondId, firstName, secondName, compatibilityScore(chatId, firstId, secondId, day)];
}

export function personalCouple(chatId, senderId, senderName, members, dateKey) {
  const day = dateKey || new Date().toISOString().slice(0, 10);
  const candidates = members
    .map(([id, name]) => [Number(id), String(name)])
    .filter(([id]) => id !== Number(senderId))
    .sort((a, b) => a[0] - b[0]);
  if (!candidates.length) return null;
  const digest = sha256Hex(`personal:${chatId}:${senderId}:${day}`);
  const [targetId, targetName] = candidates[Number(BigInt(`0x${digest.slice(0, 16)}`) % BigInt(candidates.length))];
  return [Number(senderId), targetId, String(senderName), targetName, compatibilityScore(chatId, senderId, targetId, day)];
}

// ------------------------------------------------------------------ media
function isSafeMediaUrl(url) {
  let parts;
  try { parts = new URL(url); } catch { return null; }
  if (parts.protocol !== 'https:' || parts.hostname !== MEDIA_HOST || parts.port) return null;
  if (parts.username || parts.password || parts.search || parts.hash) return null;
  if (!/\.(gif|jpe?g|png|webp)$/i.test(parts.pathname)) return null;
  return url;
}

/** Fetch a public SFW reaction image (validated host/path), or null. */
export async function reactionMedia(category) {
  const allowed = new Set([...Object.values(IMAGE_CATEGORIES), ...Object.values(ACTION_CATEGORIES)]);
  if (!allowed.has(category)) return null;
  try {
    // tgcloud has no timers — the runtime bounds the request itself.
    const res = await fetch(`https://api.waifu.pics/sfw/${category}`)
      .catch(() => null);
    if (!res || !res.ok) return null;
    const data = await res.json().catch(() => null);
    return isSafeMediaUrl(data?.url);
  } catch {
    return null;
  }
}

// ------------------------------------------------------------- pending invites
const n = (v) => Number(v ?? 0) || 0;
const s = (v) => (v == null ? '' : String(v));

export function newToken() {
  const bytes = new Uint8Array(6);
  const random = globalThis.crypto?.getRandomValues;
  if (typeof random === 'function') random.call(globalThis.crypto, bytes);
  else for (let i = 0; i < bytes.length; i += 1) bytes[i] = Math.floor(Math.random() * 256);
  return [...bytes].map((b) => b.toString(16).padStart(2, '0')).join('');
}

export async function createRequest(payload) {
  const token = newToken();
  const row = {
    token, chatId: payload.chatId, senderId: payload.senderId, senderName: payload.senderName,
    targetId: payload.targetId, targetName: payload.targetName, action: payload.action,
    emoji: payload.emoji, requestText: payload.requestText, acceptedText: payload.acceptedText,
    messageId: payload.messageId || 0, expiresAt: payload.expiresAt,
  };
  await db.run(sql`
    INSERT INTO fun_requests (token, chat_id, sender_id, sender_name, target_id, target_name,
      action, emoji, request_text, accepted_text, message_id, expires_at)
    VALUES (${row.token}, ${row.chatId}, ${row.senderId}, ${row.senderName}, ${row.targetId},
      ${row.targetName}, ${row.action}, ${row.emoji}, ${row.requestText}, ${row.acceptedText},
      ${row.messageId}, ${row.expiresAt})`);
  return row;
}

export async function getRequest(token) {
  const row = await db.get(sql`SELECT * FROM fun_requests WHERE token = ${token}`);
  if (!row) return null;
  if (n(row.expires_at) < Math.floor(Date.now() / 1000)) {
    await db.run(sql`DELETE FROM fun_requests WHERE token = ${token}`);
    return null;
  }
  return {
    token: s(row.token), chatId: n(row.chat_id), senderId: n(row.sender_id),
    senderName: s(row.sender_name), targetId: n(row.target_id), targetName: s(row.target_name),
    action: s(row.action), emoji: s(row.emoji), requestText: s(row.request_text),
    acceptedText: s(row.accepted_text), messageId: n(row.message_id), expiresAt: n(row.expires_at),
  };
}

export async function deleteRequest(token) {
  await db.run(sql`DELETE FROM fun_requests WHERE token = ${token}`);
}

/** Recently active human members of a group (drives /couple picks). */
export async function activeMembers(store, chatId, limit = 200) {
  const rows = await store.listMembers(chatId, limit);
  return rows.map((r) => [r.userId, r.firstName || 'Member']);
}
