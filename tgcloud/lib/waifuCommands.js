// Waifu plugin commands — the Fiona / Waifu feature set ported onto the
// tgcloud runtime: WordSeek puzzles, fun reactions & social invitations,
// couple cards, the Unicode font styler, sticker tools and the AI assistant.
// `handleWaifuCommand` returns true when it consumed the command.
import { api } from 'sdk';
import db from 'sdk/db';
import { store, say, sendRich, toast, now, isOwner, hasPerm, audit, getBotUsername, editPanel, isActiveMember } from './core.js';
import { escapeHtml as esc, btn } from './ui.js';
import { cardHeading, eyebrow, mdEscape, note, section, statTable, table } from './rich.js';
import {
  FUN_DIRECT_COMMANDS, FUN_IMAGE_COMMANDS, FUN_REQUEST_COMMANDS, IMAGE_CATEGORIES, ACTION_CATEGORIES,
  DIRECT_ACTIONS, REQUESTED_ACTIONS, REACTION_IMAGES, REQUEST_TTL_SECONDS,
  activeMembers, compatibilityScore, coupleCard, createRequest, deleteRequest, directActionCard, funMention,
  getRequest, newToken, personalCouple, pickCouple, reactionMedia, requestCard, requestResultCard,
  showcasePanel,
} from './fun.js';
import {
  FONT_MAX_TEXT_LENGTH, FONT_PAGE_SIZE, STYLE_LABELS, STYLE_ALIASES, applyStyle, fontStyleNames,
} from './fonts.js';
import {
  WORDSEEK_IDLE_SECONDS, WORDSEEK_MAX_GUESSES, WORDSEEK_PERIODS,
  isWordseekGuess, normalizeGuess, wordseekAnswer, wordseekFeedback, wordseekLevel, wordseekPoints,
  wordseekStore,
} from './wordseek.js';
import {
  captionPhoto, exportStickerFile, parseQuoteOptions, quoteCard,
  stickerFromMessage, stickerIdCard, stickerInfo,
  stickerInfoCard, stickerPackKeyboard,
} from './stickers.js';
import {
  aiConfigured, aiModel, aiSetEndpoint, aiSettings, askAI, automationEnabled, automationIntent,
  businessMemoryEnabled, businessSecretaryEnabled, dropMemory, groupChatEnabled,
  groupSettingsSnapshot, lookupChat, memoryAppend, memoryEnabled, memorySnapshot, researchAsk,
  secretaryEnabled, secretaryQuickReplies, secretarySettings, secretaryStats, secretarySystemPrompt,
  setAutomationEnabled, setBusinessMemoryEnabled, setBusinessSecretaryEnabled,
  setGroupChatEnabled, setMemoryEnabled, setSecretaryEnabled, setSecretaryQuickReplies,
  setSecretarySetting, tginfoCard, SECRETARY_LANGUAGES, SECRETARY_TONES,
} from './ai.js';

export const PLUGINS = [
  {
    key: 'wordseek', name: 'WordSeek', emoji: '🔍', version: '1.0.0',
    desc: 'Group word puzzles — /new, /hint, /leaderboard, /suggestword',
    commands: ['new', 'new4', 'new5', 'new6', 'hint', 'wordend', 'leaderboard', 'myscore', 'suggestword'],
    tags: ['game', 'group'],
  },
  {
    key: 'fun', name: 'Fun & social', emoji: '🎉', version: '1.0.0',
    desc: 'Reactions, hug/kiss/cuddle invitations, couple cards',
    commands: ['hug', 'kiss', 'cuddle', 'pat', 'highfive', 'slap', 'bonk', 'couple', 'mycouple', 'waifus'],
    tags: ['social', 'group'],
  },
  {
    key: 'fonts', name: 'Font styler', emoji: '🔤', version: '1.0.0',
    desc: 'Unicode text styles — /font, /style',
    commands: ['font', 'fonts', 'style', 'stylepreview'],
    tags: ['fun', 'text'],
  },
  {
    key: 'stickers', name: 'Sticker tools', emoji: '🏷️', version: '1.0.0',
    desc: 'Sticker IDs, file export, quotes — /stickerinfo, /getsticker, /q',
    commands: ['stickerinfo', 'getsticker', 'q', 'quote', 'meme'],
    tags: ['media'],
  },
  {
    key: 'ai', name: 'AI assistant', emoji: '🤖', version: '1.0.0',
    desc: 'Opt-in assistant — /ask, /tginfo, /aimemory (owner configures /aiapi)',
    commands: ['ask', 'chat', 'agent', 'tginfo', 'aimemory', 'aiapi', 'chatbot', 'automation'],
    tags: ['ai', 'owner'],
  },
];

const WORDSEEK_USAGE = `${eyebrow('wordseek')}\n## 🔍 WordSeek
<blockquote><b>ᴛʜᴇ ᴜʟᴛɪᴍᴀᴛᴇ ᴡᴏʀᴅ ɢᴜᴇssɪɴɢ ᴄʜᴀʟʟᴇɴɢᴇ</b></blockquote>
🎮 <b>ʜᴏᴡ ᴛᴏ ᴘʟᴀʏ</b>
• <code>/new</code> or <code>/new5</code> for five letters; <code>/new4</code> or <code>/new6</code> for other lengths.
• Send a dictionary word as your guess. Up to <b>30</b> guesses.
• 🟩 right letter &amp; spot · 🟨 right letter, wrong spot · 🟥 not in word

⚡ <b>ᴄᴏɴᴛʀᴏʟs</b>
<code>/hint</code> — reveal one letter (−5 points)
<code>/wordend</code> — end this game
<code>/leaderboard [today|week|month|year|all]</code> · <code>/myscore</code>
<code>/suggestword &lt;word&gt;</code> — suggest a 4–6 letter word for owner review
<i>Owner: /wordseek suggestions in private to review the queue.</i>`;

export const FUN_USAGE = `${eyebrow('fun & social')}\n## 🎉 Fun &amp; social
<blockquote><b>Reactions</b> · reply to a member or use <code>/&lt;command&gt; @username</code></blockquote>
🤗 <code>/hug</code> 💞 <code>/kiss</code> 🥰 <code>/cuddle</code> — consent-first invitations
🤗 <code>/pat</code> 🙌 <code>/highfive</code> 👋 <code>/slap</code> 🔨 <code>/bonk</code> 🦵 <code>/kickk</code> 👉 <code>/poke</code> 👋 <code>/wave</code>
💞 <code>/couple</code> — today's playful pair (reply to pick your own)
💞 <code>/mycouple</code> — your daily partner

<blockquote><b>Anime images</b> · SFW</blockquote>
<code>/waifus</code> <code>/neko</code> <code>/shinobu</code> <code>/megumin</code> <code>/bully</code> <code>/cry</code> <code>/awoo</code> <code>/lick</code> <code>/smug</code> <code>/yeet</code> <code>/blush</code> <code>/smile</code> <code>/handhold</code> <code>/nom</code> <code>/bite</code> <code>/glomp</code> <code>/happy</code> <code>/wink</code> <code>/dance</code> <code>/cringe</code>`;

export const STICKER_USAGE = `${eyebrow('sticker tools')}\n## 🏷️ Sticker tools
<blockquote><b>/stickerid</b> — a sticker's Telegram file IDs
<b>/stickerinfo</b> <b>/stinfo</b> — format, dimensions, emoji, pack, IDs
<b>/getsticker</b> — export the original static/animated/video sticker file
<b>/stickerfile</b> — same export, original container
<b>/getvideo</b> <b>/getvidsticker</b> — export a video sticker's file
<b>/q</b> <b>/qr</b> — quote a replied-to message as a card
<b>/mmf top;bottom [-back color]</b> — caption a photo or static sticker</blockquote>
<i>Reply to a sticker (or photo) with the command. The serverless runtime has no rasteriser, so exports keep their original WebP/WebM container and quotes are rich-text cards.</i>`;

export const AI_USAGE = `${eyebrow('assistant')}\n## 🤖 Nyxa assistant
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

async function pluginEnabled(key) {
  return (await store.metaGet(`plugin:${key}`).catch(() => null)) !== '0';
}

async function sendCard(chatId, markdown, keyboard) {
  return sendRich(chatId, markdown, keyboard).catch(() => say(chatId, markdown));
}

function wordseekKeyboard(game) {
  return {
    inline_keyboard: [[
      btn('💡 Hint · −5', `wordseek:hint:${game.token}:${game.hints.length}`, { style: 'primary', icon: 'dice' }),
      btn('❓ How to play', 'wordseek:rules', { style: 'primary', icon: 'wordseek' }),
    ]],
  };
}

function knownPositions(game) {
  const known = new Set(game.hints);
  for (const previous of game.guesses) {
    for (let i = 0; i < previous.length; i += 1) if (previous[i] === game.word[i]) known.add(i);
  }
  return known;
}

function gameCard(game, footer = null) {
  const statusLabel = { active: 'In play', solved: 'Solved', ended: 'Ended' }[game.status] ?? 'Finished';
  const remaining = Math.max(0, WORDSEEK_MAX_GUESSES - game.guesses.length);
  const visible = game.guesses.slice(-10);
  const known = knownPositions(game);
  const slots = Array.from({ length: game.length }, (_, i) => (known.has(i) ? game.word[i].toUpperCase() : '·')).join(' ');
  const colors = { correct: '🟩', present: '🟨', absent: '🟥' };
  const rows = visible.map((guess, idx) => {
    const number = game.guesses.length - visible.length + idx + 1;
    const marks = wordseekFeedback(guess, game.word).map((m) => colors[m]).join('');
    return `\`${String(number).padStart(2, '0')}\`  \`${marks}\`  \`${mdEscape(guess.toUpperCase())}\``;
  });
  const board = rows.length ? rows.join('\n') : '_Your board is empty — send a word to begin._';
  const lines = [
    eyebrow('wordseek'),
    cardHeading('WordSeek', '🔍'),
    statTable([
      ['🔤 Mode', `${game.length}-letter`],
      ['🎚 Level', String(game.level)],
      ['📊 Status', statusLabel],
      ['🎯 Guesses', `${game.guesses.length}/${WORDSEEK_MAX_GUESSES}`],
      ['⏳ Remaining', String(remaining)],
    ]),
    section('Known letters', '🔤'),
    `\`${slots}\``,
    section('Guess board', '📋'),
    board,
  ];
  if (game.guesses.length > visible.length) lines.push(`_Showing the latest ${visible.length} guesses._`);
  lines.push(note('🟩 right spot · 🟨 wrong spot · 🟥 not used'));
  if (game.hints.length) {
    const hints = [...game.hints].sort((a, b) => a - b)
      .map((i) => `#${i + 1} **${mdEscape(game.word[i].toUpperCase())}**`).join(' · ');
    lines.push(note(`💡 **Clues** · ${hints} _(−5 points each)_`));
  }
  if (game.status === 'active') {
    lines.push(note(`🎯 **Next solve** · ${wordseekPoints(game.guesses.length + 1, game.hints.length)} points`));
  }
  if (footer) lines.push(note(footer));
  else if (game.status === 'active') lines.push(note('Send a word to guess · /hint for a clue'));
  return lines.join('\n');
}

