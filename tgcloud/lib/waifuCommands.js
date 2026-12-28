// Assistant, post composer, secretary and owner tools. WordSeek, fun, fonts,
// stickers and the plugin manager have been removed.
// `handleWaifuCommand` returns true when it consumed the command.
import { api } from 'sdk';
import db from 'sdk/db';
import { store, say, sendRich, toast, now, isOwner, hasPerm, audit, getBotUsername, editPanel, isActiveMember } from './core.js';
import { escapeHtml as esc, btn } from './ui.js';
import {
  aiConfigured, aiModel, aiSetEndpoint, aiSettings, askAI, automationEnabled, automationIntent,
  businessMemoryEnabled, businessSecretaryEnabled, dropMemory, groupChatEnabled,
  groupSettingsSnapshot, lookupChat, memoryAppend, memoryEnabled, memorySnapshot, researchAsk,
  secretaryEnabled, secretaryQuickReplies, secretarySettings, secretaryStats, secretarySystemPrompt,
  setAutomationEnabled, setBusinessMemoryEnabled, setBusinessSecretaryEnabled,
  setGroupChatEnabled, setMemoryEnabled, setSecretaryEnabled, setSecretaryQuickReplies,
  setSecretarySetting, tginfoCard, SECRETARY_LANGUAGES, SECRETARY_TONES,
} from './ai.js';

export const AI_USAGE = `#### 🤖 Summon Bot assistant
<blockquote><b>/ask &lt;question&gt;</b> · <b>/chat</b> — one-shot answer (groups need <code>/chatbot on</code>)
<b>/agent &lt;question&gt;</b> — read-only research mode
<b>/tginfo</b> — show the Telegram identity fields a bot can see
<b>/aimemory on|off|clear</b> — optional private conversation memory
<b>/secretary</b> — your personal assistant panel (groups, DMs, memory, tone, language, quick replies)
<b>/secretary ask @username &lt;message&gt;</b> — ask an opted-in person
<b>/chatbot on|off</b> — group admins toggle assistant replies</blockquote>
<i>The owner configures the provider with <code>/aiapi url|key|model</code>. Nothing is sent anywhere unless the assistant is enabled.</i>`;

// ---------------------------------------------------------------- helpers
function isGroupChat(chat) {
  return chat?.type === 'group' || chat?.type === 'supergroup';
}

async function sendCard(chatId, markdown, keyboard) {
  return sendRich(chatId, markdown, keyboard).catch(() => say(chatId, markdown));
}

// ------------------------------------------------------------------ WordSeek
/** Plain-text WordSeek guess. Returns true when the message was a guess. */
// ---------------------------------------------------------------------- fun
// -------------------------------------------------------------------- fonts
// ----------------------------------------------------------------- stickers
/** Colour names accepted by Fiona's `/mmf … -back <colour>`. */
/** Parse Fiona's meme grammar: `top;bottom [-back <colour>]`. */
/** Resolve a colour name or hex into a chip + hex value, or null when invalid. */
// ----------------------------------------------------------------------- AI
async function aiAskCommand(message, user, chat, args, mode) {
  const chatId = chat.id;
  const reply = message?.reply_to_message;
  const replyText = String(reply?.text ?? reply?.caption ?? '').trim();
  const prompt = String(args ?? '').trim() || replyText;
  if (!prompt) {
    await say(chatId, `#### 💬 Chatbot\n<blockquote>Use <code>/${mode === 'agent' ? 'agent' : 'ask'} &lt;question&gt;</code>, or reply to a text message with <code>/${mode === 'agent' ? 'agent' : 'ask'}</code>.</blockquote>`);
    return;
  }
  if (chat.type !== 'private' && !(await groupChatEnabled(chatId))) {
    await say(chatId, '#### 🔒 Chatbot\n<blockquote>An admin must turn on <code>/chatbot on</code> first.</blockquote>');
    return;
  }
  if (!(await aiConfigured())) {
    await say(chatId, '#### 🤖 Summon Bot assistant\n<blockquote>The assistant is not configured yet. The owner sets it with <code>/aiapi</code>.</blockquote>');
    return;
  }
  const history = (await memoryEnabled(user.id)) ? await memorySnapshot(user.id) : [];
  const result = mode === 'agent' ? await researchAsk(prompt, history) : await askAI({ prompt, history });
  if (!result.ok) {
    await say(chatId, `#### ⚠️ Summon Bot assistant\n<blockquote>${esc(result.error)}</blockquote>`);
    return;
  }
  if (await memoryEnabled(user.id)) {
    await memoryAppend(user.id, { role: 'user', content: prompt }).catch(() => undefined);
    await memoryAppend(user.id, { role: 'assistant', content: result.answer }).catch(() => undefined);
  }
  await say(chatId, `#### 🤖 Summon Bot assistant\n<blockquote>${esc(result.answer)}</blockquote>`);
}

async function aiMemoryCommand(chatId, user, args) {
  const action = String(args ?? '').trim().split(/\s+/)[0].toLowerCase() || 'status';
  if (action === 'on' || action === 'enable') {
    await setMemoryEnabled(user.id, true);
    await say(chatId, '#### 🧠 Assistant memory\n<blockquote>Enabled — the assistant will remember this private conversation.</blockquote>');
    return;
  }
  if (action === 'off' || action === 'disable') {
    await setMemoryEnabled(user.id, false);
    await say(chatId, '#### 🧠 Assistant memory\n<blockquote>Disabled.</blockquote>');
    return;
  }
  if (action === 'clear' || action === 'reset') {
    await dropMemory(user.id);
    await say(chatId, '#### 🧠 Assistant memory\n<blockquote>Cleared — the assistant forgets this conversation.</blockquote>');
    return;
  }
  const enabled = await memoryEnabled(user.id);
  const history = enabled ? await memorySnapshot(user.id) : [];
  await say(chatId, `#### 🧠 Assistant memory\n<blockquote>Status: <b>${enabled ? 'on' : 'off'}</b>\nTurn it on or off with <code>/aimemory on|off</code>, wipe it with <code>/aimemory clear</code>.\nTurned-off memory is never sent to the provider.\nSaved turns: <code>${history.length / 2}</code></blockquote>`);
}

async function aiGroupToggle(message, user, chat, args) {
  const chatId = chat.id;
  if (!isGroupChat(chat)) {
    await say(chatId, '#### 🤖 Summon Bot assistant\n<blockquote><code>/chatbot</code> toggles assistant replies in a group.</blockquote>');
    return;
  }
  const action = String(args ?? '').trim().split(/\s+/)[0].toLowerCase() || 'status';
  if (!['on', 'off', 'status'].includes(action)) {
    await say(chatId, '#### 🤖 Summon Bot assistant\n<blockquote>Use <code>/chatbot on</code>, <code>/chatbot off</code>, or <code>/chatbot status</code>.</blockquote>');
    return;
  }
  if (action === 'on' || action === 'off') {
    if (!(await hasPerm(user.id, 'moderate', chatId))) {
      await say(chatId, '#### 🔒 Chatbot\n<blockquote>Only the bot owner or a group admin can change this setting.</blockquote>');
      return;
    }
    if (action === 'on' && !(await aiConfigured())) {
      await say(chatId, '#### ⚠️ Chatbot\n<blockquote>Configure the AI provider before enabling the chatbot.</blockquote>');
      return;
    }
    await setGroupChatEnabled(chatId, action === 'on');
  }
  await showAiControls(chatId, 'chatbot');
}

async function aiAutomationCommand(message, user, chat, args) {
  const chatId = chat.id;
  if (!isGroupChat(chat)) {
    await say(chatId, '#### ⚡ Automation\n<blockquote>Automation works inside groups — use <code>/automation</code> in a group.</blockquote>');
    return;
  }
  const action = String(args ?? '').trim().split(/\s+/)[0].toLowerCase() || 'status';
  if (!['on', 'off', 'status'].includes(action)) {
    await say(chatId, '#### ⚡ Automation\n<blockquote>Use <code>/automation on</code>, <code>/automation off</code>, or <code>/automation status</code>.</blockquote>');
    return;
  }
  if (action === 'on' || action === 'off') {
    if (!(await hasPerm(user.id, 'moderate', chatId))) {
      await say(chatId, '#### 🔒 Automation\n<blockquote>Only the bot owner or a group admin with permission to change group info can change this setting.</blockquote>');
      return;
    }
    await setAutomationEnabled(chatId, action === 'on');
  }
  await showAiControls(chatId, 'automation');
}

