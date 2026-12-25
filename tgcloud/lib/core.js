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
import { eyebrow } from './rich.js';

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
const EMOJI_KEYS = [
  'crown', 'gem', 'cards', 'wallet', 'hammer', 'dice', 'gift', 'star',
  'wordseek', 'fun', 'font', 'sticker', 'ai', 'secretary', 'plugin', 'doctor',
];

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

/** Classic HTML tags that mean "this is a panel, not plain text". */
const HTML_PANEL_RE = /<\/?(?:b|i|u|s|code|pre|blockquote|a|br|tg-spoiler)\b[^>]*>/i;

/**
 * A line that is nothing but one bold run: `**Title**`.
 * The pattern is deliberately strict so a line like `**A** · **B**` is never
 * mistaken for a single title.
 */
const BOLD_ONLY = /^\*\*((?:[^*]|\*(?!\*))+)\*\*$/;
const BOLD_ONLY_GM = /^\*\*((?:[^*]|\*(?!\*))+)\*\*$/gm;

/** True when the string carries classic HTML panel markup. */
export function isHtmlPanel(text) {
  return HTML_PANEL_RE.test(String(text ?? ''));
}

/** HTML entities that show up in the classic panel markup. */
const ENTITIES = {
  '&lt;': '<', '&gt;': '>', '&amp;': '&', '&quot;': '"',
  '&#39;': "'", '&apos;': "'", '&nbsp;': ' ',
};