function scoresCard(scores, title) {
  if (!scores.length) {
    return [eyebrow('leaderboard'), cardHeading(title, '🏆'), note('No scores yet. Start a puzzle and solve it to claim the first place!')].join('\n');
  }
  const rows = scores.map((score, i) => [`#${i + 1}`, mdEscape(score.name), String(score.points)]);
  return [
    eyebrow('leaderboard'),
    cardHeading(title, '🏆'),
    table(['#', 'Player', 'Points'], rows),
  ].join('\n');
}

async function revealHint(chatId, game) {
  const available = Array.from({ length: game.length }, (_, i) => i).filter((i) => !knownPositions(game).has(i));
  if (!available.length) return null;
  const index = available[Math.floor(Math.random() * available.length)];
  game.hints.push(index);
  game.lastActivity = now();
  await wordseekStore.putGame(game);
  await sendCard(chatId, gameCard(game, `💡 **Hint** · position ${index + 1} is **${mdEscape(game.word[index].toUpperCase())}** · −5 points.`), wordseekKeyboard(game));
  return index;
}

// ------------------------------------------------------------------ WordSeek
async function startWordseek(chatId, length) {
  const t = now();
  let progress = await wordseekStore.getProgress(chatId);
  if (t - Number(progress.lastPlayed || 0) >= WORDSEEK_IDLE_SECONDS) progress = { wins: 0, lastPlayed: t };
  const level = wordseekLevel(progress.wins);
  const recent = await wordseekStore.getHistory(chatId);
  const extra = await wordseekStore.approvedWords(length).catch(() => []);
  const answer = wordseekAnswer(length, level, recent, extra);
  const game = {
    chatId, word: answer, token: newToken(), length, level,
    guesses: [], hints: [], status: 'active', startedAt: t, lastActivity: t,
  };
  await wordseekStore.putGame(game);
  await wordseekStore.setProgress(chatId, { wins: Number(progress.wins) || 0, lastPlayed: t });
  await wordseekStore.addHistory(chatId, answer, t).catch(() => undefined);
  await sendCard(chatId, gameCard(game, 'Send a single word as your guess. Use `/hint` for a clue.'), wordseekKeyboard(game));
}

async function wordseekCommand(message, user, chat, args, commandName) {
  const chatId = chat.id;
  const tokens = String(args ?? '').trim().split(/\s+/).filter(Boolean);
  // `/wordseek <action>` carries the action in the arguments; the dedicated
  // commands (/hint, /new5, /leaderboard, …) carry it in the command name.
  const action = commandName && commandName !== 'wordseek'
    ? String(commandName).toLowerCase()
    : (tokens[0] ?? 'start').toLowerCase();
  const rest = commandName && commandName !== 'wordseek' ? tokens : tokens.slice(1);

  if (action === 'suggest' || action === 'suggestword') {
    const word = (rest[0] ?? '').trim();
    if (!word) { await say(chatId, '## 📝 WordSeek\n<blockquote>Use <code>/suggestword &lt;word&gt;</code>.</blockquote>'); return; }
    try { wordseekStore.normalizeSuggestion(word); } catch {
      await say(chatId, '## 📝 WordSeek\n<blockquote>Suggest one ASCII word of 4, 5, or 6 letters.</blockquote>'); return;
    }
    const last = Number(await store.metaGet(`wordseek:suggestcd:${user.id}`).catch(() => null)) || 0;
    const t = now();
    if (last && t - last < 3600) {
      const left = 3600 - (t - last);
      await say(chatId, `${eyebrow('wordseek')}\n## ⏳ WordSeek\n<blockquote>Please wait <code>${Math.floor(left / 60)}m ${left % 60}s</code> before suggesting another word.</blockquote>`);
      return;
    }
    const res = await wordseekStore.submitSuggestion({ word, userId: user.id, nowSec: t });
    await store.metaSet(`wordseek:suggestcd:${user.id}`, String(t)).catch(() => undefined);
    const text = res.created
      ? `${eyebrow('wordseek')}\n## 📝 WordSeek suggestion saved\n<blockquote><code>${esc(word.toLowerCase())}</code> was added to the owner review queue.</blockquote>`
      : res.status === 'pending'
        ? '## ℹ️ WordSeek\n<blockquote>That word is already in the review queue.</blockquote>'
        : `${eyebrow('wordseek')}\n## ℹ️ WordSeek\n<blockquote>That word has already been reviewed (${esc(res.status)}).</blockquote>`;
    await say(chatId, text);
    return;
  }

  if (action === 'suggestions') {
    if (!(await isOwner(store, user.id))) {
      await say(chatId, '## 🔒 WordSeek\n<blockquote>Only the configured bot owner can review suggestions.</blockquote>'); return;
    }
    if (isGroupChat(chat)) {
      await say(chatId, '## 🔒 WordSeek\n<blockquote>Open a private chat with the bot to review pending suggestions.</blockquote>'); return;
    }
    const pending = await wordseekStore.pendingSuggestions(10);
    if (!pending.length) {
      await say(chatId, '## 📝 WordSeek\n<blockquote>There are no pending word suggestions.</blockquote>'); return;
    }
    const lines = pending.map((p) => `<code>${esc(p.word)}</code> · ${p.length} letters · by <code>${p.suggestedBy}</code>`);
    const keyboard = {
      inline_keyboard: pending.map((p) => [
        btn(`✅ ${p.word}`, `wordseek:suggestion:approve:${p.word}`, { style: 'success', icon: 'wordseek' }),
        btn('❌', `wordseek:suggestion:reject:${p.word}`, { style: 'danger' }),
      ]),
    };
    await sendCard(chatId, `${eyebrow('wordseek')}\n## 📝 Pending WordSeek suggestion\n<blockquote>${lines.join('\n')}</blockquote>`, keyboard);
    return;
  }

  if (!isGroupChat(chat)) {
    await say(chatId, WORDSEEK_USAGE);
    return;
  }

  if (['leaderboard', 'top', 'scores'].includes(action)) {
    let period = 'all';
    let scope = 'chat';
    let length = null;
    for (const token of rest) {
      const lower = token.toLowerCase();
      if (WORDSEEK_PERIODS.includes(lower)) period = lower;
      else if (lower === 'global' || lower === 'all-chats') scope = 'global';
      else if (lower === 'chat' || lower === 'group') scope = 'chat';
      else if (['4', '5', '6'].includes(lower)) length = Number(lower);
      else { await say(chatId, WORDSEEK_USAGE); return; }
    }
    const scores = await wordseekStore.leaderboard({ chatId, period, scope, length, limit: 10, nowSec: now() });
    let title = `WORDSEEK · ${scope.toUpperCase()} · ${period.toUpperCase()}`;
    if (length) title += ` · ${length} LETTERS`;
    await say(chatId, scoresCard(scores, title));
    return;
  }

  if (action === 'myscore' || action === 'me' || action === 'stats') {
    let length = null;
    if (rest.length === 1 && ['4', '5', '6'].includes(rest[0])) length = Number(rest[0]);
    else if (rest.length > 0) { await say(chatId, WORDSEEK_USAGE); return; }
    const stats = await wordseekStore.userStats({ chatId, userId: user.id, length });
    const label = length ? `${length}-letter ` : '';
    if (action === 'stats') {
      if (!stats.solves) { await say(chatId, [eyebrow('your stats'), cardHeading('Your WordSeek stats', '📊'), note('No solved puzzles yet. Solve one to start your stats!')].join('\n')); return; }
      await say(chatId, [
        eyebrow('your stats'),
        cardHeading('Your WordSeek stats', '📊'),
        statTable([
          [`${label}Puzzles solved`, String(stats.solves)],
          ['Total points', String(stats.points)],
          ['Average', `${stats.average.toFixed(1)} points per solve`],
          ['Best solve', `${stats.best} points`],
        ]),
      ].join('\n'));
      return;
    }
    await say(chatId, [
      eyebrow('your score'),
      cardHeading('Your WordSeek score', '🏆'),
      note(`**${label}all-time score** · ${stats.points}`),
    ].join('\n'));
    return;
  }

  const t = now();
  const game = await wordseekStore.activeGame(chatId, t);

  if (action === 'hint') {
    if (!game) { await say(chatId, '## 💡 WordSeek\n<blockquote>Start a puzzle first with <code>/wordseek</code>.</blockquote>'); return; }
    await revealHint(chatId, game);
    return;
  }
  if (action === 'end' || action === 'wordend') {
    if (!game) { await say(chatId, '## 🔍 WordSeek\n<blockquote>There is no active WordSeek puzzle in this group.</blockquote>'); return; }
    game.status = 'ended';
    await wordseekStore.deleteGame(chatId);
    await say(chatId, gameCard(game, `Puzzle ended. The word was **${mdEscape(game.word.toUpperCase())}**.`));
    return;
  }
  if (!['start', '4', '5', '6', 'new', 'new4', 'new5', 'new6'].includes(action)) {
    await say(chatId, WORDSEEK_USAGE);
    return;
  }
  if (game) {
    await say(chatId, '## ⚠️ WordSeek\n<blockquote>A puzzle is already active here. Guess the word, or use <code>/wordend</code>.</blockquote>');
    return;
  }
  if (rest.length > 0) { await say(chatId, WORDSEEK_USAGE); return; }
  let length = 5;
  if (action === 'new4' || action === '4') length = 4;
  else if (action === 'new5' || action === '5') length = 5;
  else if (action === 'new6' || action === '6') length = 6;
  await startWordseek(chatId, length);
}