/** Fiona's "Chatbot · Control center" panel, rebuilt for the tgcloud runtime. */
function aiControlPanel(view, snapshot, token, revision, configured = false) {
  const state = (flag) => (flag ? '🟢 <b>ON</b>' : '⚪ <b>OFF</b>');
  const control = (label, panel, action, style = 'primary', icon = 'ai') => btn(label,
    `aictrl:${token}:${panel}:${action}:${revision}`, { style, icon });
  if (!snapshot) {
    return {
      body: '#### ⚠️ Settings unavailable\n<blockquote>I couldn\'t read this group\'s settings. No status or change can be confirmed.</blockquote>\n<i>Try Refresh or use the commands again later.</i>',
      keyboard: { inline_keyboard: [[control('🔄 Refresh', view, 'refresh')]] },
    };
  }
  const { chatOn, automationOn } = snapshot;
  if (view === 'chatbot') {
    const readiness = chatOn && configured
      ? 'Listening for mentions and replies'
      : (chatOn ? 'Provider configuration needed' : 'Not answering in this group');
    const body = [
      `<b>🤖 Chatbot</b>  ${state(chatOn)}`,
      `<b>⚙️ Provider</b>  ${configured ? '<b>Configured</b> · not checked' : '<b>Not configured</b>'}`,
      `<b>💡 ${readiness}</b>`,
      '',
      '<b>How to chat</b>',
      'Mention or reply to me, or use <code>/ask your question</code>.',
      '',
      '<b>Privacy</b>',
      'Group history isn\'t stored; your current message and requested tool results may be sent to the AI provider.',
    ].join('\n');
    return {
      body: `#### 🤖 Chatbot · Control center\n<blockquote>${body}</blockquote>`,
      keyboard: {
        inline_keyboard: [
          [control(chatOn ? '⚡ Turn off' : '✅ Turn on', view, chatOn ? 'off' : 'on', chatOn ? 'danger' : 'success'),
            control('🔄 Refresh', view, 'refresh')],
          [control('⚙️ Automation settings ›', 'automation', 'view')],
        ],
      },
    };
  }
  const readiness = chatOn && automationOn
    ? 'Enabled · permissions required'
    : (automationOn ? 'Paused · turn chatbot on' : 'Disabled');
  const body = [
    `<b>⚡ Automation</b>  ${state(automationOn)}`,
    `<b>🤖 Chatbot</b>  ${state(chatOn)}`,
    `<b>📍 Status</b>  ${readiness}`,
    '',
    '<b>What I can change</b>',
    '✏️ Group name &amp; description',
    '🖼️ Group photo from a replied-to photo',
    '',
    '<b>Try it</b>',
    '<code>change group name to Friends</code>',
    '<code>set group description to Welcome</code>',
    'Reply to a photo and mention me: <code>set group photo</code>.',
    '',
    '<i>Authorized requests run immediately. Both settings and the right Telegram permissions are required.</i>',
  ].join('\n');
  return {
    body: `#### ⚡ Automation · Control center\n<blockquote>${body}</blockquote>`,
    keyboard: {
      inline_keyboard: [
        [control(automationOn ? '⚡ Turn off' : '✅ Turn on', view, automationOn ? 'off' : 'on', automationOn ? 'danger' : 'success'),
          control('🔄 Refresh', view, 'refresh')],
        [control('‹ Chatbot settings', 'chatbot', 'view')],
      ],
    },
  };
}

/** Show the chatbot / automation control centre with live buttons. */
async function showAiControls(chatId, view) {
  const configured = await aiConfigured();
  const snapshot = await groupSettingsSnapshot(chatId);
  const token = newToken();
  const panel = aiControlPanel(view, snapshot, token, 0, configured);
  await sendCard(chatId, panel.body, panel.keyboard);
  return token;
}

/** Owner-only group-control callback (`aictrl:<token>:<view>:<action>:<rev>`). */
export async function handleAiControlCallback(callback, chatId, user, data) {
  const m = /^aictrl:([a-f0-9]{12}):(chatbot|automation):(on|off|refresh|view):([0-9]{1,8})$/.exec(String(data));
  if (!m) return false;
  const [, , view, action] = m;
  if (!(await hasPerm(user.id, 'moderate', chatId))) {
    await toast(callback, 'Only the bot owner or a group admin can change this setting.', true);
    return true;
  }
  if (action === 'on' || action === 'off') {
    if (view === 'chatbot') {
      if (action === 'on' && !(await aiConfigured())) {
        await toast(callback, 'Configure the AI provider before enabling the chatbot.', true);
        return true;
      }
      await setGroupChatEnabled(chatId, action === 'on');
    } else {
      await setAutomationEnabled(chatId, action === 'on');
    }
  }
  const snapshot = await groupSettingsSnapshot(chatId);
  const token = String(data).split(':')[1];
  const panel = aiControlPanel(view, snapshot, token, 0, await aiConfigured());
  await editPanel(callback, chatId, panel.body, panel.keyboard);
  await toast(callback, action === 'on' || action === 'off' ? 'Saved.' : '');
  return true;
}

async function aiApiCommand(chatId, user, args) {
  if (!(await isOwner(store, user.id))) { await say(chatId, '⛔ Owner only.'); return; }
  const tokens = String(args ?? '').trim().split(/\s+/).filter(Boolean);
  const action = (tokens[0] ?? 'status').toLowerCase();
  if (action === 'status') {
    const settings = await aiSettings();
    await say(chatId, `#### 🤖 Assistant setup\n<blockquote>Configured: <b>${settings.configured ? 'yes' : 'no'}</b>\nEndpoint: <code>${esc(settings.url || '—')}</code>\nModel: <code>${esc(settings.model || '—')}</code>\nAPI key: <code>${settings.key ? 'set' : 'not set'}</code></blockquote>\n<i>Set them with <code>/aiapi url &lt;endpoint&gt;</code>, <code>/aiapi key &lt;secret&gt;</code>, <code>/aiapi model &lt;name&gt;</code>.</i>`);
    return;
  }
  if (action === 'url' || action === 'key' || action === 'model') {
    const value = tokens.slice(1).join(' ').trim();
    if (!value) { await say(chatId, `#### ⚠️ Assistant setup\n<blockquote>Provide a value: <code>/aiapi ${action} &lt;value&gt;</code>.</blockquote>`); return; }
    await aiSetEndpoint({ [action]: value });
    await say(chatId, `#### ✅ Assistant setup\n<blockquote><code>${action}</code> saved.</blockquote>`);
    return;
  }
  await say(chatId, '#### 🤖 Assistant setup\n<blockquote>Usage: <code>/aiapi status</code> · <code>/aiapi url &lt;endpoint&gt;</code> · <code>/aiapi key &lt;secret&gt;</code> · <code>/aiapi model &lt;name&gt;</code></blockquote>');
}

async function tginfoCommand(message, chatId, args) {
  const tokens = String(args ?? '').trim().split(/\s+/).filter(Boolean);
  let target = tokens[0] ?? null;
  if (!target && message?.reply_to_message?.from) target = String(message.reply_to_message.from.id);
  if (target === 'chat') target = String(chatId);
  if (target === 'self' || target === 'me') target = String(message.from.id);
  if (target && !/^-?\d+$/.test(target)) target = target.replace(/^@/, '');
  try {
    const result = await lookupChat(target ?? message.from.id);
    if (result?.__error) throw new Error(result.__error);
    await sendCard(chatId, tginfoCard(result));
  } catch {
    await say(chatId, '#### ⚠️ ɪᴅᴇɴᴛɪᴛʏ\n<blockquote>I couldn\'t access that account or chat. Check the username or ID, or reply to a message I can see.</blockquote>');
  }
}

const POST_TTL_SECONDS = 15 * 60;
const POST_STEPS = ['text', 'ai', 'image', 'buttons', 'target'];

/** Fiona's draft controls. */
function postKeyboard(token) {
  const control = (text, action, style = 'primary') => btn(text,
    `post:${token}:${action}`, { style, icon: 'ai' });
  return {
    inline_keyboard: [
      [control('✏️ Edit text', 'text'), control('🤖 AI write', 'ai'), control('🖼️ Image', 'image')],
      [control('🔘 Buttons', 'buttons'), control('📝 Draft status', 'status'), control('↩️ Back', 'back')],
      [control('👀 Preview', 'preview', 'success'), control('📍 Destination', 'target')],
      [control('🚀 Publish', 'publish', 'success'), control('🗑️ Cancel', 'cancel', 'danger')],
    ],
  };
}

/** The inline keyboard that is attached to the published post. */
function postButtonKeyboard(rows) {
  const styles = { blue: 'primary', green: 'success', red: 'danger' };
  const keyboard = (rows ?? []).map((row) => row.map((button) => ({
    text: button.label,
    ...(button.kind === 'url' ? { url: button.value } : { copy_text: { text: button.value } }),
    ...(styles[button.color] ? { style: styles[button.color] } : {}),
  })));
  return keyboard.length ? { inline_keyboard: keyboard } : undefined;
}

function postPreviewCard(session) {
  const rows = [];
  if (session.text) rows.push(`<b>Text</b>\n${esc(session.text)}`);
  if (session.photo) rows.push('<b>Photo</b> · attached ✓');
  if (session.buttons?.length) {
    rows.push(`<b>Buttons</b> · ${session.buttons.map((row) => row.map((b) => esc(b.label)).join(' · ')).join(' / ')}`);
  }
  if (session.target) rows.push(`<b>Target</b> · ${esc(session.target.title)} (<code>${session.target.id}</code>)`);
  if (!rows.length) rows.push('<i>Nothing drafted yet.</i>');
  return `#### 📝 Post composer\n<blockquote>${rows.join('\n\n')}</blockquote>\n<i>Nothing has been published yet.</i>`;
}

