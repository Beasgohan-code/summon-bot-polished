// AI assistant — lean port of Fiona / Waifu's `plugins/chatbot`.
// One-shot questions, optional private memory, per-group opt-in and the
// Telegram identity card. The provider is configurable by the owner
// (`/aiapi`), because the serverless runtime has no provider credentials of
// its own; requests go straight from the bot to the configured OpenAI-compatible
// endpoint and never contain chat content beyond the user's own prompt.
import { api, fetch } from 'sdk';
import db, { sql } from 'sdk/db';

const DEFAULT_SYSTEM = 'You are Nyxa, a warm and concise Telegram assistant. Answer directly and keep it short.';
const RESEARCH_SYSTEM = 'You are Nyxa\'s research agent. You can only read and summarise; you cannot send messages or change anything. Give a sourced, factual answer.';
const MAX_HISTORY = 10;
const REQUEST_TIMEOUT_MSG = 'The assistant took too long to answer — try again.';

const s = (v) => (v == null ? '' : String(v));
const n = (v) => Number(v ?? 0) || 0;

async function metaGet(key) {
  const row = await db.get(sql`SELECT value FROM meta WHERE key = ${key}`);
  return row ? s(row.value) : null;
}
async function metaSet(key, value) {
  await db.run(sql`
    INSERT INTO meta (key, value) VALUES (${key}, ${value})
    ON CONFLICT(key) DO UPDATE SET value = excluded.value`);
}

export async function aiConfigured() {
  const url = await metaGet('ai:url');
  return Boolean(url && url.startsWith('http'));
}

export async function aiSettings() {
  const [url, key, model] = await Promise.all([metaGet('ai:url'), metaGet('ai:key'), metaGet('ai:model')]);
  return {
    url: s(url),
    key: s(key),
    model: s(model),
    configured: Boolean(url && url.startsWith('http')),
  };
}

export async function aiSetEndpoint({ url, key, model }) {
  if (url !== undefined) await metaSet('ai:url', s(url).trim());
  if (key !== undefined) await metaSet('ai:key', s(key).trim());
  if (model !== undefined) await metaSet('ai:model', s(model).trim());
  return aiSettings();
}

export async function aiModel() {
  return (await metaGet('ai:model')) || '';
}

// ------------------------------------------------------------------ memory
export async function memoryEnabled(userId) {
  return (await metaGet(`ai:memory:${userId}`)) === '1';
}
export async function setMemoryEnabled(userId, enabled) {
  if (enabled) await metaSet(`ai:memory:${userId}`, '1');
  else await db.run(sql`DELETE FROM meta WHERE key = ${`ai:memory:${userId}`}`);
}
export async function memorySnapshot(userId) {
  const row = await db.get(sql`SELECT messages FROM ai_memory WHERE user_id = ${userId}`);
  if (!row) return [];
  try { return JSON.parse(s(row.messages)) || []; } catch { return []; }
}
export async function memoryAppend(userId, pair) {
  const history = (await memorySnapshot(userId)).slice(-(MAX_HISTORY * 2));
  history.push(pair);
  await db.run(sql`
    INSERT INTO ai_memory (user_id, messages, updated_at) VALUES (${userId}, ${JSON.stringify(history)}, ${Math.floor(Date.now() / 1000)})
    ON CONFLICT(user_id) DO UPDATE SET messages = excluded.messages, updated_at = excluded.updated_at`);
}
export async function dropMemory(userId) {
  await db.run(sql`DELETE FROM ai_memory WHERE user_id = ${userId}`);
  await db.run(sql`DELETE FROM meta WHERE key = ${`ai:memory:${userId}`}`);
}

// --------------------------------------------------------------- group opt-in
export async function groupChatEnabled(chatId) {
  return (await metaGet(`ai:chat:${chatId}`)) === '1';
}
export async function setGroupChatEnabled(chatId, enabled) {
  if (enabled) await metaSet(`ai:chat:${chatId}`, '1');
  else await db.run(sql`DELETE FROM meta WHERE key = ${`ai:chat:${chatId}`}`);
}

/** Group automation: natural-language group title / description / photo edits. */
export async function automationEnabled(chatId) {
  return (await metaGet(`ai:automation:${chatId}`)) === '1';
}
export async function setAutomationEnabled(chatId, enabled) {
  if (enabled) await metaSet(`ai:automation:${chatId}`, '1');
  else await db.run(sql`DELETE FROM meta WHERE key = ${`ai:automation:${chatId}`}`);
}

/** Read both group switches together so a read failure is never shown as "off". */
export async function groupSettingsSnapshot(chatId) {
  try {
    const [chatOn, automationOn] = await Promise.all([
      groupChatEnabled(chatId),
      automationEnabled(chatId),
    ]);
    return { chatOn, automationOn };
  } catch {
    return null;
  }
}