/** Plain-text WordSeek guess. Returns true when the message was a guess. */
export async function handleWordseekGuess(message, user, chat) {
  if (!isGroupChat(chat) || !user || message.from?.is_bot) return false;
  const text = String(message.text ?? '').trim();
  if (!text || text.startsWith('/')) return false;
  const guess = normalizeGuess(text);
  if (!guess) return false;
  const chatId = chat.id;
  const t = now();
  const game = await wordseekStore.activeGame(chatId, t);
  if (!game) return false;
  if (guess.length !== game.length || !/^[a-z]+$/.test(guess)) return false;
  if (guess !== game.word && !isWordseekGuess(guess, game.length)) {
    const last = Number(await store.metaGet(`wordseek:invalid:${chatId}`).catch(() => null)) || 0;
    if (t - last >= 15) {
      await store.metaSet(`wordseek:invalid:${chatId}`, String(t)).catch(() => undefined);
      await say(chatId, `${eyebrow('wordseek')}\n## ℹ️ WordSeek\n<blockquote><code>${esc(guess)}</code> is not in the ${game.length}-letter dictionary.</blockquote>`).catch(() => undefined);
    }
    return false;
  }
  if (game.guesses.includes(guess)) {
    await say(chatId, '## 🔁 WordSeek\n<blockquote>That word was already guessed. Try a different one.</blockquote>').catch(() => undefined);
    return true;
  }
  game.guesses.push(guess);
  game.lastActivity = t;
  if (guess === game.word) {
    game.status = 'solved';
    await wordseekStore.deleteGame(chatId);
    const points = wordseekPoints(game.guesses.length, game.hints.length);
    const name = user.firstName || user.first_name || 'Player';
    const progress = await wordseekStore.getProgress(chatId);
    await wordseekStore.setProgress(chatId, { wins: Number(progress.wins || 0) + 1, lastPlayed: t });
    await wordseekStore.recordScore({ chatId, userId: user.id, name, points, length: game.length, ts: t });
    await sendCard(chatId, gameCard(game, `**${mdEscape(name)}** found **${mdEscape(game.word.toUpperCase())}** in ${game.guesses.length} guess${game.guesses.length === 1 ? '' : 'es'} and earned **${points} points**. The next puzzle advances the group's difficulty after 3 and 7 solves.`));
    return true;
  }
  await wordseekStore.putGame(game);
  if (game.guesses.length >= WORDSEEK_MAX_GUESSES) {
    game.status = 'ended';
    await wordseekStore.deleteGame(chatId);
    await sendCard(chatId, gameCard(game, `No guesses left. The word was **${mdEscape(game.word.toUpperCase())}**. Start again with \`/wordseek\`.`));
    return true;
  }
  await sendCard(chatId, gameCard(game), wordseekKeyboard(game));
  return true;
}

// ---------------------------------------------------------------------- fun
async function sendReactionMedia(chatId, category, captionHtml) {
  const media = await reactionMedia(category);
  if (!media) return false;
  try {
    const isGif = /\.gif$/i.test(media);
    await (isGif ? api.sendAnimation : api.sendPhoto)({
      chat_id: chatId,
      ...(isGif ? { animation: media } : { photo: media }),
      caption: captionHtml,
      parse_mode: 'HTML',
      link_preview_options: { is_disabled: true },
    });
    return true;
  } catch {
    return false;
  }
}

async function funImageCommand(chatId, action) {
  const caption = `<b>${esc(action)} moment</b>\n<i>A little anime reaction for you.</i>`;
  const media = await reactionMedia(IMAGE_CATEGORIES[action]);
  if (media) {
    try {
      const isGif = /\.gif$/i.test(media);
      await (isGif ? api.sendAnimation : api.sendPhoto)({
        chat_id: chatId,
        ...(isGif ? { animation: media } : { photo: media }),
        caption,
        parse_mode: 'HTML',
        link_preview_options: { is_disabled: true },
      });
      return;
    } catch { /* fall through to the notice */ }
  }
  await say(chatId, '## ⚠️ Fun reactions\n<blockquote>The image service is unavailable right now. Please try again later.</blockquote>');
}

async function parseTargetArgs(message, tokens) {
  const replied = message?.reply_to_message?.from;
  if (replied && !replied.is_bot) {
    // The replied member may never have talked to the bot, so fall back to
    // the identity Telegram already gave us.
    const known = await store.getUser(replied.id).catch(() => null);
    return {
      target: {
        id: replied.id,
        firstName: known?.firstName || replied.first_name || replied.title || 'Member',
      },
    };
  }
  const token = (tokens ?? []).find((t) => t && !t.startsWith('/')) ?? '';
  if (!token) return { target: null };
  const target = /^-?\d+$/.test(token) ? await store.getUser(Number(token)) : await store.getUserByUsername(token);
  if (!target) return { target: null };
  // A named target must still be in the chat — Fiona never acts on people
  // who already left the group.
  const chatId = message?.chat?.id;
  if (chatId && message?.chat?.type !== 'private') {
    if (!(await isActiveMember(chatId, target.id).catch(() => false))) return { target: null };
  }
  return { target: { id: target.id, firstName: target.firstName } };
}

async function funDirectCommand(message, user, chatId, action) {
  const tokens = String(message.text ?? '').split(/\s+/).slice(1);
  const { target } = await parseTargetArgs(message, tokens);
  const sender = { id: user.id, firstName: user.firstName || 'Member' };
  if (!target) {
    await say(chatId, `${eyebrow('fun')}\n## 🎉 Fun reactions\n<blockquote>Reply to a group member or use <code>/${action} @username</code>.</blockquote>`);
    return;
  }
  if (target.id === user.id) {
    await say(chatId, '## ⚠️ Fun reactions\n<blockquote>Choose another human group member.</blockquote>');
    return;
  }
  const verb = DIRECT_ACTIONS[action].verb;
  const caption = `<b>${esc(action)} moment</b>\n<i>${funMention(sender)} ${esc(verb)} ${funMention(target)}!</i>`;
  if (await sendReactionMedia(chatId, ACTION_CATEGORIES[action], caption)) return;
  const images = REACTION_IMAGES[action];
  if (images) {
    try {
      await api.sendPhoto({
        chat_id: chatId, photo: images[Math.floor(Math.random() * images.length)],
        caption, parse_mode: 'HTML', link_preview_options: { is_disabled: true },
      });
      return;
    } catch { /* fall through */ }
  }
  await sendCard(chatId, directActionCard(action, sender, target));
}

function requestKeyboard(token) {
  return { inline_keyboard: [
    [
      btn('✅ Accept', `fun:${token}:accept`, { style: 'success', icon: 'fun' }),
      btn('❌ Pass', `fun:${token}:decline`, { style: 'danger' }),
    ],
    [btn('↩️ Withdraw invitation', `fun:${token}:cancel`, { style: 'danger' })],
  ] };
}

async function funRequestCommand(message, user, chatId, action) {
  const tokens = String(message.text ?? '').split(/\s+/).slice(1);
  const { target } = await parseTargetArgs(message, tokens);
  const sender = { id: user.id, firstName: user.firstName || 'Member' };
  if (!target) {
    await say(chatId, `${eyebrow('fun')}\n## 💌 A little kindness\n<blockquote>Reply to a group member with <code>/${action}</code>, or use <code>/${action} @username</code>.</blockquote>`);
    return;
  }
  if (target.id === user.id) {
    await say(chatId, '## 💛 Send kindness outward\n<blockquote>Choose another member for this request.</blockquote>');
    return;
  }
  const spec = REQUESTED_ACTIONS[action];
  const row = await createRequest({
    chatId, senderId: user.id, senderName: sender.firstName,
    targetId: target.id, targetName: target.firstName || 'Member',
    action, emoji: spec.emoji, requestText: spec.requestText, acceptedText: spec.acceptedText,
    messageId: 0, expiresAt: now() + REQUEST_TTL_SECONDS,
  });
  await sendCard(chatId, requestCard(row), requestKeyboard(row.token));
}

async function funCoupleCommand(message, user, chatId, personal) {
  const members = await activeMembers(store, chatId);
  const sender = { id: user.id, firstName: user.firstName || 'Member' };
  if (personal) {
    const pair = personalCouple(chatId, user.id, sender.firstName, members);
    if (!pair) {
      await say(chatId, '## 💞 Your daily duo\n<blockquote>I need another recently active member first. Or reply to someone with <code>/couple</code>.</blockquote>');
      return;
    }
    await say(chatId, coupleCard(pair, { daily: false }));
    return;
  }
  const tokens = String(message.text ?? '').split(/\s+/).slice(1);
  if (tokens.length || message?.reply_to_message) {
    const { target } = await parseTargetArgs(message, tokens);
    if (!target || target.id === user.id) {
      await say(chatId, '## 💞 Choose your duo\n<blockquote>Reply to another group member, or use <code>/couple @username</code>.</blockquote>');
      return;
    }
    await say(chatId, coupleCard([user.id, target.id, sender.firstName, target.firstName || 'Member', compatibilityScore(chatId, user.id, target.id)], { daily: false }));
    return;
  }
  const pair = pickCouple(chatId, members);
  if (!pair) {
    await say(chatId, '## 💞 Couple of the day\n<blockquote>I need at least two recently active members. Ask a few people to say hello, then try again.\nOr reply to one member with <code>/couple</code>.</blockquote>');
    return;
  }
  await say(chatId, coupleCard(pair, { daily: true }));
}

// -------------------------------------------------------------------- fonts
function fontKeyboard(token, page = 0) {
  const styles = fontStyleNames();
  const pages = Math.max(1, Math.ceil(styles.length / FONT_PAGE_SIZE));
  page = Math.max(0, Math.min(page, pages - 1));
  const slice = styles.slice(page * FONT_PAGE_SIZE, (page + 1) * FONT_PAGE_SIZE);
  const rows = [];
  for (let i = 0; i < slice.length; i += 3) {
    rows.push(slice.slice(i, i + 3).map((style) => btn(STYLE_LABELS[style], `font:${token}:${style}`, { icon: 'font' })));
  }
  const nav = [];
  if (page) nav.push(btn('‹ Previous', `font:${token}:previous`, { icon: 'font' }));
  nav.push(btn(`${page + 1} / ${pages}`, `font:${token}:info`, { icon: 'font' }));
  if (page + 1 < pages) nav.push(btn('Next ›', `font:${token}:next`, { icon: 'font' }));
  rows.push(nav);
  rows.push([btn('Close', `font:${token}:close`, { style: 'danger' })]);
  return { inline_keyboard: rows };
}

function fontPreview(text, style) {
  let styled = esc(text);
  try { styled = esc(applyStyle(text, style)); } catch { /* keep plain */ }
  const label = esc(STYLE_LABELS[style] ?? style);
  return [eyebrow('font styler'), `## 🔤 Font Styler`, `<blockquote><b>${label}</b>\n<code>${styled}</code>\n<i>Tap a style to preview it; tap the text to copy. Buttons expire after 30 minutes.</i></blockquote>`].join('\n');
}

function fontUsage() {
  const names = fontStyleNames().map((name) => `<code>${esc(name)}</code>`).join(', ');
  return [eyebrow('font styler'), `## 🔤 Font Styler`, `<blockquote>Use <code>/font &lt;text&gt;</code> (or reply to text with <code>/font</code>) to browse styles. Available names for <code>/style</code>: ${names}.</blockquote>`].join('\n');
}