function postStatusCard(session) {
  const units = [...String(session.text ?? '')].length;
  const limit = session.photo ? 1024 : 4000;
  const labels = (session.buttons ?? [])
    .map((row, rowIndex) => row.map((b) => `${rowIndex + 1}. ${esc(b.label)} · ${esc(b.kind)} · ${esc(b.color)}`).join('\n'))
    .join('\n');
  const target = session.target ? `${esc(session.target.title)} (<code>${session.target.id}</code>)` : 'Not selected';
  return `#### 📝 Draft status\n<blockquote><b>Text:</b> ${units.toLocaleString('en-US')} / ${limit.toLocaleString('en-US')} characters\n<b>Photo:</b> ${session.photo ? 'Added' : 'None'}\n<b>Destination:</b> ${target}\n<b>Buttons:</b> ${(session.buttons ?? []).reduce((sum, row) => sum + row.length, 0)}\n${labels || 'None'}\n\nUse Preview to see the actual post and buttons.</blockquote>`;
}

function postStepPrompt(step) {
  if (step === 'text') return 'Send the post text (up to 4,000 characters).';
  if (step === 'ai') return 'Send a brief (1–1,000 characters) and the assistant will write the post.';
  if (step === 'image') return 'Send a photo to attach, or type <code>remove</code> to skip it.';
  if (step === 'buttons') return 'One button per line: <code>row | label | url/copy | value | colour</code>. Type <code>none</code> to skip.';
  return 'Send the destination group or channel as <code>@username</code> or a negative numeric id.';
}

/**
 * Parse Fiona's button format: one button per line, `row | label | url/copy |
 * value | colour`, with up to five rows and four buttons per row.
 */
function parsePostButtons(text) {
  const raw = String(text ?? '').trim();
  if (!raw || ['none', 'skip'].includes(raw.toLowerCase())) return [];
  const lines = raw.split('\n');
  if (lines.length < 1 || lines.length > 12) throw new Error('Use 1–12 buttons, one per line.');
  const rows = [[], [], [], [], []];
  for (const line of lines) {
    const parts = line.split('|').map((part) => part.trim());
    if (parts.length !== 5) throw new Error('Each line needs row | label | url/copy | value | colour.');
    const [row, label, kind, value, color] = parts;
    const lowerKind = kind.toLowerCase();
    const lowerColor = color.toLowerCase();
    if (!['1', '2', '3', '4', '5'].includes(row) || label.length < 1 || label.length > 64) {
      throw new Error('Rows are 1–5; labels must be 1–64 characters.');
    }
    if (!['default', 'blue', 'green', 'red'].includes(lowerColor)) {
      throw new Error('Colour must be default, blue, green, or red.');
    }
    if (lowerKind === 'url') {
      let url;
      try { url = new URL(value); } catch { throw new Error('Use a valid http(s) URL, including https://t.me/… for Telegram links.'); }
      if (!['https:', 'http:'].includes(url.protocol) || !url.hostname || url.username || url.password || value.length > 2048) {
        throw new Error('Use a valid http(s) URL, including https://t.me/… for Telegram links.');
      }
    } else if (lowerKind === 'copy') {
      if (value.length < 1 || value.length > 256) throw new Error('Copy text must contain 1–256 characters.');
    } else {
      throw new Error('Button type must be url or copy.');
    }
    const bucket = rows[Number(row) - 1];
    if (bucket.length >= 4) throw new Error('At most four buttons per row.');
    bucket.push({ label, kind: lowerKind, value, color: lowerColor });
  }
  return rows.filter((row) => row.length);
}

/** Resolve and authorise the destination, like Fiona's `_post_authorize`. */
async function postAuthorize(target, userId) {
  const destination = await api.getChat({ chat_id: target.id }).catch(() => null);
  if (!destination?.id) throw new Error('That is not an accessible group or channel.');
  const kind = String(destination.type ?? '').toLowerCase();
  if (destination.id >= 0 || !['channel', 'group', 'supergroup'].includes(kind)) {
    throw new Error('That is not an accessible group or channel.');
  }
  for (const memberId of [userId, 'me']) {
    const member = await api.getChatMember({ chat_id: destination.id, user_id: memberId }).catch(() => null);
    const status = String(member?.status ?? '').toLowerCase();
    if (!['owner', 'creator', 'administrator'].includes(status)) {
      throw new Error('You and the bot must both be admins of the destination.');
    }
  }
  return { id: destination.id, type: kind, title: String(destination.title ?? destination.id).slice(0, 120) };
}

async function savePostSession(userId, chatId, session) {
  await store.setState({
    userId, chatId, action: 'post_composer',
    data: JSON.stringify(session), expiresAt: now() + POST_TTL_SECONDS,
  });
}

/** Owner post wizard — a step machine mirroring Fiona's post composer. */
async function postCommand(message, user, chat, args) {
  const chatId = chat.id;
  const text = String(args ?? '').trim();
  const session = {
    token: newToken(),
    text: '',
    photo: '',
    buttons: [],
    target: null,
    step: text ? null : 'text',
    confirm: null,
    revision: 0,
  };
  if (text) session.text = text;
  await savePostSession(user.id, chatId, session);
  const next = session.step ? `\n<blockquote><b>Next</b> · ${postStepPrompt(session.step)}</blockquote>` : '';
  await sendCard(chatId, `${postPreviewCard(session)}${next}`, postKeyboard(session.token));
}

/** Deliver the draft to a chat — used for both the preview and the publish. */
async function deliverPost(chatId, session) {
  const markup = postButtonKeyboard(session.buttons);
  if (session.photo) {
    return api.sendPhoto({
      chat_id: chatId, photo: session.photo, caption: session.text ?? '',
      ...(markup ? { reply_markup: markup } : {}),
    });
  }
  return api.sendMessage({
    chat_id: chatId, text: session.text ?? '',
    ...(markup ? { reply_markup: markup } : {}),
  });
}

/** Handle one step of the post composer; returns true when it consumed input. */
export async function handlePostComposerStep(message, user, chat) {
  if (!user || !chat) return false;
  const state = await store.getState(user.id, chat.id).catch(() => null);
  if (!state || state.action !== 'post_composer') return false;
  if (state.expiresAt <= now()) { await store.deleteState(user.id, chat.id); return false; }
  let session;
  try { session = JSON.parse(state.data); } catch { await store.deleteState(user.id, chat.id); return false; }
  const text = String(message.text ?? message.caption ?? '').trim();
  const photo = message.photo?.length ? message.photo[message.photo.length - 1] : null;
  const step = session.step;

  try {
    if (step === 'text') {
      if (!text) throw new Error('Please provide the post text.');
      if ([...text].length > (session.photo ? 1024 : 4000)) {
        throw new Error(`Please provide 1–${session.photo ? '1,024' : '4,000'} characters for this ${session.photo ? 'photo caption' : 'text post'}.`);
      }
      session.text = text;
    } else if (step === 'ai') {
      if (!text || text.length > 1000) throw new Error('Provide a brief of 1–1000 characters.');
      const result = await askAI({
        prompt: `Write a ready-to-post Telegram message from this brief. Return only the post, as plain text, at most 1000 characters. Do not claim to publish it. Brief: ${text}`,
      });
      if (!result.ok) throw new Error(result.error);
      const answer = String(result.answer ?? '').trim();
      if (!answer) throw new Error('The AI returned an empty post. Try another brief.');
      session.text = answer;
    } else if (step === 'image') {
      if (photo) session.photo = photo.file_id;
      else if (text.toLowerCase() === 'remove') session.photo = '';
      else throw new Error('Send a photo, or type remove.');
    } else if (step === 'buttons') {
      session.buttons = parsePostButtons(text);
    } else if (step === 'target') {
      if (!/@[A-Za-z0-9_]{4,32}/.test(text) && !/^-?\d+$/.test(text)) {
        throw new Error('Use a group or channel @username or negative numeric id.');
      }
      const resolved = text.startsWith('@')
        ? await api.getChat({ chat_id: text }).catch(() => null)
        : await api.getChat({ chat_id: Number(text) }).catch(() => null);
      const candidate = {
        id: resolved?.id ?? (text.startsWith('@') ? text : Number(text)),
        type: String(resolved?.type ?? '').toLowerCase(),
        title: String(resolved?.title ?? text).slice(0, 120),
      };
      session.target = await postAuthorize(candidate, user.id);
    }
    session.step = null;
    await savePostSession(user.id, chat.id, session);
    await sendCard(chat.id, `#### ✅ Post composer\n<blockquote>Saved. Preview the draft or use the controls to make more changes.</blockquote>`, postKeyboard(session.token));
  } catch (err) {
    const detail = err?.message ?? 'Could not verify or save that. Check access and try again.';
    await say(chat.id, `#### ⚠️ Post composer\n<blockquote>${esc(detail)}</blockquote>`);
    if (step) await say(chat.id, `#### 📝 Post composer\n<blockquote>${postStepPrompt(step)}</blockquote>`);
  }
  return true;
}

