// Shared plumbing for tgcloud handlers: identity/idempotency bootstrap,
// safe sending (premium-emoji retry + rich fallback), panels, permissions.
import { api } from 'sdk';
import { store } from './store.js';
import { ensureSeeded } from './seed.js';
import { ensureGroup, ensureUser, syncAchievements } from './services.js';
import { nowSec } from './game.js';
import { getLogChannelId, getOwnerId, isOwner } from './config.js';
import { disableEmoji, emojiId, isEmojiError, stripCustomEmoji } from './emoji.js';
import { setIcons } from './ui.js';

export { store };

let botUsernameCache = null;
export async function getBotUsername() {
  if (botUsernameCache) return botUsernameCache;
  try {
    const me = await api.getMe({});
    botUsernameCache = me?.username ?? null;
  } catch { /* ctx may not be ready during local runs */ }
  return botUsernameCache;
}
export const now = () => nowSec();
const HTML_OPTS = { parse_mode: 'HTML', link_preview_options: { is_disabled: true } };
const EMOJI_KEYS = ['crown', 'gem', 'cards', 'wallet', 'hammer', 'dice', 'gift', 'star'];

/** Load premium-emoji ids once per run so keyboards can use them as icons. */
export async function loadIcons() {
  const map = {};
  for (const key of EMOJI_KEYS) {
    const id = await emojiId(store, key).catch(() => '');
    if (id) map[key] = id;
  }
  setIcons(map);
  return map;
}

/**
 * Bootstrap for every update: dedupe retries, seed catalogue, ensure the
 * acting user/group rows. Returns { user, group } or null when the update is
 * a duplicate / banned user (owner always passes).
 */
export async function prepare(update, from, chat) {
  const updateId = update?.update_id;
  if (typeof updateId === 'number') {
    const fresh = await store.markUpdate(updateId);
    if (!fresh) return null;
  }
  await ensureSeeded(store).catch((e) => console.error('[summon] seed failed', e?.message));
  await loadIcons().catch(() => undefined);
  let user = null;
  if (from && !from.is_bot && from.id) {
    user = await ensureUser(store, from, nowSec());
  }
  let group = null;
  if (chat && (chat.type === 'group' || chat.type === 'supergroup')) {
    group = await ensureGroup(store, chat.id, chat.title ?? '');
    if (user) {
      await store.trackMember(chat.id, user.id, from.username ?? null, from.first_name ?? '', nowSec());
    }
  }
  if (user?.banned && !(await isOwner(store, user.id))) return { user, group, banned: true };
  return { user, group, banned: false };
}

export async function freshUser(user) {
  if (!user) return null;
  return (await store.getUser(user.id)) ?? user;
}

/** sendMessage with premium-emoji auto-retry (strip tags once, then disable). */
export async function sendTextSafe(chatId, text, extra = {}) {
  try {
    return await api.sendMessage({ chat_id: chatId, text, ...HTML_OPTS, ...extra });
  } catch (err) {
    if (isEmojiError(err)) {
      disableEmoji();
      return api.sendMessage({ chat_id: chatId, text: stripCustomEmoji(text), ...HTML_OPTS, ...stripIconFields(extra) });
    }
    throw err;
  }
}

function stripIconFields(extra) {
  if (!extra.reply_markup) return extra;
  const markup = JSON.parse(JSON.stringify(extra.reply_markup));
  for (const row of markup.inline_keyboard ?? []) {
    for (const b of row) delete b.icon_custom_emoji_id;
  }
  return { ...extra, reply_markup: markup };
}

/** Turn a classic HTML panel into the markdown card dialect used by sendRich. */
export function htmlToRich(html) {
  return String(html ?? '')
    .replace(/<blockquote>\s*<b>([\s\S]*?)<\/b>\s*<\/blockquote>/g, '## $1')
    .replace(/<b>([\s\S]*?)<\/b>/g, '**$1**')
    .replace(/<i>([\s\S]*?)<\/i>/g, '*$1*')
    .replace(/<code>([\s\S]*?)<\/code>/g, '`$1`')
    .replace(/<a href="([^"]+)">([\s\S]*?)<\/a>/g, '[$2]($1)')
    .replace(/<br\s*\/?>/g, '\n')
    .replace(/<\/?[a-z][^>]*>/gi, '')
    .trim();
}