async function fontCommand(message, user, chatId, args, styleName) {
  const tokens = String(message.text ?? '').split(/\s+/);
  const replyText = message?.reply_to_message?.text ?? message?.reply_to_message?.caption ?? '';
  const text = styleName
    ? (tokens.slice(2).join(' ').trim() || replyText)
    : (tokens.slice(1).join(' ').trim() || replyText);
  if (!text) { await say(chatId, fontUsage()); return; }
  if (text.length > FONT_MAX_TEXT_LENGTH) {
    await say(chatId, [eyebrow('font styler'), `## ⚠️ Font Styler`, `<blockquote>Please keep text to ${FONT_MAX_TEXT_LENGTH} characters or fewer.</blockquote>`].join('\n'));
    return;
  }
  if (styleName) {
    const key = STYLE_ALIASES[styleName.toLowerCase()] ?? styleName.toLowerCase();
    if (!STYLE_LABELS[key]) { await say(chatId, fontUsage()); return; }
    await say(chatId, [eyebrow('font styler'), `## 🔤 Font Styler`, `<blockquote><b>${esc(STYLE_LABELS[key])}</b>\n<code>${esc(applyStyle(text, key))}</code></blockquote>`].join('\n'));
    return;
  }
  const token = newToken().replace(/[^A-Za-z0-9_-]/g, '').slice(0, 16);
  await store.metaSet(`font:${token}`, JSON.stringify({ text, userId: user.id, page: 0, style: 'bold' })).catch(() => undefined);
  await sendCard(chatId, fontPreview(text, 'bold'), fontKeyboard(token, 0));
}

export async function handleFontCallback(callback, chatId, user, data) {
  const parts = String(data).split(':');
  if (parts.length !== 3) return false;
  const [, token, style] = parts;
  const raw = await store.metaGet(`font:${token}`).catch(() => null);
  if (!raw) { await toast(callback, 'This preview expired. Run /font again.', true); return true; }
  let payload;
  try { payload = JSON.parse(raw); } catch { return true; }
  if (payload.userId !== user.id) { await toast(callback, 'Only the person who opened this preview can change it.', true); return true; }
  if (style === 'info') { await toast(callback, 'Choose a font or browse the pages.'); return true; }
  if (style === 'close') {
    await store.metaSet(`font:${token}`, '').catch(() => undefined);
    const msg = callback?.message;
    if (msg?.chat?.id && msg?.message_id) {
      await api.editMessageReplyMarkup({ chat_id: msg.chat.id, message_id: msg.message_id, reply_markup: { inline_keyboard: [] } })
        .catch(() => undefined);
    }
    await toast(callback, 'Preview closed.');
    return true;
  }
  const styles = fontStyleNames();
  const pages = Math.max(1, Math.ceil(styles.length / FONT_PAGE_SIZE));
  let page = payload.page || 0;
  let selected = payload.style || 'bold';
  if (style === 'next' || style === 'previous') {
    page = Math.max(0, Math.min(page + (style === 'next' ? 1 : -1), pages - 1));
  } else {
    selected = STYLE_LABELS[style] ? style : selected;
  }
  if (page === payload.page && selected === payload.style) { await toast(callback, 'Already showing this selection.'); return true; }
  await sendCard(chatId, fontPreview(payload.text, selected), fontKeyboard(token, page));
  await store.metaSet(`font:${token}`, JSON.stringify({ ...payload, page, style: selected })).catch(() => undefined);
  await toast(callback, style === 'next' || style === 'previous' ? 'Page updated.' : `${STYLE_LABELS[selected]} style applied.`);
  return true;
}

// ----------------------------------------------------------------- stickers
async function stickerCommand(message, chatId, action) {
  const sticker = stickerFromMessage(message);
  if (!sticker) {
    await say(chatId, '## 🏷️ Sticker tools\n<blockquote>Reply to a sticker with <code>/stickerinfo</code>, <code>/stickerid</code>, <code>/getsticker</code>, or <code>/stickerfile</code>.</blockquote>');
    return;
  }
  const info = stickerInfo(sticker);
  if (action === 'stickerid') { await sendCard(chatId, stickerIdCard(info)); return; }
  if (action === 'stickerinfo' || action === 'stinfo') {
    await sendCard(chatId, stickerInfoCard(info), stickerPackKeyboard(info) ?? undefined);
    return;
  }
  if (action === 'getsticker' && info.kind !== 'static') {
    // Fiona exports a PNG here; the serverless runtime has no rasteriser, so
    // the original file is the closest equivalent — but the guidance matches.
    await say(chatId, '## ⚠️ Sticker export\n<blockquote>PNG export supports static stickers only. Use <code>/stickerfile</code> to save the original animated or video file.</blockquote>');
    return;
  }
  const label = action === 'getsticker' ? 'Static sticker' : action === 'stickerfile' ? 'Sticker file' : 'Video sticker';
  try {
    await exportStickerFile(chatId, info, { caption: `${label} · <code>${esc(info.fileUniqueId)}</code>` });
  } catch {
    await say(chatId, '## ⚠️ Sticker tools\n<blockquote>That file could not be downloaded (expired or too large).</blockquote>');
  }
}

async function quoteCommand(message, chatId, action, args = '') {
  const reply = message?.reply_to_message;
  if (!reply || (!reply.text && !reply.caption)) {
    await say(chatId, `${eyebrow('quote')}\n## 💬 Quote\n<blockquote>Reply to a message with <code>/${action}</code> to quote it.</blockquote>`);
    return;
  }
  // Fiona's options: `/q [r] [#hex|colour|random]`.
  let options = { nested: action === 'qr', color: null };
  const tokens = String(args ?? '').trim().split(/\s+/).filter(Boolean);
  try {
    options = parseQuoteOptions([...(action === 'qr' ? ['r'] : []), ...tokens]);
  } catch (error) {
    await say(chatId, `${eyebrow('quote')}\n## ⚠️ Quote\n<blockquote>${esc(error.message)}. Try <code>/q [r] [#1b1429|colour|random]</code>.</blockquote>`);
    return;
  }
  await sendCard(chatId, quoteCard({
    text: reply.text ?? reply.caption ?? '',
    author: reply.from?.first_name || reply.from?.title || 'Unknown',
    nested: options.nested ? (reply.reply_to_message?.text ?? reply.reply_to_message?.caption ?? '') : '',
    color: options.color,
  }));
}

/** Colour names accepted by Fiona's `/mmf … -back <colour>`. */
const MEME_BACK_COLORS = {
  black: { hex: '#000000', chip: '⬛' },
  white: { hex: '#ffffff', chip: '⬜' },
  red: { hex: '#ff0000', chip: '🟥' },
  orange: { hex: '#ff7f00', chip: '🟧' },
  yellow: { hex: '#ffff00', chip: '🟨' },
  green: { hex: '#00ff00', chip: '🟩' },
  blue: { hex: '#0000ff', chip: '🟦' },
  purple: { hex: '#800080', chip: '🟪' },
  pink: { hex: '#ffc0cb', chip: '🩷' },
  cyan: { hex: '#00ffff', chip: '🩵' },
  magenta: { hex: '#ff00ff', chip: '🩷' },
  brown: { hex: '#8b4513', chip: '🟫' },
  gray: { hex: '#808080', chip: '🩶' },
  grey: { hex: '#808080', chip: '🩶' },
};