/**
 * Group automation — an authorised admin can ask the bot to rename the group,
 * rewrite its description or swap its photo. Only explicit, locally parsed
 * requests are executed; nothing is inferred from model output.
 */
export async function handleGroupAutomation(message, user, chat) {
  if (!isGroupChat(chat) || !user || message.from?.is_bot) return false;
  if (message.forward_origin || message.forward_date || message.via_bot) return false;
  const text = String(message.text ?? '').trim();
  if (!text) return false;

  const botUsername = await getBotUsername().catch(() => '');
  const mentioned = Boolean(botUsername) && text.toLowerCase().includes(`@${String(botUsername).toLowerCase()}`);
  const repliedToBot = Boolean(message.reply_to_message?.from?.is_bot);
  if (!mentioned && !repliedToBot) return false;

  // Strict group identity: the bot only acts on people who are really in
  // the chat right now (Fiona checks the member status first).
  if (!(await isActiveMember(chat.id, user.id, { strict: true }).catch(() => false))) return false;

  const prompt = text.replace(new RegExp(`@${String(botUsername || 'bot')}`, 'gi'), ' ').trim();
  const intent = automationIntent(prompt);
  const enabled = await automationEnabled(chat.id);
  if (!intent) {
    if (!enabled) return false;
    if (!(await groupChatEnabled(chat.id))) return false;
    if (!(await hasPerm(user.id, 'moderate', chat.id))) return false;
    await say(chat.id, '#### ⚡ Automation\n<blockquote>I can change the group name, description and photo. Try <code>change group name to Friends</code>.</blockquote>');
    return true;
  }
  if (!enabled) {
    await say(chat.id, '#### ℹ️ Automation\n<blockquote>Automation is off in this group. An authorized admin can enable it with <code>/automation on</code>.</blockquote>');
    return true;
  }
  if (!(await groupChatEnabled(chat.id))) {
    await say(chat.id, '#### ℹ️ Automation\n<blockquote>Automation needs the chatbot switched on for this group. Use <code>/chatbot on</code> first.</blockquote>');
    return true;
  }
  if (!(await hasPerm(user.id, 'moderate', chat.id))) {
    await say(chat.id, '#### 🔒 Automation\n<blockquote>Only the bot owner or a group admin with permission to change group info can do that.</blockquote>');
    return true;
  }
  const { kind, value } = intent;
  if (kind !== 'photo') {
    const limit = kind === 'title' ? 128 : 255;
    if (!value || value.length > limit || (kind === 'title' && /[\r\n]/.test(value))) {
      await say(chat.id, `#### ⚡ Automation\n<blockquote>Please supply a valid ${kind} of 1–${limit} characters.</blockquote>`);
      return true;
    }
  } else {
    const photo = message.reply_to_message?.photo?.length
      ? message.reply_to_message.photo[message.reply_to_message.photo.length - 1]
      : null;
    if (!photo?.file_id || message.reply_to_message?.has_protected_content) {
      await say(chat.id, '#### ⚡ Automation\n<blockquote>Reply to an unprotected photo and mention me: <code>@bot set group photo</code>.</blockquote>');
      return true;
    }
    try {
      await api.setChatPhoto({ chat_id: chat.id, photo: photo.file_id });
      await say(chat.id, '#### ✅ Automation\n<blockquote>Updated the group photo.</blockquote>');
    } catch {
      await say(chat.id, '#### ⚠️ Automation\n<blockquote>Could not update the group photo. Check permissions and try again.</blockquote>');
    }
    return true;
  }
  try {
    if (kind === 'title') await api.setChatTitle({ chat_id: chat.id, title: value });
    else await api.setChatDescription({ chat_id: chat.id, description: value });
    await say(chat.id, `#### ✅ Automation\n<blockquote>Updated the group ${kind}.\n<code>${esc(value)}</code></blockquote>`);
  } catch {
    await say(chat.id, `#### ⚠️ Automation\n<blockquote>Could not update the group ${kind}. Check permissions and try again.</blockquote>`);
  }
  return true;
}


// ------------------------------------------------------------- secretary panel
const SECRETARY_TTL_SECONDS = 3600;

/** Deep link to the user's own private secretary controls. */
async function secretaryDeepLink() {
  const username = await getBotUsername().catch(() => '');
  return username ? `https://t.me/${String(username).replace(/^@/, '')}?start=secretary` : '';
}

/** Persisted panel session — the serverless runtime has no in-memory state. */
async function loadSecretarySession(userId) {
  const raw = await store.metaGet(`ai:sec:panel:${userId}`).catch(() => null);
  if (!raw) return null;
  try {
    const session = JSON.parse(raw);
    if (!session?.token) return null;
    if (Number(session.expiresAt ?? 0) <= now()) return null;
    return session;
  } catch { return null; }
}

async function saveSecretarySession(userId, session) {
  await store.metaSet(`ai:sec:panel:${userId}`, JSON.stringify(session)).catch(() => undefined);
}

/**
 * Fiona's "Secretary" panel. The card lists every switch with its live
 * state, and the buttons are the same set Fiona exposes.
 */
function secretaryPanelView(settings, session, link = '') {
  const on = (value) => (value ? 'ON' : 'OFF');
  const body = [
    `💬 Groups · <b>${on(settings.group)}</b>`,
    `👤 Personal DMs · <b>${on(settings.business)}</b>`,
    `🧠 Memory · <b>${on(settings.memory)}</b>`,
    `🎭 Tone · <b>${esc(settings.tone)}</b>   🌐 <b>${esc(SECRETARY_LANGUAGES[settings.language] ?? settings.language)}</b>`,
    `⌨️ Typing · <b>${on(settings.typing)}</b>   ↩️ Quote · <b>${on(settings.quote)}</b>`,
    `🧩 Stickers · <b>${esc(settings.pack || 'None')}</b>`,
  ].join('\n');
  const button = (text, action, icon = 'secretary') => btn(text,
    `sec:${session.token}:${action}:${session.version}`, { style: 'primary', icon });
  const rows = [
    [button(`Groups ${on(settings.group)}`, 'group'), button(`Personal DM ${on(settings.business)}`, 'business')],
    [button(`Memory ${on(settings.memory)}`, 'memory'), button('Clear memory', 'clear')],
    [button('Add sticker pack', 'pack'), button('Remove pack', 'remove')],
    [button('Tone · ' + settings.tone, 'tones'), button(`Typing ${on(settings.typing)}`, 'typing')],
    [button(`Reply quote ${on(settings.quote)}`, 'quote'), button('Refresh', 'refresh')],
    [button('Language', 'languages'), button('Test chat', 'test')],
    [button('Stats', 'stats'), button('Premium', 'premium')],
    [button('Quick replies', 'quick')],
    [button('Setup / privacy', 'info')],
  ];
  if (link) rows.push([{ text: '🔗 Open secretary', url: link, style: 'primary' }]);
  return {
    body: `#### 💬 Secretary\n<blockquote>${body}</blockquote>\n<i>DMs need a Telegram Business connection. Text and enabled memory go to the AI provider; memory lasts 10 minutes. Connection status is not checked here.</i>`
      + (link ? `\n<code>${esc(link)}</code>` : ''),
    keyboard: { inline_keyboard: rows },
  };
}

/** Tone picker. */
function secretaryTonesView(settings, session) {
  const names = Object.keys(SECRETARY_TONES);
  const rows = [];
  for (let i = 0; i < names.length; i += 2) {
    rows.push(names.slice(i, i + 2).map((name) => btn(
      `${settings.tone === name ? '✓ ' : ''}${name[0].toUpperCase()}${name.slice(1)}`,
      `sec:${session.token}:t_${name}:${session.version}`,
      { style: settings.tone === name ? 'success' : 'primary', icon: 'secretary' },
    )));
  }
  rows.push([btn('‹ Back', `sec:${session.token}:back:${session.version}`, { style: 'primary', icon: 'secretary' })]);
  return {
    body: `#### 🎭 Secretary · Tone\n<blockquote>Choose how personal DM replies sound.</blockquote>`,
    keyboard: { inline_keyboard: rows },
  };
}

/** Language picker. */
function secretaryLanguagesView(settings, session) {
  const keys = Object.keys(SECRETARY_LANGUAGES);
  const rows = [];
  for (let i = 0; i < keys.length; i += 2) {
    rows.push(keys.slice(i, i + 2).map((key) => btn(
      `${settings.language === key ? '✓ ' : ''}${SECRETARY_LANGUAGES[key]}`,
      `sec:${session.token}:l_${key}:${session.version}`,
      { style: settings.language === key ? 'success' : 'primary', icon: 'secretary' },
    )));
  }
  rows.push([btn('‹ Back', `sec:${session.token}:back:${session.version}`, { style: 'primary', icon: 'secretary' })]);
  return {
    body: `#### 🌐 Secretary · Language\n<blockquote>Choose a reply language for personal DMs.</blockquote>`,
    keyboard: { inline_keyboard: rows },
  };
}