const TITLE_RE = /^(?:(?:please|can you|could you)\s+)?(?:change|set|update|rename)\s+(?:(?:the|this|our)\s+)?(?:group|gc|chat)(?:'s)?\s+(name|title|description|bio|caption)\s+(?:to|as)\s+(.+?)\s*$/i;
const PHOTO_RE = /^(?:(?:please|can you|could you)\s+)?(?:change|set|update)\s+(?:(?:the|this|our)\s+)?(?:group|gc|chat)(?:'s)?\s+(?:photo|picture|pic|image)(?:\s+(?:to\s+)?(?:this|this photo|this picture|this image))?\s*[.!]?$/i;

/**
 * Accept only explicit requests; the new value always comes from the user.
 * Returns { kind: 'title'|'description'|'photo', value } or null.
 */
export function automationIntent(prompt) {
  const text = s(prompt).trim();
  const match = TITLE_RE.exec(text);
  if (match) {
    const kind = ['name', 'title'].includes(match[1].toLowerCase()) ? 'title' : 'description';
    let value = match[2].trim();
    const quoted = /^([\"'])(.*)\1[.!]?$/s.exec(value);
    if (quoted) value = quoted[2].trim();
    return { kind, value };
  }
  if (PHOTO_RE.test(text)) return { kind: 'photo', value: null };
  return null;
}

// ----------------------------------------------------------------- secretary
/** Personal assistant opt-in (per user). */
export async function secretaryEnabled(userId) {
  return (await metaGet(`ai:secretary:${userId}`)) === '1';
}
export async function setSecretaryEnabled(userId, enabled) {
  if (enabled) await metaSet(`ai:secretary:${userId}`, '1');
  else await db.run(sql`DELETE FROM meta WHERE key = ${`ai:secretary:${userId}`}`);
}

/** Telegram Business (personal DM) opt-in. */
export async function businessSecretaryEnabled(userId) {
  return (await metaGet(`ai:secretary:business:${userId}`)) === '1';
}
export async function setBusinessSecretaryEnabled(userId, enabled) {
  if (enabled) await metaSet(`ai:secretary:business:${userId}`, '1');
  else await db.run(sql`DELETE FROM meta WHERE key = ${`ai:secretary:business:${userId}`}`);
}

/** Short-lived business memory toggle. */
export async function businessMemoryEnabled(userId) {
  return (await metaGet(`ai:secretary:businessmem:${userId}`)) === '1';
}
export async function setBusinessMemoryEnabled(userId, enabled) {
  if (enabled) await metaSet(`ai:secretary:businessmem:${userId}`, '1');
  else await db.run(sql`DELETE FROM meta WHERE key = ${`ai:secretary:businessmem:${userId}`}`);
}

// ------------------------------------------------------------------- request
function endpoint(url) {
  const base = s(url).trim().replace(/\/+$/, '');
  if (base.endsWith('/chat/completions')) return base;
  if (base.endsWith('/v1')) return `${base}/chat/completions`;
  return `${base}/v1/chat/completions`;
}

/**
 * Call the configured OpenAI-compatible endpoint.
 * Returns { ok, answer } or { ok:false, error }.
 */
export async function askAI({ prompt, history = [], system = DEFAULT_SYSTEM, maxTokens = 600 }) {
  const settings = await aiSettings();
  if (!settings.configured) {
    return { ok: false, error: 'The assistant is not configured yet. The owner sets it with /aiapi.' };
  }
  const messages = [];
  if (system) messages.push({ role: 'system', content: system });
  for (const item of history.slice(-(MAX_HISTORY * 2))) {
    if (item?.role === 'user' || item?.role === 'assistant') messages.push(item);
  }
  messages.push({ role: 'user', content: String(prompt).slice(0, 4000) });

  const headers = { 'Content-Type': 'application/json' };
  if (settings.key) headers.Authorization = `Bearer ${settings.key}`;
  const body = {
    model: settings.model || undefined,
    messages,
    max_tokens: maxTokens,
    temperature: 0.7,
  };

  try {
    const res = await fetch(endpoint(settings.url), {
      method: 'POST',
      headers,
      body: JSON.stringify(body),
    });
    if (!res.ok) {
      const text = await res.text().catch(() => '');
      return { ok: false, error: `The assistant answered ${res.status}${(text || '').slice(0, 160)}` };
    }
    const data = await res.json();
    const answer = data?.choices?.[0]?.message?.content
      ?? data?.choices?.[0]?.text
      ?? data?.result
      ?? '';
    if (!answer) return { ok: false, error: 'The assistant returned an empty answer.' };
    return { ok: true, answer: String(answer).trim() };
  } catch (err) {
    return { ok: false, error: err?.message === 'AbortError' ? REQUEST_TIMEOUT_MSG : `The assistant could not be reached (${err?.message ?? 'network error'}).` };
  }
}

export function researchAsk(prompt, history = []) {
  return askAI({ prompt, history, system: RESEARCH_SYSTEM });
}

// ------------------------------------------------------------- identity card
export function tginfoCard(chat) {
  if (!chat) return '## ɪᴅᴇɴᴛɪᴛʏ\n<blockquote>That account or chat is not accessible.</blockquote>';
  const rows = [
    ['ID', `<code>${n(chat.id)}</code>`],
    ['Type', s(chat.type)],
    ['Title', chat.title ? escapeHtml(chat.title) : '—'],
    ['Username', chat.username ? `@${escapeHtml(chat.username)}` : '—'],
    ['First name', chat.first_name ? escapeHtml(chat.first_name) : '—'],
    ['Last name', chat.last_name ? escapeHtml(chat.last_name) : '—'],
    ['Bio', chat.bio || chat.description ? escapeHtml(chat.bio || chat.description) : '—'],
    ['Premium', chat.is_premium ? 'yes ✨' : 'no'],
  ];
  return `## ɪᴅᴇɴᴛɪᴛʏ\n<blockquote>${rows.map(([k, v]) => `<b>${k}</b> · ${v}`).join('\n')}</blockquote>\n<i>Only the fields Telegram exposes to a bot are shown.</i>`;
}

export function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>"']/g, (ch) => (
    { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]
  ));
}

/** Fetch a chat/user by id or @username for /tginfo. */
export async function lookupChat(target) {
  try {
    return await api.getChat({ chat_id: target });
  } catch (err) {
    return { __error: err?.description ?? err?.message ?? 'not accessible' };
  }
}