export async function say(chatId, text, replyMarkup) {
  // Panels built with lib/rich.js start with a markdown heading; classic HTML
  // panels open with a blockquote title. Both go out as rich messages so every
  // command surface shares the Nyxa card look.
  const raw = String(text ?? '');
  if (/^#{2,3} /.test(raw)) return sendRich(chatId, raw, replyMarkup);
  if (/^<blockquote>\s*<b>/.test(raw)) return sendRich(chatId, htmlToRich(raw), replyMarkup);
  return sendTextSafe(chatId, text, replyMarkup ? { reply_markup: replyMarkup } : {});
}

/**
 * Rich message (Bot API 10.x) with graceful fallback to a classic HTML text.
 * `markdown` is built with lib/rich.js helpers.
 */
export async function sendRich(chatId, markdown, replyMarkup) {
  try {
    return await api.sendRichMessage({
      chat_id: chatId,
      rich_message: { markdown: String(markdown) },
      ...(replyMarkup ? { reply_markup: replyMarkup } : {}),
    });
  } catch {
    // Client/runtime too old or markup rejected — degrade, never fail the user.
    const plain = String(markdown)
      .replace(/^#{1,6}\s*/gm, '')
      .replace(/^>\s?/gm, '')
      .replace(/\*\*([^*]+)\*\*/g, '<b>$1</b>')
      .replace(/\*([^*]+)\*/g, '<i>$1</i>')
      .replace(/^\|.*\|$/gm, (line) => line.replace(/[|]/g, '·').replace(/·\s*---\s*·/, ''))
      .trim();
    return sendTextSafe(chatId, plain || '…', replyMarkup ? { reply_markup: replyMarkup } : {});
  }
}

/** Edit the panel behind a callback, or send a fresh message for commands. */
export async function showPanel(callback, chatId, text, replyMarkup) {
  const markup = replyMarkup ? { reply_markup: replyMarkup } : {};
  const msg = callback?.message;
  if (msg && (msg.text || msg.caption)) {
    try {
      const base = { chat_id: msg.chat.id, message_id: msg.message_id, ...HTML_OPTS, ...markup };
      if (msg.caption) {
        await api.editMessageCaption({ ...base, caption: text });
      } else {
        await api.editMessageText({ ...base, text });
      }
      return;
    } catch (err) {
      if (isEmojiError(err)) {
        disableEmoji();
        try {
          await api.editMessageText({ chat_id: msg.chat.id, message_id: msg.message_id, text: stripCustomEmoji(text), ...HTML_OPTS, ...stripIconFields(markup) });
          return;
        } catch { /* fall through */ }
      }
      // too old / unchanged — fall through to fresh reply
    }
  }
  await say(chatId, text, replyMarkup);
}

export async function toast(callback, text, alert = false) {
  if (!callback?.id) return;
  try {
    await api.answerCallbackQuery({ callback_query_id: callback.id, text: String(text).slice(0, 200), show_alert: alert });
  } catch { /* callback expired — ignore */ }
}

export async function sendCharacterPhoto(chatId, character, caption, replyMarkup) {
  const markup = replyMarkup ? { reply_markup: replyMarkup } : {};
  if (character.photo) {
    try {
      const sent = await api.sendPhoto({ chat_id: chatId, photo: character.photo, caption, ...HTML_OPTS, ...markup });
      return { messageId: sent.message_id };
    } catch (err) {
      if (isEmojiError(err)) disableEmoji();
      // stale file_id or dead URL — fall through to the text card
    }
  }
  const sent = await sendTextSafe(chatId, caption, markup);
  return { messageId: sent.message_id };
}

export async function audit(title, body) {
  const logId = await getLogChannelId(store).catch(() => 0);
  if (!logId) return;
  try {
    await api.sendMessage({
      chat_id: logId,
      text: `<blockquote><b>${String(title)}</b></blockquote>${body ? `\n${String(body)}` : ''}`,
      ...HTML_OPTS,
    });
  } catch { /* log channel unreachable — never break the user flow */ }
}

/** Summon's signature flash without timers (tgcloud has no setTimeout):
 *  ⏳ → ⚡ → 🚀 as three rapid edits (Fiona's loading_animation, cosmetic),
 *  then the caller replaces it with the real answer and deletes the probe. */
export async function loadingSequence(chatId) {
  try {
    const sent = await api.sendMessage({ chat_id: chatId, text: '⏳ <b>Loading…</b>', ...HTML_OPTS });
    await api.editMessageText({ chat_id: chatId, message_id: sent.message_id, text: '⚡ <b>Connecting…</b>', ...HTML_OPTS }).catch(() => undefined);
    await api.editMessageText({ chat_id: chatId, message_id: sent.message_id, text: '🚀 <b>Ready!</b>', ...HTML_OPTS }).catch(() => undefined);
    return sent;
  } catch { return null; }
}

/** Per-user collection language (Fiona /wlang), stored in meta. */
export async function getUserLang(userId) {
  const raw = await store.metaGet(`lang:${userId}`).catch(() => null);
  return raw || null;
}
export async function setUserLang(userId, lang) {
  await store.metaSet(`lang:${userId}`, lang);
}
export async function loadingFlash(chatId) {
  try {
    const sent = await api.sendMessage({ chat_id: chatId, text: '⏳ <b>Summoning…</b>', ...HTML_OPTS });
    return sent;
  } catch { return null; }
}
export async function clearFlash(sent, chatId) {
  if (!sent?.message_id) return;
  try { await api.deleteMessage({ chat_id: chatId, message_id: sent.message_id }); } catch { /* ignore */ }
}

export async function react(chatId, messageId, emoji) {
  try {
    await api.setMessageReaction({ chat_id: chatId, message_id: messageId, reaction: [{ type: 'emoji', emoji }] });
  } catch { /* decoration only */ }
}

/** Resolve a target user from a reply, numeric id, or @username. */
export async function resolveTarget(message, args) {
  const replied = message?.reply_to_message?.from;
  if (replied && !replied.is_bot) {
    const found = await store.getUser(replied.id);
    if (found) return found;
  }
  const token = String(args ?? '').trim().split(/\s+/)[0] ?? '';
  if (/^-?\d+$/.test(token)) return store.getUser(Number(token));
  if (token.startsWith('@')) return store.getUserByUsername(token);
  return null;
}

export async function isChatAdmin(chatId, userId) {
  if (!chatId || !userId) return false;
  if (await isOwner(store, userId)) return true;
  try {
    const member = await api.getChatMember({ chat_id: chatId, user_id: userId });
    return member.status === 'creator' || member.status === 'administrator';
  } catch { return false; }
}

export async function hasPerm(userId, perm, chatId) {
  if (!userId) return false;
  if (await isOwner(store, userId)) return true;
  const sudo = await store.getSudo(userId);
  if (sudo?.[perm]) return true;
  if ((perm === 'moderate' || perm === 'spawn') && chatId && chatId > 0) {
    return isChatAdmin(chatId, userId);
  }
  return false;
}

export { isOwner, getOwnerId };

/** Parse "/cmd@BotName args" -> { name, args } (name lowercased, no slash). */
export function parseCommand(text) {
  if (!text || !text.startsWith('/')) return null;
  const m = /^\/([a-zA-Z0-9_]+)(?:@\w+)?(?:\s+([\s\S]*))?$/.exec(text.trim());
  if (!m) return null;
  return { name: m[1].toLowerCase(), args: (m[2] ?? '').trim() };
}

/** Run achievement sync and return the fresh-badge line (or ''). */
export async function badgeLine(userIn) {
  try {
    const { fresh } = await syncAchievements(store, userIn, nowSec());
    return fresh.length ? `\n🏅 New badge: <b>${fresh.join(', ')}</b>` : '';
  } catch { return ''; }
}