/** Quick-reply list. */
function secretaryQuickView(quick, session, confirm = false) {
  const button = (text, action, icon = 'secretary') => btn(text,
    `sec:${session.token}:${action}:${session.version}`, { style: 'primary', icon });
  if (confirm) {
    return {
      body: `#### ⚠️ Quick replies\n<blockquote>Remove all quick replies?</blockquote>`,
      keyboard: { inline_keyboard: [[button('Yes, remove all', 'qconfirm'), button('Cancel', 'quick')]] },
    };
  }
  const listed = quick.map((item, index) => `<b>${index + 1}.</b> <code>${esc(item.trigger)}</code>`).join('\n')
    || 'No quick replies yet.';
  const rows = [[button('Add / replace', 'qadd'), button('Remove all', 'qclear')]];
  for (let i = 0; i < quick.length; i += 2) {
    rows.push(quick.slice(i, i + 2).map((item, offset) => button(`Remove ${i + offset + 1}`, `qd${i + offset}`)));
  }
  rows.push([button('‹ Back', 'back')]);
  return {
    body: `#### ⚡ Quick replies\n<blockquote>${listed}</blockquote>\n<i>Exact text match; case and extra spaces ignored. Up to 10.</i>`,
    keyboard: { inline_keyboard: rows },
  };
}

/**
 * Group chatbot: answer when the bot is mentioned or replied to and the
 * group has the chatbot switched on. Returns true when it replied.
 */
export async function handleGroupChatbot(message, user, chat) {
  if (!user || !chat || chat.type === 'private') return false;
  const chatId = chat.id;
  if (!(await groupChatEnabled(chatId).catch(() => false))) return false;
  if (!(await aiConfigured().catch(() => false))) return false;
  const text = String(message.text ?? '').trim();
  if (!text) return false;

  const botUsername = await getBotUsername().catch(() => '');
  const mentioned = Boolean(botUsername) && text.toLowerCase().includes(`@${String(botUsername).toLowerCase()}`);
  const repliedToBot = Boolean(message.reply_to_message?.from?.is_bot);
  if (!mentioned && !repliedToBot) return false;

  // Strict group identity: only current members get an answer from the bot.
  if (!(await isActiveMember(chatId, user.id, { strict: true }).catch(() => false))) return false;

  const prompt = botUsername
    ? text.replace(new RegExp(`@${String(botUsername).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`, 'gi'), ' ').trim()
    : text;
  if (!prompt) return false;
  if (await secretaryRateLimited(`g${chatId}`)) return true;

  const result = await askAI({ prompt });
  if (!result.ok) {
    await say(chatId, `#### ⚠️ Chatbot\n<blockquote>${esc(result.error)}</blockquote>`).catch(() => undefined);
    return true;
  }
  await say(chatId, `#### 🤖 Summon Bot\n<blockquote>${esc(result.answer)}</blockquote>`).catch(() => undefined);
  return true;
}

/** Normalise a quick-reply trigger the way Fiona does. */
function normaliseTrigger(text) {
  return String(text ?? '').split(/\s+/).filter(Boolean).join(' ').toLowerCase();
}

/** Per-chat rate limit so the assistant never floods a private chat. */
async function secretaryRateLimited(userId) {
  const key = `ai:sec:cd:${userId}`;
  const last = Number((await store.metaGet(key).catch(() => null)) ?? '0') || 0;
  const stamp = now();
  if (stamp - last < 5) return true;
  await store.metaSet(key, String(stamp)).catch(() => undefined);
  return false;
}

/**
 * Private-DM secretary: a quick reply when the trigger matches, otherwise an
 * AI answer for users who turned the secretary on. Returns true when the
 * message was answered.
 */
export async function handleSecretaryDm(message, user) {
  if (!user || message?.chat?.type !== 'private') return false;
  const text = String(message.text ?? '').trim();
  if (!text) return false;

  const quick = await secretaryQuickReplies(user.id).catch(() => []);
  const wanted = normaliseTrigger(text);
  const hit = quick.find((item) => normaliseTrigger(item.trigger) === wanted);
  if (hit?.reply) {
    await say(message.chat.id, hit.reply).catch(() => undefined);
    return true;
  }

  if (!(await secretaryEnabled(user.id).catch(() => false))) return false;
  if (!(await aiConfigured().catch(() => false))) return false;
  if (await secretaryRateLimited(user.id)) return true;

  const settings = await secretarySettings(user.id);
  if (settings.typing) {
    await api.sendChatAction({ chat_id: message.chat.id, action: 'typing' }).catch(() => undefined);
  }
  const history = settings.memory ? await memorySnapshot(user.id).catch(() => []) : [];
  const result = await askAI({
    prompt: text,
    history,
    system: secretarySystemPrompt(settings),
  });
  if (!result.ok) {
    await say(message.chat.id, `#### ⚠️ Secretary\n<blockquote>${esc(result.error)}</blockquote>`).catch(() => undefined);
    return true;
  }
  if (settings.memory) {
    await memoryAppend(user.id, { role: 'user', content: text.slice(0, 1000) }).catch(() => undefined);
    await memoryAppend(user.id, { role: 'assistant', content: result.answer.slice(0, 800) }).catch(() => undefined);
  }
  // The secretary answers in plain text (its own prompt says so), so no
  // parse_mode — an angle bracket in the answer must not break the send.
  const reply = {
    chat_id: message.chat.id,
    text: result.answer,
    link_preview_options: { is_disabled: true },
  };
  if (settings.quote && message.message_id) reply.reply_parameters = { message_id: message.message_id };
  await api.sendMessage(reply).catch(() => undefined);
  return true;
}

/**
 * Capture a quick reply in two steps, like Fiona: first the trigger, then the
 * exact answer. Returns true when the message was consumed.
 */
export async function handleSecretaryQuickInput(message, user) {
  if (!user || message?.chat?.type !== 'private') return false;
  const text = String(message.text ?? '').trim();
  if (!text) return false;
  const session = await loadSecretarySession(user.id).catch(() => null);
  if (!session || (session.pending !== 'quick' && session.pending !== 'pack')) return false;
  const chatId = message.chat.id;

  // Sticker pack link — the secretary uses the pack for personal DM replies.
  if (session.pending === 'pack') {
    const match = text.match(/(?:t\.me\/addstickers\/|addstickers\/)([A-Za-z0-9_]{1,64})/i);
    const name = match?.[1] ?? (/^[A-Za-z0-9_]{1,64}$/.test(text) ? text : '');
    if (!name) {
      await say(chatId, '#### 🧩 Sticker pack\n<blockquote>Send a <code>https://t.me/addstickers/…</code> link, or the pack name on its own.</blockquote>').catch(() => undefined);
      return true;
    }
    await setSecretarySetting(user.id, 'pack', name);
    await saveSecretarySession(user.id, { ...session, version: session.version + 1, pending: null });
    await say(chatId, `#### ✅ Sticker pack\n<blockquote><b>${esc(name)}</b> is now used for personal DM replies.</blockquote>`).catch(() => undefined);
    return true;
  }

  if (session.quickStep === 'reply') {
    if (text.length > 800) {
      await say(chatId, '#### ⚡ Quick replies\n<blockquote>Send a reply of 1–800 characters.</blockquote>').catch(() => undefined);
      return true;
    }
    const quick = await secretaryQuickReplies(user.id);
    const wanted = normaliseTrigger(session.quickTrigger ?? '');
    const kept = quick.filter((item) => normaliseTrigger(item.trigger) !== wanted);
    if (kept.length >= 10) {
      await say(chatId, '#### ⚡ Quick replies\n<blockquote>Limit reached. Remove a rule first.</blockquote>').catch(() => undefined);
      return true;
    }
    kept.push({ trigger: session.quickTrigger ?? text, reply: text });
    await setSecretaryQuickReplies(user.id, kept);
    await saveSecretarySession(user.id, { ...session, version: session.version + 1, pending: null, quickStep: null, quickTrigger: null });
    await say(chatId, '#### ✅ Quick replies\n<blockquote>Saved. Open <code>/secretary</code> to manage your rules.</blockquote>').catch(() => undefined);
    return true;
  }

  if (text.length > 100) {
    await say(chatId, '#### ⚡ Quick replies\n<blockquote>Send a trigger of 1–100 characters.</blockquote>').catch(() => undefined);
    return true;
  }
  await saveSecretarySession(user.id, { ...session, version: session.version + 1, quickStep: 'reply', quickTrigger: text });
  await say(chatId, '#### 💬 Quick replies\n<blockquote>Now send the exact reply (up to 800 characters).</blockquote>').catch(() => undefined);
  return true;
}

/** Render the panel view into the existing message (Fiona edits in place). */
async function renderSecretaryView(callback, chatId, view) {
  await editPanel(callback, chatId, view.body, view.keyboard);
}