/** Convert inline HTML tags inside one chunk of panel text. */
function richInline(html) {
  return String(html ?? '')
    .replace(/<a href="([^"]+)">([\s\S]*?)<\/a>/g, '[$2]($1)')
    .replace(/<b>([\s\S]*?)<\/b>/g, '**$1**')
    .replace(/<i>([\s\S]*?)<\/i>/g, '*$1*')
    .replace(/<u>([\s\S]*?)<\/u>/g, '*$1*')
    .replace(/<s>([\s\S]*?)<\/s>/g, '~~$1~~')
    .replace(/<code>([\s\S]*?)<\/code>/g, '`$1`')
    .replace(/<br\s*\/?>/g, '\n')
    .replace(/<\/?[a-z][^>]*>/gi, '')
    .replace(/&(lt|gt|amp|quot|apos|nbsp|#39);/g, (match) => ENTITIES[match] ?? match)
    // The classic panels use a bullet glyph; markdown wants a list marker.
    .replace(/^(\s*)•\s+/gm, '$1- ');
}

/**
 * Turn a classic HTML panel into the markdown card dialect used by sendRich.
 *
 * `<blockquote><b>Title</b></blockquote>` becomes the canonical `## Title`
 * heading, every other blockquote becomes a `> ` callout, and inline tags
 * become their markdown equivalents. This is what keeps every surface —
 * Summon's own panels and the ported Waifu plugins — on one look.
 */
export function htmlToRich(html) {
  let out = String(html ?? '');
  // A card that already carries a heading keeps it: only a panel without one
  // may take its title from a lone bold line inside a blockquote.
  const hasHeading = /^#{1,6} /m.test(out);
  // Blockquotes first: their bodies need the `> ` prefix, and a lone bold
  // line inside one is the card title.
  out = out.replace(/<blockquote([^>]*)>([\s\S]*?)<\/blockquote>/g, (_match, attrs, inner) => {
    const lines = richInline(String(inner).trim()).split('\n');
    let title = '';
    // A blockquote that is nothing but a bold line is the card title; any
    // longer quote is a callout and never becomes a second heading.
    if (!hasHeading && !/expandable/i.test(String(attrs)) && lines.length === 1 && BOLD_ONLY.test(lines[0])) {
      title = lines.shift();
    }
    const body = lines.map((line) => (line.trim() ? `> ${line}` : '>')).join('\n');
    // A blank line after every quote keeps two neighbouring blockquotes two
    // blocks in markdown instead of one merged quote.
    return `${[title ? `## ${title.replace(/^\*\*|\*\*$/g, '')}` : '', body].filter(Boolean).join('\n\n')}\n`;
  });
  const rich = richInline(out);
  // A line that is nothing but a bold label is a section title in the card
  // design system, not a paragraph.
  return rich
    .replace(BOLD_ONLY_GM, '### $1')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

/**
 * The eyebrow label for a card, derived from its title: the emoji and the
 * punctuation go, the words stay. `🔍 WordSeek` becomes `wordseek`.
 */
function eyebrowLabel(title) {
  const label = String(title ?? '')
    // Only letters and numbers survive: emoji, punctuation and symbols go.
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
  // A title that is not plain Latin (the small-caps identity card, say) has
  // no readable label — better no eyebrow than a broken one.
  return /^[a-z0-9 ]+$/.test(label) ? label : '';
}

/**
 * Give a card the shared opening: the spaced-out eyebrow above the heading.
 * A card that already carries one is left alone.
 */
export function ensureEyebrow(markdown) {
  const text = String(markdown ?? '');
  if (!text) return text;
  // Already has the eyebrow line?
  if (/^[A-Z][A-Z0-9 &·—-]*\n#{1,6} /.test(text)) return text;
  const m = text.match(/^#{1,3} ([^\n]+)\n/);
  if (!m) return text;
  const label = eyebrowLabel(m[1]);
  if (!label) return text;
  return `${eyebrow(label)}\n${text}`;
}

/**
 * True when the string already is a rich markdown card — a heading line of
 * its own, optionally preceded by the spaced-out eyebrow.
 */
export function isRichCard(text) {
  return /^#{1,6} [^\s#]/m.test(String(text ?? ''));
}

export async function say(chatId, text, replyMarkup) {
  // Panels built with lib/rich.js are markdown cards; classic HTML panels
  // carry panel markup. Both go out as rich messages so every command
  // surface shares the Nyxa card look; one-line replies stay plain text.
  const raw = String(text ?? '');
  if (isHtmlPanel(raw)) return sendRich(chatId, htmlToRich(raw), replyMarkup);
  if (isRichCard(raw)) return sendRich(chatId, raw, replyMarkup);
  return sendTextSafe(chatId, text, replyMarkup ? { reply_markup: replyMarkup } : {});
}

/**
 * Rich message (Bot API 10.x) with graceful fallback to a classic HTML text.
 * `markdown` is built with lib/rich.js helpers.
 */
export async function sendRich(chatId, markdown, replyMarkup) {
  // Classic HTML panels are converted first — the rich endpoint speaks
  // markdown, so raw HTML would be shown to the user as literal tags.
  // Every card then gets the shared opening: eyebrow + heading.
  const body = ensureEyebrow(isHtmlPanel(markdown) ? htmlToRich(markdown) : String(markdown));
  try {
    return await api.sendRichMessage({
      chat_id: chatId,
      rich_message: { markdown: body },
      ...(replyMarkup ? { reply_markup: replyMarkup } : {}),
    });
  } catch {
    // Client/runtime too old or markup rejected — degrade, never fail the user.
    const plain = String(body)
      .replace(/^#{1,6}\s*/gm, '')
      .replace(/^>\s?/gm, '')
      .replace(/\*\*([^*]+)\*\*/g, '<b>$1</b>')
      .replace(/\*([^*]+)\*/g, '<i>$1</i>')
      .replace(/^\|.*\|$/gm, (line) => line.replace(/[|]/g, '·').replace(/·\s*---\s*·/, ''))
      .trim();
    return sendTextSafe(chatId, plain || '…', replyMarkup ? { reply_markup: replyMarkup } : {});
  }
}

/**
 * Edit a panel in place without changing its look.
 *
 * The Bot API has no `editRichMessage`: a rich message is edited through
 * `editMessageText` with the `rich_message` parameter (text and
 * rich_message are mutually exclusive). The chain is: rich edit → classic
 * edit → fresh rich message. Whatever happens the user ends up looking at
 * the same card, never at raw HTML tags and never at a dead button.
 */
export async function editPanel(callback, chatId, body, replyMarkup) {
  const markup = replyMarkup ? { reply_markup: replyMarkup } : {};
  const msg = callback?.message;
  const markdown = isHtmlPanel(body) ? htmlToRich(body) : String(body);
  if (msg?.message_id) {
    try {
      await api.editMessageText({
        chat_id: chatId, message_id: msg.message_id, rich_message: { markdown }, ...markup,
      });
      return;
    } catch { /* not a rich message, or the runtime has no rich edit yet */ }
    const base = { chat_id: chatId, message_id: msg.message_id, ...HTML_OPTS, ...markup };
    try {
      if (msg.caption) await api.editMessageCaption({ ...base, caption: String(body) });
      else await api.editMessageText({ ...base, text: String(body) });
      return;
    } catch (err) {
      if (isEmojiError(err)) {
        disableEmoji();
        try {
          await api.editMessageText({
            chat_id: chatId, message_id: msg.message_id, text: stripCustomEmoji(String(body)),
            ...HTML_OPTS, ...stripIconFields(markup),
          });
          return;
        } catch { /* fall through to a fresh message */ }
      }
    }
    // The panel cannot be rewritten in place — drop the stale one so the
    // user never ends up looking at two versions of the same card.
    await api.deleteMessage({ chat_id: chatId, message_id: msg.message_id }).catch(() => undefined);
  }
  await sendRich(chatId, markdown, replyMarkup);
}

/**
 * Edit the panel behind a callback, or send a fresh message for commands.
 * Delegates to editPanel so a panel keeps the same look it was sent with.
 */
export async function showPanel(callback, chatId, text, replyMarkup) {
  const msg = callback?.message;
  if (msg && (msg.text || msg.caption)) {
    await editPanel(callback, chatId, text, replyMarkup);
    return;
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

/**
 * Group identity check — Fiona only ever acts on people who are really in
 * the chat. `strict` requires an active member status; the lenient mode only
 * rejects people who already left.
 */
export async function isActiveMember(chatId, userId, { strict = false } = {}) {
  if (!chatId || !userId) return false;
  try {
    const member = await api.getChatMember({ chat_id: chatId, user_id: userId });
    const status = String(member?.status ?? '').toLowerCase();
    if (strict) {
      return ['member', 'restricted', 'administrator', 'owner', 'creator'].includes(status);
    }
    return !['left', 'kicked', 'banned'].includes(status);
  } catch { return false; }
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

/** The same badge line for a rich card (markdown instead of HTML). */
export async function badgeRich(userIn) {
  try {
    const { fresh } = await syncAchievements(store, userIn, nowSec());
    return fresh.length ? [`> 🏅 New badge: **${fresh.join(', ')}**`] : [];
  } catch { return []; }
}