/** Parse Fiona's meme grammar: `top;bottom [-back <colour>]`. */
export function parseMemePayload(raw) {
  const text = String(raw ?? '').trim();
  let background = null;
  let rest = text;
  const back = text.match(/\s+-back\s+(#[0-9a-fA-F]{3,8}|[a-zA-Z]{1,20})\s*$/);
  if (back) {
    background = back[1];
    rest = text.slice(0, back.index).trim();
  }
  const parts = rest.includes(';') ? rest.split(';') : rest.split('|');
  const top = String(parts[0] ?? '').trim().slice(0, 160);
  const bottom = String(parts[1] ?? '').trim().slice(0, 160);
  return { top, bottom, background, separator: rest.includes(';') ? ';' : '|' };
}

/** Resolve a colour name or hex into a chip + hex value, or null when invalid. */
export function resolveMemeColor(value) {
  if (!value) return null;
  const raw = String(value).trim();
  const named = MEME_BACK_COLORS[raw.toLowerCase()];
  if (named) return named;
  if (/^#[0-9a-fA-F]{6}$/.test(raw)) {
    const chip = MEME_BACK_COLORS[Object.entries(MEME_BACK_COLORS).find(([, v]) => v.hex === raw.toLowerCase())?.[0]]?.chip;
    return { hex: raw.toLowerCase(), chip: chip ?? '🎨' };
  }
  return null;
}

async function mmfCommand(message, chatId, args) {
  const reply = message?.reply_to_message;
  const photo = reply?.photo?.length ? reply.photo[reply.photo.length - 1]
    : (message?.photo?.length ? message.photo[message.photo.length - 1] : null);
  const sticker = reply?.sticker ?? message?.sticker;
  const raw = String(args ?? '').trim();
  if (!raw) {
    await say(chatId, '## 🎨 Memify\n<blockquote>Reply to a photo or static sticker with <code>/mmf top;bottom [-back color]</code>.</blockquote>');
    return;
  }
  const { top, bottom, background } = parseMemePayload(raw);
  if (!top && !bottom) {
    await say(chatId, '## 🎨 Memify\n<blockquote>Reply to a photo or static sticker with <code>/mmf top;bottom [-back color]</code>.</blockquote>');
    return;
  }
  let chip = '';
  if (background) {
    const color = resolveMemeColor(background);
    if (!color) {
      await say(chatId, '## ⚠️ Memify\n<blockquote>That is not a colour. Use a hex value like <code>#ff0000</code> or a name like <code>blue</code>.</blockquote>');
      return;
    }
    chip = color.chip;
  }
  if (sticker?.is_video || sticker?.is_animated) {
    await say(chatId, '## ⚠️ Memify\n<blockquote>Reply to a photo or static sticker. Animated stickers are not supported yet.</blockquote>');
    return;
  }
  if (reply?.has_protected_content) {
    await say(chatId, '## 🔒 Memify\n<blockquote>Protected media cannot be edited.</blockquote>');
    return;
  }
  const caption = `${top ? `<b>${esc(top)}</b>\n` : ''}${bottom ? `<b>${esc(bottom)}</b>` : ''}`
    + (chip ? `\n<i>${chip} background ${esc(background)}</i>` : '');
  try {
    if (photo) { await captionPhoto(chatId, photo, caption); return; }
    if (sticker) { await exportStickerFile(chatId, stickerInfo(sticker), { caption }); return; }
  } catch { /* fall through */ }
  await say(chatId, '## 🎨 Memify\n<blockquote>Reply to a photo or static sticker with <code>/mmf top;bottom [-back color]</code>.</blockquote>');
}

// ----------------------------------------------------------------------- AI
async function aiAskCommand(message, user, chat, args, mode) {
  const chatId = chat.id;
  const reply = message?.reply_to_message;
  const replyText = String(reply?.text ?? reply?.caption ?? '').trim();
  const prompt = String(args ?? '').trim() || replyText;
  if (!prompt) {
    await say(chatId, `${eyebrow('assistant')}\n## 💬 Chatbot\n<blockquote>Use <code>/${mode === 'agent' ? 'agent' : 'ask'} &lt;question&gt;</code>, or reply to a text message with <code>/${mode === 'agent' ? 'agent' : 'ask'}</code>.</blockquote>`);
    return;
  }
  if (chat.type !== 'private' && !(await groupChatEnabled(chatId))) {
    await say(chatId, '## 🔒 Chatbot\n<blockquote>An admin must turn on <code>/chatbot on</code> first.</blockquote>');
    return;
  }
  if (!(await aiConfigured())) {
    await say(chatId, '## 🤖 Nyxa assistant\n<blockquote>The assistant is not configured yet. The owner sets it with <code>/aiapi</code>.</blockquote>');
    return;
  }
  const history = (await memoryEnabled(user.id)) ? await memorySnapshot(user.id) : [];
  const result = mode === 'agent' ? await researchAsk(prompt, history) : await askAI({ prompt, history });
  if (!result.ok) {
    await say(chatId, `${eyebrow('assistant')}\n## ⚠️ Nyxa assistant\n<blockquote>${esc(result.error)}</blockquote>`);
    return;
  }
  if (await memoryEnabled(user.id)) {
    await memoryAppend(user.id, { role: 'user', content: prompt }).catch(() => undefined);
    await memoryAppend(user.id, { role: 'assistant', content: result.answer }).catch(() => undefined);
  }
  await say(chatId, `${eyebrow('assistant')}\n## 🤖 Nyxa assistant\n<blockquote>${esc(result.answer)}</blockquote>`);
}

async function aiMemoryCommand(chatId, user, args) {
  const action = String(args ?? '').trim().split(/\s+/)[0].toLowerCase() || 'status';
  if (action === 'on' || action === 'enable') {
    await setMemoryEnabled(user.id, true);
    await say(chatId, '## 🧠 Assistant memory\n<blockquote>Enabled — the assistant will remember this private conversation.</blockquote>');
    return;
  }
  if (action === 'off' || action === 'disable') {
    await setMemoryEnabled(user.id, false);
    await say(chatId, '## 🧠 Assistant memory\n<blockquote>Disabled.</blockquote>');
    return;
  }
  if (action === 'clear' || action === 'reset') {
    await dropMemory(user.id);
    await say(chatId, '## 🧠 Assistant memory\n<blockquote>Cleared — the assistant forgets this conversation.</blockquote>');
    return;
  }
  const enabled = await memoryEnabled(user.id);
  const history = enabled ? await memorySnapshot(user.id) : [];
  await say(chatId, `${eyebrow('assistant')}\n## 🧠 Assistant memory\n<blockquote>Status: <b>${enabled ? 'on' : 'off'}</b>\nTurn it on or off with <code>/aimemory on|off</code>, wipe it with <code>/aimemory clear</code>.\nTurned-off memory is never sent to the provider.\nSaved turns: <code>${history.length / 2}</code></blockquote>`);
}

async function aiGroupToggle(message, user, chat, args) {
  const chatId = chat.id;
  if (!isGroupChat(chat)) {
    await say(chatId, '## 🤖 Nyxa assistant\n<blockquote><code>/chatbot</code> toggles assistant replies in a group.</blockquote>');
    return;
  }
  const action = String(args ?? '').trim().split(/\s+/)[0].toLowerCase() || 'status';
  if (!['on', 'off', 'status'].includes(action)) {
    await say(chatId, '## 🤖 Nyxa assistant\n<blockquote>Use <code>/chatbot on</code>, <code>/chatbot off</code>, or <code>/chatbot status</code>.</blockquote>');
    return;
  }
  if (action === 'on' || action === 'off') {
    if (!(await hasPerm(user.id, 'moderate', chatId))) {
      await say(chatId, '## 🔒 Chatbot\n<blockquote>Only the bot owner or a group admin can change this setting.</blockquote>');
      return;
    }
    if (action === 'on' && !(await aiConfigured())) {
      await say(chatId, '## ⚠️ Chatbot\n<blockquote>Configure the AI provider before enabling the chatbot.</blockquote>');
      return;
    }
    await setGroupChatEnabled(chatId, action === 'on');
  }
  await showAiControls(chatId, 'chatbot');
}

async function aiAutomationCommand(message, user, chat, args) {
  const chatId = chat.id;
  if (!isGroupChat(chat)) {
    await say(chatId, '## ⚡ Automation\n<blockquote>Automation works inside groups — use <code>/automation</code> in a group.</blockquote>');
    return;
  }
  const action = String(args ?? '').trim().split(/\s+/)[0].toLowerCase() || 'status';
  if (!['on', 'off', 'status'].includes(action)) {
    await say(chatId, '## ⚡ Automation\n<blockquote>Use <code>/automation on</code>, <code>/automation off</code>, or <code>/automation status</code>.</blockquote>');
    return;
  }
  if (action === 'on' || action === 'off') {
    if (!(await hasPerm(user.id, 'moderate', chatId))) {
      await say(chatId, '## 🔒 Automation\n<blockquote>Only the bot owner or a group admin with permission to change group info can change this setting.</blockquote>');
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
      body: '## ⚠️ Settings unavailable\n<blockquote>I couldn\'t read this group\'s settings. No status or change can be confirmed.</blockquote>\n<i>Try Refresh or use the commands again later.</i>',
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
      body: `${eyebrow('control centre')}\n## 🤖 Chatbot · Control center\n<blockquote>${body}</blockquote>`,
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
    body: `${eyebrow('control centre')}\n## ⚡ Automation · Control center\n<blockquote>${body}</blockquote>`,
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
    await say(chatId, `${eyebrow('assistant setup')}\n## 🤖 Assistant setup\n<blockquote>Configured: <b>${settings.configured ? 'yes' : 'no'}</b>\nEndpoint: <code>${esc(settings.url || '—')}</code>\nModel: <code>${esc(settings.model || '—')}</code>\nAPI key: <code>${settings.key ? 'set' : 'not set'}</code></blockquote>\n<i>Set them with <code>/aiapi url &lt;endpoint&gt;</code>, <code>/aiapi key &lt;secret&gt;</code>, <code>/aiapi model &lt;name&gt;</code>.</i>`);
    return;
  }
  if (action === 'url' || action === 'key' || action === 'model') {
    const value = tokens.slice(1).join(' ').trim();
    if (!value) { await say(chatId, `${eyebrow('assistant setup')}\n## ⚠️ Assistant setup\n<blockquote>Provide a value: <code>/aiapi ${action} &lt;value&gt;</code>.</blockquote>`); return; }
    await aiSetEndpoint({ [action]: value });
    await say(chatId, `${eyebrow('assistant setup')}\n## ✅ Assistant setup\n<blockquote><code>${action}</code> saved.</blockquote>`);
    return;
  }
  await say(chatId, '## 🤖 Assistant setup\n<blockquote>Usage: <code>/aiapi status</code> · <code>/aiapi url &lt;endpoint&gt;</code> · <code>/aiapi key &lt;secret&gt;</code> · <code>/aiapi model &lt;name&gt;</code></blockquote>');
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
    await say(chatId, '## ⚠️ ɪᴅᴇɴᴛɪᴛʏ\n<blockquote>I couldn\'t access that account or chat. Check the username or ID, or reply to a message I can see.</blockquote>');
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
  return `${eyebrow('post composer')}\n## 📝 Post composer\n<blockquote>${rows.join('\n\n')}</blockquote>\n<i>Nothing has been published yet.</i>`;
}

function postStatusCard(session) {
  const units = [...String(session.text ?? '')].length;
  const limit = session.photo ? 1024 : 4000;
  const labels = (session.buttons ?? [])
    .map((row, rowIndex) => row.map((b) => `${rowIndex + 1}. ${esc(b.label)} · ${esc(b.kind)} · ${esc(b.color)}`).join('\n'))
    .join('\n');
  const target = session.target ? `${esc(session.target.title)} (<code>${session.target.id}</code>)` : 'Not selected';
  return `${eyebrow('post composer')}\n## 📝 Draft status\n<blockquote><b>Text:</b> ${units.toLocaleString('en-US')} / ${limit.toLocaleString('en-US')} characters\n<b>Photo:</b> ${session.photo ? 'Added' : 'None'}\n<b>Destination:</b> ${target}\n<b>Buttons:</b> ${(session.buttons ?? []).reduce((sum, row) => sum + row.length, 0)}\n${labels || 'None'}\n\nUse Preview to see the actual post and buttons.</blockquote>`;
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
    await sendCard(chat.id, `${eyebrow('post composer')}\n## ✅ Post composer\n<blockquote>Saved. Preview the draft or use the controls to make more changes.</blockquote>`, postKeyboard(session.token));
  } catch (err) {
    const detail = err?.message ?? 'Could not verify or save that. Check access and try again.';
    await say(chat.id, `${eyebrow('post composer')}\n## ⚠️ Post composer\n<blockquote>${esc(detail)}</blockquote>`);
    if (step) await say(chat.id, `${eyebrow('post composer')}\n## 📝 Post composer\n<blockquote>${postStepPrompt(step)}</blockquote>`);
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
    await say(chat.id, '## ⚡ Automation\n<blockquote>I can change the group name, description and photo. Try <code>change group name to Friends</code>.</blockquote>');
    return true;
  }
  if (!enabled) {
    await say(chat.id, '## ℹ️ Automation\n<blockquote>Automation is off in this group. An authorized admin can enable it with <code>/automation on</code>.</blockquote>');
    return true;
  }
  if (!(await groupChatEnabled(chat.id))) {
    await say(chat.id, '## ℹ️ Automation\n<blockquote>Automation needs the chatbot switched on for this group. Use <code>/chatbot on</code> first.</blockquote>');
    return true;
  }
  if (!(await hasPerm(user.id, 'moderate', chat.id))) {
    await say(chat.id, '## 🔒 Automation\n<blockquote>Only the bot owner or a group admin with permission to change group info can do that.</blockquote>');
    return true;
  }
  const { kind, value } = intent;
  if (kind !== 'photo') {
    const limit = kind === 'title' ? 128 : 255;
    if (!value || value.length > limit || (kind === 'title' && /[\r\n]/.test(value))) {
      await say(chat.id, `${eyebrow('automation')}\n## ⚡ Automation\n<blockquote>Please supply a valid ${kind} of 1–${limit} characters.</blockquote>`);
      return true;
    }
  } else {
    const photo = message.reply_to_message?.photo?.length
      ? message.reply_to_message.photo[message.reply_to_message.photo.length - 1]
      : null;
    if (!photo?.file_id || message.reply_to_message?.has_protected_content) {
      await say(chat.id, '## ⚡ Automation\n<blockquote>Reply to an unprotected photo and mention me: <code>@bot set group photo</code>.</blockquote>');
      return true;
    }
    try {
      await api.setChatPhoto({ chat_id: chat.id, photo: photo.file_id });
      await say(chat.id, '## ✅ Automation\n<blockquote>Updated the group photo.</blockquote>');
    } catch {
      await say(chat.id, '## ⚠️ Automation\n<blockquote>Could not update the group photo. Check permissions and try again.</blockquote>');
    }
    return true;
  }
  try {
    if (kind === 'title') await api.setChatTitle({ chat_id: chat.id, title: value });
    else await api.setChatDescription({ chat_id: chat.id, description: value });
    await say(chat.id, `${eyebrow('automation')}\n## ✅ Automation\n<blockquote>Updated the group ${kind}.\n<code>${esc(value)}</code></blockquote>`);
  } catch {
    await say(chat.id, `${eyebrow('automation')}\n## ⚠️ Automation\n<blockquote>Could not update the group ${kind}. Check permissions and try again.</blockquote>`);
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
    body: `${eyebrow('secretary')}\n## 💬 Secretary\n<blockquote>${body}</blockquote>\n<i>DMs need a Telegram Business connection. Text and enabled memory go to the AI provider; memory lasts 10 minutes. Connection status is not checked here.</i>`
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
    body: `${eyebrow('secretary')}\n## 🎭 Secretary · Tone\n<blockquote>Choose how personal DM replies sound.</blockquote>`,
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
    body: `${eyebrow('secretary')}\n## 🌐 Secretary · Language\n<blockquote>Choose a reply language for personal DMs.</blockquote>`,
    keyboard: { inline_keyboard: rows },
  };
}

/** Quick-reply list. */
function secretaryQuickView(quick, session, confirm = false) {
  const button = (text, action, icon = 'secretary') => btn(text,
    `sec:${session.token}:${action}:${session.version}`, { style: 'primary', icon });
  if (confirm) {
    return {
      body: `${eyebrow('secretary')}\n## ⚠️ Quick replies\n<blockquote>Remove all quick replies?</blockquote>`,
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
    body: `${eyebrow('secretary')}\n## ⚡ Quick replies\n<blockquote>${listed}</blockquote>\n<i>Exact text match; case and extra spaces ignored. Up to 10.</i>`,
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
    await say(chatId, `${eyebrow('assistant')}\n## ⚠️ Chatbot\n<blockquote>${esc(result.error)}</blockquote>`).catch(() => undefined);
    return true;
  }
  await say(chatId, `${eyebrow('assistant')}\n## 🤖 Nyxa\n<blockquote>${esc(result.answer)}</blockquote>`).catch(() => undefined);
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
    await say(message.chat.id, `${eyebrow('secretary')}\n## ⚠️ Secretary\n<blockquote>${esc(result.error)}</blockquote>`).catch(() => undefined);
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
      await say(chatId, '## 🧩 Sticker pack\n<blockquote>Send a <code>https://t.me/addstickers/…</code> link, or the pack name on its own.</blockquote>').catch(() => undefined);
      return true;
    }
    await setSecretarySetting(user.id, 'pack', name);
    await saveSecretarySession(user.id, { ...session, version: session.version + 1, pending: null });
    await say(chatId, `${eyebrow('secretary')}\n## ✅ Sticker pack\n<blockquote><b>${esc(name)}</b> is now used for personal DM replies.</blockquote>`).catch(() => undefined);
    return true;
  }

  if (session.quickStep === 'reply') {
    if (text.length > 800) {
      await say(chatId, '## ⚡ Quick replies\n<blockquote>Send a reply of 1–800 characters.</blockquote>').catch(() => undefined);
      return true;
    }
    const quick = await secretaryQuickReplies(user.id);
    const wanted = normaliseTrigger(session.quickTrigger ?? '');
    const kept = quick.filter((item) => normaliseTrigger(item.trigger) !== wanted);
    if (kept.length >= 10) {
      await say(chatId, '## ⚡ Quick replies\n<blockquote>Limit reached. Remove a rule first.</blockquote>').catch(() => undefined);
      return true;
    }
    kept.push({ trigger: session.quickTrigger ?? text, reply: text });
    await setSecretaryQuickReplies(user.id, kept);
    await saveSecretarySession(user.id, { ...session, version: session.version + 1, pending: null, quickStep: null, quickTrigger: null });
    await say(chatId, '## ✅ Quick replies\n<blockquote>Saved. Open <code>/secretary</code> to manage your rules.</blockquote>').catch(() => undefined);
    return true;
  }

  if (text.length > 100) {
    await say(chatId, '## ⚡ Quick replies\n<blockquote>Send a trigger of 1–100 characters.</blockquote>').catch(() => undefined);
    return true;
  }
  await saveSecretarySession(user.id, { ...session, version: session.version + 1, quickStep: 'reply', quickTrigger: text });
  await say(chatId, '## 💬 Quick replies\n<blockquote>Now send the exact reply (up to 800 characters).</blockquote>').catch(() => undefined);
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
    await sendCard(chatId, '## 🔒 Secretary\n<blockquote>Open your private secretary controls.</blockquote>', keyboard);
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
        await say(chatId, '## 🧠 Personal DM memory\n<blockquote>Use <code>/secretary business memory on|off|clear|status</code>.</blockquote>');
        return;
      }
      if (mem === 'on') await setBusinessMemoryEnabled(user.id, true);
      else if (mem === 'off') await setBusinessMemoryEnabled(user.id, false);
      else if (mem === 'clear') await setBusinessMemoryEnabled(user.id, false);
      const on = await businessMemoryEnabled(user.id);
      await say(chatId, `${eyebrow('secretary')}\n## 🧠 Personal DM memory\n<blockquote>Memory is <b>${on ? 'ON' : 'OFF'}</b>.\nWhen on, up to three recent exchanges per selected chat are held for 10 minutes and sent to the AI provider as context. It is not fetched from Telegram history and disappears on restart. Use <code>/secretary business memory clear</code> to erase it, or <code>/secretary business memory off</code> to erase and disable it.</blockquote>`);
      return;
    }
    if (!['on', 'off', 'status'].includes(mode)) {
      await say(chatId, '## 🤖 Personal DM secretary\n<blockquote>Use <code>/secretary business on</code>, <code>/secretary business off</code>, or <code>/secretary business status</code>.</blockquote>');
      return;
    }
    if (mode === 'on' && !(await aiConfigured())) {
      await say(chatId, '## ⚠️ Personal DM secretary\n<blockquote>The bot owner must configure the AI provider first.</blockquote>');
      return;
    }
    if (mode === 'on') await setBusinessSecretaryEnabled(user.id, true);
    else if (mode === 'off') {
      await setBusinessSecretaryEnabled(user.id, false);
      await setBusinessMemoryEnabled(user.id, false);
    }
    const on = await businessSecretaryEnabled(user.id);
    await say(chatId, `${eyebrow('secretary')}\n## 🤖 Personal DM secretary\n<blockquote><b>Personal DM opt-in</b> · <b>${on ? 'ON' : 'OFF'}</b>\n\nThe bot owner must enable <b>Secretary Mode</b> in BotFather. Then connect Nyxa in <b>Telegram Settings → Telegram Business → Chatbots</b> (or <b>Chat Automation</b>), select the chats you want, and allow replies. Telegram Business availability depends on your account. This panel does not verify the connection.\n\nWhen enabled, selected incoming text messages are sent to your configured AI provider. Nyxa automatically replies without an AI label. Optional short-term memory is controlled by <code>/secretary business memory on|off|clear|status</code>. Only recent text messages are handled; replies are rate-limited per chat. To stop, use <code>/secretary business off</code> or disconnect the bot in Telegram Business.</blockquote>`);
    return;
  }

  if (action === 'ask') {
    if (chat.type !== 'private') {
      await say(chatId, '## 🔒 Secretary\n<blockquote>Open your private secretary controls to use <code>/secretary ask</code>.</blockquote>');
      return;
    }
    const target = (tokens[1] ?? '').replace(/^@/, '');
    const body = tokens.slice(2).join(' ').trim();
    if (!target || !body) {
      await say(chatId, '## 🤖 AI secretary\n<blockquote>Use <code>/secretary ask @username your message</code>. The person must have opted in.</blockquote>');
      return;
    }
    const user_ = await store.getUserByUsername(target).catch(() => null);
    if (!user_ || !(await secretaryEnabled(user_.id))) {
      await say(chatId, '## ℹ️ AI secretary\n<blockquote>This secretary is unavailable or the message is invalid (maximum 1000 characters).</blockquote>');
      return;
    }
    const result = await askAI({ prompt: body });
    if (!result.ok) {
      await say(chatId, `${eyebrow('secretary')}\n## ⚠️ AI secretary\n<blockquote>${esc(result.error)}</blockquote>`);
      return;
    }
    await say(user_.id, `${eyebrow('secretary')}\n## 🤖 AI secretary\n<blockquote>${esc(result.answer)}</blockquote>`).catch(() => undefined);
    await say(chatId, '## 🤖 AI secretary\n<blockquote>Your message was sent.</blockquote>');
    return;
  }

  if (!['on', 'off', 'status'].includes(action)) {
    await say(chatId, '## 🤖 AI secretary\n<blockquote>Use <code>/secretary on</code>, <code>/secretary off</code>, <code>/secretary status</code>, or <code>/secretary ask @username message</code>.</blockquote>');
    return;
  }
  if (action === 'on' && !(await aiConfigured())) {
    await say(chatId, '## ⚠️ AI secretary\n<blockquote>The bot owner must configure an AI provider first.</blockquote>');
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
  await say(chatId, `${eyebrow('secretary')}\n## 🤖 Your secretary\n<blockquote><b>Your secretary</b> · <b>${on ? 'ON' : 'OFF'}</b>\n\nWhen on, Nyxa may automatically answer text replies to you or text @mentions of you in groups with <code>/chatbot on</code>. People can also use <code>/secretary ask @username message</code> in my private chat.\n\nReplies are clearly labeled as AI, sent from my bot account, and are not your words. For personal DM auto-replies, see <code>/secretary business</code>; that feature needs a separate Telegram Business connection and opt-in.\n\n<b>Memory</b> · <b>${memory ? 'on' : 'off'}</b> · Model: <code>${esc(await aiModel() || 'default')}</code>\n<code>/aimemory on|off|clear</code> controls the private conversation memory.</blockquote>`);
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
    body: `${eyebrow('owner tools')}\n## ⌨️ Command prefixes\n<blockquote>${body}</blockquote>`,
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


const PLUGIN_PAGE_SIZE = 12;

/** Live state of every bundled plugin (Fiona reads this from its manifests). */
async function pluginStates() {
  const items = [];
  for (const plugin of PLUGINS) {
    const off = (await store.metaGet(`plugin:${plugin.key}`).catch(() => null)) === '0';
    items.push({ ...plugin, enabled: !off });
  }
  return items;
}

/** Fiona's "Plugin Manager" list card. */
function pluginListView(items, page, notice) {
  const pages = Math.max(1, Math.ceil(items.length / PLUGIN_PAGE_SIZE));
  const current = Math.max(0, Math.min(page, pages - 1));
  const slice = items.slice(current * PLUGIN_PAGE_SIZE, (current + 1) * PLUGIN_PAGE_SIZE);
  const active = items.filter((item) => item.enabled).length;
  const rows = slice.map((item) => {
    const commands = item.commands.slice(0, 3).map((c) => `/${c}`).join(', ') + (item.commands.length > 3 ? ' …' : '');
    return `| <b>${esc(item.name)}</b> | <code>v${esc(item.version)}</code> | ${item.enabled ? '🟢 Running' : '🔴 Stopped'} | ${esc(commands)} |`;
  });
  const table = rows.length
    ? ['| Plugin | Ver | State | Commands |', '| --- | --- | --- | --- |', ...rows].join('\n')
    : 'No bundled plugins were found.';
  const noticeText = notice ? `${notice}\n\n` : '';
  // The table sits outside the quote: a markdown table inside a blockquote
  // is not a table for the rich renderer.
  const body = [
    noticeText + `<b>${active}/${items.length} healthy</b> · built-in manifests · page <code>${current + 1}/${pages}</code>`,
    '',
    table,
    '',
    '<b>⚡ Owner CLI shortcuts</b>',
    '<code>/plugins start|stop|reload &lt;name&gt;</code> · <code>/plugins info &lt;name&gt;</code>',
  ].join('\n');
  const keyboardRows = slice.map((item) => [
    btn(`${item.emoji} ${item.name} · ${item.enabled ? 'Running' : 'Stopped'}`,
      `plugins:toggle:${item.key}:${current}:list`,
      { style: item.enabled ? 'success' : 'danger', icon: 'plugin' }),
    btn('ℹ️ Info', `plugins:info:${item.key}:${current}`, { style: 'primary', icon: 'plugin' }),
  ]);
  if (pages > 1) {
    keyboardRows.push([
      btn('‹ Previous', `plugins:list:${Math.max(0, current - 1)}`, { icon: 'plugin' }),
      btn(`${current + 1}/${pages}`, `plugins:list:${current}`, { icon: 'plugin' }),
      btn('Next ›', `plugins:list:${Math.min(pages - 1, current + 1)}`, { icon: 'plugin' }),
    ]);
  }
  keyboardRows.push([
    btn('🔄 Refresh', `plugins:list:${current}`, { style: 'primary', icon: 'plugin' }),
    btn('✖ Close', 'plugins:close', { style: 'danger' }),
  ]);
  return {
    body: `${eyebrow('owner tools')}\n## 🧩 Plugin Manager\n${body}`,
    keyboard: { inline_keyboard: keyboardRows },
  };
}

/** Fiona's per-plugin "Plugin · <name>" detail card. */
function pluginInfoView(plugin, page, notice) {
  const commands = plugin.commands.length
    ? plugin.commands.map((c) => `/${c}`).join(' · ')
    : 'None';
  const noticeText = notice ? `${notice}\n\n` : '';
  const body = `${noticeText}<b>Status</b> · ${plugin.enabled ? '🟢 Running' : '🔴 Stopped'}\n<b>Version</b> · <code>${esc(plugin.version)}</code>\n<b>Entry</b> · <code>built-in</code>\n<b>Manifest default</b> · <code>enabled</code>\n<b>Commands</b> · ${esc(commands)}\n<b>Tags</b> · ${esc(plugin.tags.join(', ') || 'None')}\n\n${esc(plugin.desc)}`;
  const keyboard = {
    inline_keyboard: [
      [
        btn(plugin.enabled ? '⏹ Disable' : '▶️ Enable',
          `plugins:toggle:${plugin.key}:${page}:info`,
          { style: plugin.enabled ? 'danger' : 'success', icon: 'plugin' }),
        btn('🔄 Reload', `plugins:reload:${plugin.key}:${page}:info`, { style: 'primary', icon: 'plugin' }),
      ],
      [
        btn('⬅️ All plugins', `plugins:list:${page}`, { style: 'primary', icon: 'plugin' }),
        btn('✖ Close', 'plugins:close', { style: 'danger' }),
      ],
    ],
  };
  return {
    body: `${eyebrow('owner tools')}\n## 🧩 Plugin · ${esc(plugin.name)}\n<blockquote>${body}</blockquote>`,
    keyboard,
  };
}

/** Render a plugin view into an existing panel message (Fiona edits in place). */
async function renderPluginView(callback, chatId, view) {
  await editPanel(callback, chatId, view.body, view.keyboard);
}

/** Fiona's "Plugin Manager" panel, rebuilt for the built-in Summon plugins. */
async function showPluginManager(chatId, page = 0, notice = null) {
  const items = await pluginStates();
  const view = pluginListView(items, page, notice);
  await sendCard(chatId, view.body, view.keyboard);
}

// ------------------------------------------------------------------ dispatch
export async function handleWaifuCommand(name, args, message, user, group) {
  const chat = message.chat;
  const chatId = chat?.id;
  if (!chatId || !user) return false;

  if (['wordseek', 'new', 'new4', 'new5', 'new6', 'hint', 'wordend', 'leaderboard', 'myscore', 'suggestword'].includes(name)) {
    if (!(await pluginEnabled('wordseek'))) { await say(chatId, '## 🔍 WordSeek\n<blockquote>This plugin is switched off.</blockquote>'); return true; }
    await wordseekCommand(message, user, chat, args, name);
    return true;
  }

  if (FUN_REQUEST_COMMANDS.includes(name) || FUN_DIRECT_COMMANDS.includes(name) || FUN_IMAGE_COMMANDS.includes(name)) {
    if (!(await pluginEnabled('fun'))) { await say(chatId, '## 🎉 Fun reactions\n<blockquote>This plugin is switched off.</blockquote>'); return true; }
    if (FUN_REQUEST_COMMANDS.includes(name)) {
      if (!isGroupChat(chat)) { await say(chatId, '## 💌 Fun reactions\n<blockquote>Invitations work in groups — reply to a member with <code>/hug</code>.</blockquote>'); return true; }
      await funRequestCommand(message, user, chatId, name);
      return true;
    }
    if (FUN_DIRECT_COMMANDS.includes(name)) {
      if (!isGroupChat(chat)) { await say(chatId, '## 🎉 Fun reactions\n<blockquote>Reactions work in groups — reply to a member with <code>/${name}</code>.</blockquote>'); return true; }
      await funDirectCommand(message, user, chatId, name);
      return true;
    }
    await funImageCommand(chatId, name);
    return true;
  }

  if (name === 'couple' || name === 'mycouple') {
    if (!(await pluginEnabled('fun'))) { await say(chatId, '## 💞 Couple\n<blockquote>This plugin is switched off.</blockquote>'); return true; }
    if (!isGroupChat(chat)) { await say(chatId, '## 💞 Couple\n<blockquote>Couples are a group game — use <code>/${name}</code> in a group.</blockquote>'); return true; }
    await funCoupleCommand(message, user, chatId, name === 'mycouple');
    return true;
  }

  if (name === 'font' || name === 'fonts') {
    if (!(await pluginEnabled('fonts'))) { await say(chatId, '## 🔤 Font Styler\n<blockquote>This plugin is switched off.</blockquote>'); return true; }
    await fontCommand(message, user, chatId, args, null);
    return true;
  }
  if (name === 'style') {
    if (!(await pluginEnabled('fonts'))) { await say(chatId, '## 🔤 Font Styler\n<blockquote>This plugin is switched off.</blockquote>'); return true; }
    const tokens = String(args ?? '').trim().split(/\s+/).filter(Boolean);
    await fontCommand(message, user, chatId, tokens.slice(1).join(' '), tokens[0] ?? '');
    return true;
  }

  if (['stickerid', 'stickerinfo', 'stinfo', 'getsticker', 'stickerfile', 'getvidsticker', 'getvideo', 'q', 'qr', 'mmf'].includes(name)) {
    if (!(await pluginEnabled('stickers'))) { await say(chatId, '## 🏷️ Sticker tools\n<blockquote>This plugin is switched off.</blockquote>'); return true; }
    if (name === 'q' || name === 'qr') await quoteCommand(message, chatId, name, args);
    else if (name === 'mmf') await mmfCommand(message, chatId, args);
    else await stickerCommand(message, chatId, name);
    return true;
  }

  if (name === 'tginfo') {
    if (!(await pluginEnabled('ai'))) { await say(chatId, '## 🤖 Nyxa assistant\n<blockquote>This plugin is switched off.</blockquote>'); return true; }
    await tginfoCommand(message, chatId, args);
    return true;
  }
  if (name === 'ask' || name === 'chat' || name === 'agent') {
    if (!(await pluginEnabled('ai'))) { await say(chatId, '## 🤖 Nyxa assistant\n<blockquote>This plugin is switched off.</blockquote>'); return true; }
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
    const tables = ['wordseek_games', 'wordseek_scores', 'fun_requests', 'ai_memory'];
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
    await say(chatId, `${eyebrow('doctor')}\n## 🩺 Deployment check\n<blockquote>${lines.join('\n')}</blockquote>`);
    return true;
  }

  if (name === 'plugins' || name === 'plugin') {
    if (!(await isOwner(store, user.id))) { await say(chatId, 'Only the configured bot owner can manage plugins.'); return true; }
    const tokens = String(args ?? '').trim().split(/\s+/).filter(Boolean);
    const action = (tokens[0] ?? 'list').toLowerCase();
    const items = await pluginStates();
    if (action === 'list' || action === 'status') {
      const page = Number(tokens[1] ?? 0) || 0;
      await showPluginManager(chatId, page);
      return true;
    }
    if (!['start', 'enable', 'on', 'stop', 'disable', 'off', 'reload', 'info'].includes(action) || tokens.length < 2) {
      await say(chatId, 'Use <code>/plugins</code>, <code>/plugins start &lt;name&gt;</code>, <code>/plugins stop &lt;name&gt;</code>, <code>/plugins reload &lt;name&gt;</code>, or <code>/plugins info &lt;name&gt;</code>.');
      return true;
    }
    const key = (tokens[1] ?? '').toLowerCase();
    const plugin = items.find((p) => p.key === key);
    if (!plugin) {
      await say(chatId, `Unknown plugin: <code>${esc(key)}</code>`);
      return true;
    }
    if (action === 'info') {
      const view = pluginInfoView(plugin, 0, null);
      await sendCard(chatId, view.body, view.keyboard);
      return true;
    }
    let state;
    if (action === 'start' || action === 'enable' || action === 'on') {
      const changed = !plugin.enabled;
      await store.metaSet(`plugin:${key}`, '1').catch(() => undefined);
      state = changed ? 'started' : 'already running';
    } else if (action === 'stop' || action === 'disable' || action === 'off') {
      const changed = plugin.enabled;
      await store.metaSet(`plugin:${key}`, '0').catch(() => undefined);
      state = changed ? 'stopped' : 'already stopped';
    } else {
      state = 'reloaded';
    }
    const fresh = await pluginStates();
    const view = pluginListView(fresh, 0, `✅ ${key} ${state}.`);
    await sendCard(chatId, view.body, view.keyboard);
    return true;
  }

  if (name === 'prefixcontrol') {
    if (!(await isOwner(store, user.id))) { await say(chatId, '⛔ Owner only.'); return true; }
    const action = String(args ?? '').trim().split(/\s+/)[0].toLowerCase() || 'status';
    if (!['on', 'off', 'status'].includes(action)) {
      await say(chatId, '## ⌨️ Command prefixes\n<blockquote>Use <code>/prefixcontrol</code>, <code>/prefixcontrol on</code>, or <code>/prefixcontrol off</code>.</blockquote>');
      return true;
    }
    if (action === 'on' || action === 'off') {
      await store.metaSet('plaincmd', action === 'on' ? '1' : '0').catch(() => undefined);
    }
    await showPrefixControls(chatId);
    return true;
  }

  if (name === 'eval') {
    await say(chatId, '## 🧪 Eval\n<blockquote>Arbitrary code execution is not available on Telegram Serverless. Use the owner tools (<code>/owner</code>, <code>/export</code>, <code>/gencode</code>) instead.</blockquote>');
    return true;
  }
  if (name === 'musiccontrol') {
    await say(chatId, '## 🎵 Music\n<blockquote>Voice-chat playback needs an MTProto userbot and cannot run on the Bot API Serverless runtime. The collection half of the bot is unaffected.</blockquote>');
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
      await toast(callback, 'Use /pinfo to view your tier or /buypremium for Nyxa Premium. Secretary controls do not require a separate plan.', true);
      return true;
    } else if (action === 'pack') {
      await saveSecretarySession(user.id, { ...session, version: session.version + 1, pending: 'pack' });
      await sendCard(chatId, '## 🧩 Sticker pack\n<blockquote>Send your <code>https://t.me/addstickers/…</code> link in this chat. The pack is used for personal DM replies.\nSend <code>/secretary</code> to cancel.</blockquote>');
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
      await say(user.id, `${eyebrow('secretary')}\n## 💬 Secretary test\n<blockquote>${esc(result.answer)}</blockquote>`).catch(() => undefined);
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
      await sendCard(chatId, '## ⚡ Quick replies\n<blockquote>Send the trigger text you want to answer instantly. The next message you send is stored as the trigger.</blockquote>');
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
  if (data.startsWith('plugins:')) {
    if (!(await isOwner(store, user.id))) { await toast(callback, 'Only the configured bot owner can manage plugins.', true); return true; }
    const parts = data.split(':');
    const action = parts[1];
    if (action === 'close') {
      const msg = callback?.message;
      if (msg?.chat?.id && msg?.message_id) {
        await api.editMessageReplyMarkup({ chat_id: msg.chat.id, message_id: msg.message_id, reply_markup: { inline_keyboard: [] } })
          .catch(() => undefined);
      }
      await toast(callback, 'Plugin panel closed.');
      return true;
    }
    const items = await pluginStates();
    if (action === 'list') {
      const page = Number(parts[2] ?? 0) || 0;
      await renderPluginView(callback, chatId, pluginListView(items, page, null));
      await toast(callback, 'Plugin list refreshed.');
      return true;
    }
    if (action === 'info') {
      const key = parts[2];
      const page = Number(parts[3] ?? 0) || 0;
      const plugin = items.find((p) => p.key === key);
      if (!plugin) { await toast(callback, `⚠️ ${key} is no longer available.`, true); return true; }
      await renderPluginView(callback, chatId, pluginInfoView(plugin, page, null));
      await toast(callback, 'Plugin details.');
      return true;
    }
    if (action === 'toggle' || action === 'reload') {
      const key = parts[2];
      const page = Number(parts[3] ?? 0) || 0;
      const view = parts[4] === 'info' ? 'info' : 'list';
      const plugin = items.find((p) => p.key === key);
      if (!plugin) {
        await toast(callback, `⚠️ ${key} is no longer available.`, true);
        await renderPluginView(callback, chatId, pluginListView(items, page, null));
        return true;
      }
      if (action === 'toggle') {
        const next = plugin.enabled ? '0' : '1';
        await store.metaSet(`plugin:${key}`, next).catch(() => undefined);
        plugin.enabled = next === '1';
        const state = plugin.enabled ? 'started' : 'stopped';
        await audit('Plugin toggled', `${key} → ${state} · by ${user.id}`).catch(() => undefined);
        await renderPluginView(
          callback,
          chatId,
          view === 'info'
            ? pluginInfoView(plugin, page, `✅ ${key} ${state}.`)
            : pluginListView(items, page, `✅ ${key} ${state}.`),
        );
        await toast(callback, `✅ ${key} ${state}.`);
        return true;
      }
      // reload — the plugins are built in, so a reload just re-reads the state.
      await renderPluginView(
        callback,
        chatId,
        view === 'info'
          ? pluginInfoView(plugin, page, `✅ ${key} reloaded.`)
          : pluginListView(items, page, `✅ ${key} reloaded.`),
      );
      await toast(callback, `✅ ${key} reloaded.`);
      return true;
    }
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
    await say(chatId, '## ✅ Post composer\n<blockquote>Post sent to the selected destination.</blockquote>');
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
      await say(chatId, '## 🗑️ Post composer\n<blockquote>Draft discarded.</blockquote>');
      await toast(callback, 'Draft discarded.');
      return true;
    }
    if (action === 'back') {
      session.step = null;
      session.confirm = null;
      await savePostSession(user.id, chatId, session);
      await sendCard(chatId, '## ↩️ Post composer\n<blockquote>Current prompt closed; your draft is unchanged.</blockquote>', postKeyboard(token));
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
        await say(chatId, '## 👀 Post composer\n<blockquote>Preview sent above. Nothing was published; you may keep it as a draft.</blockquote>');
      } catch {
        await say(chatId, '## ⚠️ Post composer\n<blockquote>Preview failed. Check the photo and button settings, then try again.</blockquote>');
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
        await say(chatId, '## ⚠️ Post composer\n<blockquote>Preview failed; nothing was published.</blockquote>');
        await toast(callback, 'Preview failed.', true);
        return true;
      }
      await sendCard(chatId, `${eyebrow('post composer')}\n## ⚠️ Confirm publish\n<blockquote>Send the preview above to <b>${esc(session.target.title)}</b> (<code>${session.target.id}</code>)?</blockquote>`, {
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
export async function handleFunCallback(callback, chatId, user, data) {
  const m = /^fun:([a-f0-9]{12}):(accept|decline|cancel)$/.exec(String(data));
  if (!m) return false;
  const [, token, decision] = m;
  const request = await getRequest(token);
  if (!request) { await toast(callback, 'This request expired. Ask again if you still want to.', true); return true; }
  if (decision === 'cancel') {
    if (user.id !== request.senderId) { await toast(callback, 'Only the sender can withdraw this invitation.', true); return true; }
  } else if (user.id !== request.targetId) {
    await toast(callback, 'Only the person this was sent to can respond.', true); return true;
  }
  if (request.chatId !== chatId) { await toast(callback, 'This button belongs to another chat.', true); return true; }
  await deleteRequest(token);
  const result = decision === 'cancel'
    ? showcasePanel('Invitation withdrawn', '<blockquote>The sender withdrew this invitation. No response is needed.</blockquote>', '💌')
    : requestResultCard(request, decision === 'accept');
  const msg = callback?.message;
  if (msg?.message_id && (msg.text || msg.caption)) {
    await editPanel(callback, chatId, result);
  }
  await toast(callback, decision === 'cancel' ? 'Invitation withdrawn.' : decision === 'accept' ? 'Accepted 💛' : 'No problem.');
  if (decision === 'accept') {
    await sendReactionMedia(chatId, ACTION_CATEGORIES[request.action],
      `<b>${esc(request.action)} accepted</b>\n<i>${funMention({ id: request.targetId, firstName: request.targetName })} ${esc(request.acceptedText)} from ${funMention({ id: request.senderId, firstName: request.senderName })}.</i>`).catch(() => undefined);
  }
  return true;
}

/** WordSeek controls (`wordseek:rules`, `wordseek:hint:<token>:<n>`). */
export async function handleWordseekCallback(callback, chatId, user, data) {
  if (data === 'wordseek:rules') {
    await toast(callback, 'Guess a word in chat. 🟩 right spot · 🟨 wrong spot · 🟥 absent. Up to 30 guesses. A hint costs 5 points.', true);
    return true;
  }
  const m = /^wordseek:hint:([a-f0-9]{12}):([0-6])$/.exec(String(data));
  if (!m) return false;
  const [, token, hintCount] = m;
  const game = await wordseekStore.activeGame(chatId, now());
  if (!game || game.token !== token) {
    await toast(callback, 'This puzzle has ended. Start another with /new.', true);
    return true;
  }
  if (game.hints.length !== Number(hintCount)) {
    await toast(callback, 'A hint was already used. Use the latest board.', true);
    return true;
  }
  await revealHint(chatId, game);
  return true;
}

/** WordSeek suggestion review (`wordseek:suggestion:approve|reject:<word>`). */
export async function handleWordseekReviewCallback(callback, chatId, user, data) {
  const m = /^wordseek:suggestion:(approve|reject):([a-z]{4,6})$/.exec(String(data));
  if (!m) return false;
  if (!(await isOwner(store, user.id))) { await toast(callback, '⛔ Owner only.', true); return true; }
  const [, decision, word] = m;
  const ok = await wordseekStore.reviewSuggestion({
    word, status: decision === 'approve' ? 'approved' : 'rejected', reviewedBy: user.id, nowSec: now(),
  });
  await toast(callback, ok ? `${word} ${decision === 'approve' ? 'approved' : 'rejected'}.` : 'That suggestion is no longer pending.', !ok);
  return true;
}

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