/** `/secretary` — personal assistant opt-in, business DM mode and memory. */
async function secretaryCommand(message, user, chat, args) {
  const chatId = chat.id;
  const tokens = String(args ?? '').trim().split(/\s+/).filter(Boolean);
  const action = (tokens[0] ?? 'status').toLowerCase();

  // Fiona keeps the panel private: in a group it points at the user's own
  // secretary controls instead of exposing the switches to everyone.
  if (chat.type !== 'private') {
    const link = await secretaryDeepLink();
    const keyboard = link ? { inline_keyboard: [[{ text: 'Open secretary', url: link, style: 'primary' }]] } : undefined;
    await sendCard(chatId, '#### 🔒 Secretary\n<blockquote>Open your private secretary controls.</blockquote>', keyboard);
    return;
  }
  if (!tokens.length) {
    const session = {
      token: newToken(),
      version: 0,
      view: 'main',
      expiresAt: now() + SECRETARY_TTL_SECONDS,
    };
    await saveSecretarySession(user.id, session);
    const settings = await secretarySettings(user.id);
    const view = secretaryPanelView(settings, session, await secretaryDeepLink().catch(() => ''));
    await sendCard(chatId, view.body, view.keyboard);
    return;
  }

  if (action === 'business') {
    const mode = (tokens[1] ?? 'status').toLowerCase();
    if (mode === 'memory') {
      const mem = (tokens[2] ?? 'status').toLowerCase();
      if (!['on', 'off', 'clear', 'status'].includes(mem)) {
        await say(chatId, '#### 🧠 Personal DM memory\n<blockquote>Use <code>/secretary business memory on|off|clear|status</code>.</blockquote>');
        return;
      }
      if (mem === 'on') await setBusinessMemoryEnabled(user.id, true);
      else if (mem === 'off') await setBusinessMemoryEnabled(user.id, false);
      else if (mem === 'clear') await setBusinessMemoryEnabled(user.id, false);
      const on = await businessMemoryEnabled(user.id);
      await say(chatId, `#### 🧠 Personal DM memory\n<blockquote>Memory is <b>${on ? 'ON' : 'OFF'}</b>.\nWhen on, up to three recent exchanges per selected chat are held for 10 minutes and sent to the AI provider as context. It is not fetched from Telegram history and disappears on restart. Use <code>/secretary business memory clear</code> to erase it, or <code>/secretary business memory off</code> to erase and disable it.</blockquote>`);
      return;
    }
    if (!['on', 'off', 'status'].includes(mode)) {
      await say(chatId, '#### 🤖 Personal DM secretary\n<blockquote>Use <code>/secretary business on</code>, <code>/secretary business off</code>, or <code>/secretary business status</code>.</blockquote>');
      return;
    }
    if (mode === 'on' && !(await aiConfigured())) {
      await say(chatId, '#### ⚠️ Personal DM secretary\n<blockquote>The bot owner must configure the AI provider first.</blockquote>');
      return;
    }
    if (mode === 'on') await setBusinessSecretaryEnabled(user.id, true);
    else if (mode === 'off') {
      await setBusinessSecretaryEnabled(user.id, false);
      await setBusinessMemoryEnabled(user.id, false);
    }
    const on = await businessSecretaryEnabled(user.id);
    await say(chatId, `#### 🤖 Personal DM secretary\n<blockquote><b>Personal DM opt-in</b> · <b>${on ? 'ON' : 'OFF'}</b>\n\nThe bot owner must enable <b>Secretary Mode</b> in BotFather. Then connect Summon Bot in <b>Telegram Settings → Telegram Business → Chatbots</b> (or <b>Chat Automation</b>), select the chats you want, and allow replies. Telegram Business availability depends on your account. This panel does not verify the connection.\n\nWhen enabled, selected incoming text messages are sent to your configured AI provider. Summon Bot automatically replies without an AI label. Optional short-term memory is controlled by <code>/secretary business memory on|off|clear|status</code>. Only recent text messages are handled; replies are rate-limited per chat. To stop, use <code>/secretary business off</code> or disconnect the bot in Telegram Business.</blockquote>`);
    return;
  }

  if (action === 'ask') {
    if (chat.type !== 'private') {
      await say(chatId, '#### 🔒 Secretary\n<blockquote>Open your private secretary controls to use <code>/secretary ask</code>.</blockquote>');
      return;
    }
    const target = (tokens[1] ?? '').replace(/^@/, '');
    const body = tokens.slice(2).join(' ').trim();
    if (!target || !body) {
      await say(chatId, '#### 🤖 AI secretary\n<blockquote>Use <code>/secretary ask @username your message</code>. The person must have opted in.</blockquote>');
      return;
    }
    const user_ = await store.getUserByUsername(target).catch(() => null);
    if (!user_ || !(await secretaryEnabled(user_.id))) {
      await say(chatId, '#### ℹ️ AI secretary\n<blockquote>This secretary is unavailable or the message is invalid (maximum 1000 characters).</blockquote>');
      return;
    }
    const result = await askAI({ prompt: body });
    if (!result.ok) {
      await say(chatId, `#### ⚠️ AI secretary\n<blockquote>${esc(result.error)}</blockquote>`);
      return;
    }
    await say(user_.id, `#### 🤖 AI secretary\n<blockquote>${esc(result.answer)}</blockquote>`).catch(() => undefined);
    await say(chatId, '#### 🤖 AI secretary\n<blockquote>Your message was sent.</blockquote>');
    return;
  }

  if (!['on', 'off', 'status'].includes(action)) {
    await say(chatId, '#### 🤖 AI secretary\n<blockquote>Use <code>/secretary on</code>, <code>/secretary off</code>, <code>/secretary status</code>, or <code>/secretary ask @username message</code>.</blockquote>');
    return;
  }
  if (action === 'on' && !(await aiConfigured())) {
    await say(chatId, '#### ⚠️ AI secretary\n<blockquote>The bot owner must configure an AI provider first.</blockquote>');
    return;
  }
  if (action === 'on') await setSecretaryEnabled(user.id, true);
  else if (action === 'off') {
    await setSecretaryEnabled(user.id, false);
    await setBusinessSecretaryEnabled(user.id, false);
    await setBusinessMemoryEnabled(user.id, false);
  }
  const on = await secretaryEnabled(user.id);
  const memory = await memoryEnabled(user.id);
  await say(chatId, `#### 🤖 Your secretary\n<blockquote><b>Your secretary</b> · <b>${on ? 'ON' : 'OFF'}</b>\n\nWhen on, Summon Bot may automatically answer text replies to you or text @mentions of you in groups with <code>/chatbot on</code>. People can also use <code>/secretary ask @username message</code> in my private chat.\n\nReplies are clearly labeled as AI, sent from my bot account, and are not your words. For personal DM auto-replies, see <code>/secretary business</code>; that feature needs a separate Telegram Business connection and opt-in.\n\n<b>Memory</b> · <b>${memory ? 'on' : 'off'}</b> · Model: <code>${esc(await aiModel() || 'default')}</code>\n<code>/aimemory on|off|clear</code> controls the private conversation memory.</blockquote>`);
}


/** Fiona's "Command prefixes" owner panel. */
function prefixControlPanel(on) {
  const body = [
    `<b>Prefix-free commands:</b> ${on ? '🟢 On' : '⚪ Off'}`,
    '',
    'When on, words like <code>play song</code> or <code>start</code> work in groups and private chats. Ordinary messages starting with command names may trigger actions.',
    '',
    'When off, use a prefix such as <code>/play song</code>. Your choice is saved across restarts.',
  ].join('\n');
  return {
    body: `#### ⌨️ Command prefixes\n<blockquote>${body}</blockquote>`,
    keyboard: {
      inline_keyboard: [
        [
          btn(on ? '✓ On' : 'Turn on', 'prefix:on', { style: 'success' }),
          btn(on ? 'Turn off' : '✓ Off', 'prefix:off', { style: 'danger' }),
        ],
        [
          btn('🔄 Refresh', 'prefix:refresh', { style: 'primary' }),
          btn('🏠 Owner tools', 'nav:home', { style: 'primary' }),
        ],
      ],
    },
  };
}

async function showPrefixControls(chatId) {
  const on = (await store.metaGet('plaincmd').catch(() => null)) === '1';
  const panel = prefixControlPanel(on);
  await sendCard(chatId, panel.body, panel.keyboard);
}


/** Live state of every bundled plugin (Fiona reads this from its manifests). */
/** Fiona's "Plugin Manager" list card. */
/** Fiona's per-plugin "Plugin · <name>" detail card. */
/** Render a plugin view into an existing panel message (Fiona edits in place). */
/** Fiona's "Plugin Manager" panel, rebuilt for the built-in Summon plugins. */
// ------------------------------------------------------------------ dispatch
/** Six random bytes as hex: the token on AI and post buttons. */
function newToken() {
  const bytes = new Uint8Array(6);
  const random = globalThis.crypto?.getRandomValues;
  if (typeof random === 'function') random.call(globalThis.crypto, bytes);
  else for (let i = 0; i < bytes.length; i += 1) bytes[i] = Math.floor(Math.random() * 256);
  return [...bytes].map((b) => b.toString(16).padStart(2, '0')).join('');
}

export async function handleWaifuCommand(name, args, message, user, _group) {
  const chat = message.chat;
  const chatId = chat?.id;
  if (!chatId || !user) return false;

  if (name === 'tginfo') {
    await tginfoCommand(message, chatId, args);
    return true;
  }
  if (name === 'ask' || name === 'chat' || name === 'agent') {
    await aiAskCommand(message, user, chat, args, name);
    return true;
  }
  if (name === 'aimemory') { await aiMemoryCommand(chatId, user, args); return true; }
  if (name === 'secretary') { await secretaryCommand(message, user, chat, args); return true; }
  if (name === 'chatbot') { await aiGroupToggle(message, user, chat, args); return true; }
  if (name === 'automation') { await aiAutomationCommand(message, user, chat, args); return true; }
  if (name === 'aiapi') { await aiApiCommand(chatId, user, args); return true; }
  if (name === 'post') {
    // Anyone may draft a post, exactly like Fiona — publishing is gated by
    // the destination check (the author and the bot must both be admins).
    await postCommand(message, user, chat, args);
    return true;
  }
  if (name === 'doctor') {
    if (!(await isOwner(store, user.id))) { await say(chatId, '⛔ Owner only.'); return true; }
    const settings = await aiSettings();
    const findings = [];
    findings.push(['ok', `Bot identity · ${await getBotUsername().catch(() => '') || 'unknown'}`]);
    findings.push([settings.configured ? 'ok' : 'warn',
      settings.configured
        ? `Assistant provider · ${esc(settings.model || 'default model')}`
        : 'Assistant provider · not configured (set it with /aiapi)']);
    const ownerOk = await isOwner(store, user.id);
    findings.push([ownerOk ? 'ok' : 'warn', ownerOk ? 'Owner id · configured' : 'Owner id · missing (set owner_id)']);
    const tables = ['ai_memory'];
    const missing = [];
    for (const table of tables) {
      try { await db.get(`SELECT COUNT(*) AS c FROM ${table}`); } catch { missing.push(table); }
    }
    findings.push([missing.length ? 'warn' : 'ok',
      missing.length ? `Plugin tables · missing ${missing.join(', ')} (run /migrate)` : 'Plugin tables · ready']);
    const lines = findings.map(([level, text]) => (
      level === 'warn' ? `⚠️ ${text}` : `✅ ${text}`
    ));
    lines.push('Read-only local preflight only. It does not verify credentials, network, or scan for leaked secrets.');
    await say(chatId, `#### 🩺 Deployment check\n<blockquote>${lines.join('\n')}</blockquote>`);
    return true;
  }

  if (name === 'prefixcontrol') {
    if (!(await isOwner(store, user.id))) { await say(chatId, '⛔ Owner only.'); return true; }
    const action = String(args ?? '').trim().split(/\s+/)[0].toLowerCase() || 'status';
    if (!['on', 'off', 'status'].includes(action)) {
      await say(chatId, '#### ⌨️ Command prefixes\n<blockquote>Use <code>/prefixcontrol</code>, <code>/prefixcontrol on</code>, or <code>/prefixcontrol off</code>.</blockquote>');
      return true;
    }
    if (action === 'on' || action === 'off') {
      await store.metaSet('plaincmd', action === 'on' ? '1' : '0').catch(() => undefined);
    }
    await showPrefixControls(chatId);
    return true;
  }

  if (name === 'eval') {
    await say(chatId, '#### 🧪 Eval\n<blockquote>Arbitrary code execution is not available on Telegram Serverless. Use the owner tools (<code>/owner</code>, <code>/export</code>, <code>/gencode</code>) instead.</blockquote>');
    return true;
  }
  if (name === 'musiccontrol') {
    await say(chatId, '#### 🎵 Music\n<blockquote>Voice-chat playback needs an MTProto userbot and cannot run on the Bot API Serverless runtime. The collection half of the bot is unaffected.</blockquote>');
    return true;
  }
  return false;
}

/** Owner-only plugin toggle, prefix toggle and post-wizard callbacks. */
export async function handleWaifuCallback(callback, chatId, user, data) {
  if (data.startsWith('sec:')) {
    if (!user || !chatId) return true;
    const parts = data.split(':');
    const token = parts[1] ?? '';
    const action = parts[2] ?? '';
    const version = Number(parts[3] ?? 0) || 0;
    if (!/^[a-f0-9]{12}$/.test(token)) { await toast(callback, 'Panel expired. Open /secretary again.', true); return true; }
    const session = await loadSecretarySession(user.id);
    if (!session || session.token !== token) { await toast(callback, 'Panel expired. Open /secretary again.', true); return true; }
    if (session.version !== version) { await toast(callback, 'Panel expired. Open /secretary again.', true); return true; }
    if (chatId !== user.id) { await toast(callback, 'This panel is private.', true); return true; }

    const settings = await secretarySettings(user.id);
    const deepLink = await secretaryDeepLink().catch(() => '');
    let view = secretaryPanelView(settings, session, deepLink);
    let notice = null;

    if (action === 'group') {
      const next = !settings.group;
      await setSecretarySetting(user.id, 'group', next);
      if (!next) await setSecretaryEnabled(user.id, false);
      notice = `✅ Groups ${next ? 'on' : 'off'}.`;
    } else if (action === 'business') {
      const next = !settings.business;
      if (next && !(await aiConfigured())) { await toast(callback, 'The bot owner must configure the AI provider first.', true); return true; }
      await setSecretarySetting(user.id, 'business', next);
      if (!next) await setBusinessSecretaryEnabled(user.id, false);
      notice = `✅ Personal DM ${next ? 'on' : 'off'}.`;
    } else if (action === 'memory') {
      const next = !settings.memory;
      await setSecretarySetting(user.id, 'memory', next);
      if (!next) await setBusinessMemoryEnabled(user.id, false);
      notice = `✅ Memory ${next ? 'on' : 'off'}.`;
    } else if (action === 'clear') {
      await dropMemory(user.id);
      await setBusinessMemoryEnabled(user.id, false);
      await setSecretarySetting(user.id, 'memory', false);
      notice = '✅ Memory cleared.';
    } else if (action === 'typing') {
      await setSecretarySetting(user.id, 'typing', !settings.typing);
      notice = '✅ Typing indicator updated.';
    } else if (action === 'quote') {
      await setSecretarySetting(user.id, 'quote', !settings.quote);
      notice = '✅ Reply quoting updated.';
    } else if (action === 'refresh') {
      notice = '✅ Refreshed.';
    } else if (action === 'info') {
      await toast(callback, 'Connect the bot in Telegram Business and allow replies. Messages and optional memory go to the AI provider.', true);
      return true;
    } else if (action === 'stats') {
      const stats = await secretaryStats(user.id);
      await toast(callback, `Replies held: ${stats.replies} · quick replies: ${stats.quickReplies}.`, true);
      return true;
    } else if (action === 'premium') {
      await toast(callback, 'Use /pinfo to view your tier or /buypremium for Summon Bot Premium. Secretary controls do not require a separate plan.', true);
      return true;
    } else if (action === 'pack') {
      await saveSecretarySession(user.id, { ...session, version: session.version + 1, pending: 'pack' });
      await sendCard(chatId, '#### 🧩 Sticker pack\n<blockquote>Send your <code>https://t.me/addstickers/…</code> link in this chat. The pack is used for personal DM replies.\nSend <code>/secretary</code> to cancel.</blockquote>');
      await toast(callback, 'Send me the sticker pack link.');
      return true;
    } else if (action === 'remove') {
      if (!settings.pack) { await toast(callback, 'No sticker pack is set.', true); return true; }
      await setSecretarySetting(user.id, 'pack', '');
      notice = '✅ Sticker pack removed.';
    } else if (action === 'test') {
      const result = await askAI({
        prompt: 'Say hello in one short sentence.',
        system: secretarySystemPrompt(settings),
      });
      if (!result.ok) { await toast(callback, result.error, true); return true; }
      await say(user.id, `#### 💬 Secretary test\n<blockquote>${esc(result.answer)}</blockquote>`).catch(() => undefined);
      await toast(callback, 'Test sent.');
      return true;
    } else if (action === 'tones') {
      view = secretaryTonesView(settings, session);
    } else if (action === 'languages') {
      view = secretaryLanguagesView(settings, session);
    } else if (action === 'quick') {
      view = secretaryQuickView(await secretaryQuickReplies(user.id), session);
    } else if (action === 'back') {
      view = secretaryPanelView(settings, session, deepLink);
    } else if (action === 'qadd') {
      await saveSecretarySession(user.id, { ...session, version: session.version + 1, pending: 'quick' });
      await sendCard(chatId, '#### ⚡ Quick replies\n<blockquote>Send the trigger text you want to answer instantly. The next message you send is stored as the trigger.</blockquote>');
      await toast(callback, 'Send me the trigger text.');
      return true;
    } else if (action === 'qclear') {
      view = secretaryQuickView(await secretaryQuickReplies(user.id), session, true);
    } else if (action === 'qconfirm') {
      await setSecretaryQuickReplies(user.id, []);
      notice = '✅ Quick replies removed.';
    } else if (action.startsWith('qd')) {
      const index = Number(action.slice(2));
      const quick = await secretaryQuickReplies(user.id);
      if (Number.isInteger(index) && index >= 0 && index < quick.length) {
        quick.splice(index, 1);
        await setSecretaryQuickReplies(user.id, quick);
      }
      notice = '✅ Quick reply removed.';
    } else if (action.startsWith('t_')) {
      const tone = action.slice(2);
      if (!(tone in SECRETARY_TONES)) { await toast(callback, 'Unknown tone.', true); return true; }
      await setSecretarySetting(user.id, 'tone', tone);
      notice = `✅ Tone set to ${tone}.`;
    } else if (action.startsWith('l_')) {
      const language = action.slice(2);
      if (!(language in SECRETARY_LANGUAGES)) { await toast(callback, 'Unknown language.', true); return true; }
      await setSecretarySetting(user.id, 'language', language);
      notice = `✅ Language set to ${SECRETARY_LANGUAGES[language]}.`;
    } else {
      await toast(callback, 'This panel control is invalid or expired.', true);
      return true;
    }

    const fresh = await secretarySettings(user.id);
    const finalView = (action === 'tones' || action === 'languages' || action === 'quick'
      || action === 'back' || action === 'qclear')
      ? view
      : secretaryPanelView(fresh, session, await secretaryDeepLink().catch(() => ''));
    await renderSecretaryView(callback, chatId, finalView);
    await toast(callback, notice ?? 'Saved.');
    return true;
  }
  if (data === 'prefix:on' || data === 'prefix:off' || data === 'prefix:refresh') {
    if (!(await isOwner(store, user.id))) { await toast(callback, 'This owner panel is private.', true); return true; }
    if (data !== 'prefix:refresh') {
      await store.metaSet('plaincmd', data === 'prefix:on' ? '1' : '0').catch(() => undefined);
      await audit('Prefix-free commands', `${data === 'prefix:on' ? 'on' : 'off'} · by ${user.id}`).catch(() => undefined);
    }
    const on = (await store.metaGet('plaincmd').catch(() => null)) === '1';
    const panel = prefixControlPanel(on);
    await editPanel(callback, chatId, panel.body, panel.keyboard);
    await toast(callback, data === 'prefix:refresh' ? 'Setting saved.' : '✅ Setting saved.');
    return true;
  }
  if (data.startsWith('postconfirm:')) {
    const parts = data.split(':');
    const token = parts[1] ?? '';
    const nonce = parts[2] ?? '';
    if (!/^[a-f0-9]{12}$/.test(token) || !/^[a-f0-9]{12}$/.test(nonce)) {
      await toast(callback, 'Invalid confirmation.', true);
      return true;
    }
    const state = await store.getState(user.id, chatId).catch(() => null);
    if (!state || state.action !== 'post_composer') { await toast(callback, 'This confirmation expired or the draft changed.', true); return true; }
    let session;
    try { session = JSON.parse(state.data); } catch { session = null; }
    if (!session || session.confirm !== nonce || !session.target || session.step) {
      await toast(callback, 'This confirmation expired or the draft changed.', true);
      return true;
    }
    session.confirm = null;
    await savePostSession(user.id, chatId, session);
    try {
      const target = await postAuthorize(session.target, user.id);
      await deliverPost(target.id, session);
    } catch (err) {
      await toast(callback, `Publishing failed or access changed. No automatic retry was made; check the destination before trying again. ${err?.message ?? ''}`.trim(), true);
      return true;
    }
    await store.deleteState(user.id, chatId).catch(() => undefined);
    await audit('Post published', `→ ${session.target.id} · by ${user.id}`).catch(() => undefined);
    await say(chatId, '#### ✅ Post composer\n<blockquote>Post sent to the selected destination.</blockquote>');
    await toast(callback, 'Published.');
    return true;
  }
  if (data.startsWith('post:')) {
    const parts = data.split(':');
    const token = parts[1] ?? '';
    const action = parts[2] ?? '';
    if (!/^[a-f0-9]{12}$/.test(token)) { await toast(callback, 'This draft expired. Run /post again.', true); return true; }
    const state = await store.getState(user.id, chatId).catch(() => null);
    if (!state || state.action !== 'post_composer') { await toast(callback, 'This draft expired. Run /post again.', true); return true; }
    let session;
    try { session = JSON.parse(state.data); } catch { session = null; }
    if (!session || session.token !== token) { await toast(callback, 'This draft expired. Run /post again.', true); return true; }

    if (action === 'cancel') {
      await store.deleteState(user.id, chatId).catch(() => undefined);
      await say(chatId, '#### 🗑️ Post composer\n<blockquote>Draft discarded.</blockquote>');
      await toast(callback, 'Draft discarded.');
      return true;
    }
    if (action === 'back') {
      session.step = null;
      session.confirm = null;
      await savePostSession(user.id, chatId, session);
      await sendCard(chatId, '#### ↩️ Post composer\n<blockquote>Current prompt closed; your draft is unchanged.</blockquote>', postKeyboard(token));
      await toast(callback, 'Prompt closed.');
      return true;
    }
    if (action === 'status') {
      await sendCard(chatId, postStatusCard(session), postKeyboard(token));
      await toast(callback, 'Draft status.');
      return true;
    }
    if (POST_STEPS.includes(action)) {
      session.step = action;
      session.confirm = null;
      await savePostSession(user.id, chatId, session);
      await sendCard(chatId, `${postPreviewCard(session)}\n<blockquote><b>Next</b> · ${postStepPrompt(action)}</blockquote>`, postKeyboard(token));
      await toast(callback, `Editing the ${action}.`);
      return true;
    }
    if (!session.text) {
      await toast(callback, 'Add text before previewing or publishing.', true);
      return true;
    }
    if (session.step) {
      await toast(callback, 'Finish the current reply first.', true);
      return true;
    }
    if (action === 'preview') {
      try {
        await deliverPost(chatId, session);
        await say(chatId, '#### 👀 Post composer\n<blockquote>Preview sent above. Nothing was published; you may keep it as a draft.</blockquote>');
      } catch {
        await say(chatId, '#### ⚠️ Post composer\n<blockquote>Preview failed. Check the photo and button settings, then try again.</blockquote>');
      }
      await toast(callback, 'Preview sent.');
      return true;
    }
    if (!session.target) {
      await toast(callback, 'Choose and verify a destination first.', true);
      return true;
    }
    if (action === 'publish') {
      const nonce = newToken();
      session.confirm = nonce;
      await savePostSession(user.id, chatId, session);
      try {
        await deliverPost(chatId, session);
      } catch {
        session.confirm = null;
        await savePostSession(user.id, chatId, session);
        await say(chatId, '#### ⚠️ Post composer\n<blockquote>Preview failed; nothing was published.</blockquote>');
        await toast(callback, 'Preview failed.', true);
        return true;
      }
      await sendCard(chatId, `#### ⚠️ Confirm publish\n<blockquote>Send the preview above to <b>${esc(session.target.title)}</b> (<code>${session.target.id}</code>)?</blockquote>`, {
        inline_keyboard: [[
          { text: '🚀 Confirm publish', callback_data: `postconfirm:${token}:${nonce}`, style: 'danger' },
          { text: 'Cancel', callback_data: `post:${token}:cancel`, style: 'primary' },
        ]],
      });
      await toast(callback, 'Confirm the publish.');
      return true;
    }
    await toast(callback, 'Invalid control.', true);
    return true;
  }
  return false;
}

/** Social invitation callback (`fun:<token>:accept|decline|cancel`). */
/** WordSeek controls (`wordseek:rules`, `wordseek:hint:<token>:<n>`). */
/** WordSeek suggestion review (`wordseek:suggestion:approve|reject:<word>`). */
/** Prefix-free command support (owner toggle, private chats only). */
const PLAIN_COMMANDS = ['balance', 'bal', 'daily', 'spin', 'collection', 'harem', 'profile', 'me', 'quests',
  'achievements', 'badges', 'top', 'rank', 'shop', 'market', 'inv', 'help', 'menu', 'sips',
  'streak', 'weekly', 'premium', 'hclaim', 'sets', 'value', 'jackpot', 'exchange', 'referrals'];

export async function plainCommandName(text) {
  if (!text || text.startsWith('/')) return null;
  if ((await store.metaGet('plaincmd').catch(() => null)) !== '1') return null;
  const token = text.trim().split(/\s+/)[0].toLowerCase();
  return PLAIN_COMMANDS.includes(token) ? token : null;
}


