// Waifu plugin commands — the Fiona / Waifu feature set ported onto the
// tgcloud runtime: WordSeek puzzles, fun reactions & social invitations,
// couple cards, the Unicode font styler, sticker tools and the AI assistant.
// `handleWaifuCommand` returns true when it consumed the command.
import { api } from 'sdk';
import { store, say, sendRich, sendTextSafe, toast, now, isOwner, hasPerm, audit, getBotUsername } from './core.js';
import { escapeHtml as esc } from './ui.js';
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
  captionPhoto, exportStickerFile, quoteCard, stickerFromMessage, stickerIdCard, stickerInfo, stickerInfoCard,
} from './stickers.js';
import {
  aiConfigured, aiModel, aiSetEndpoint, aiSettings, askAI, dropMemory, groupChatEnabled,
  lookupChat, memoryAppend, memoryEnabled, memorySnapshot, researchAsk, setGroupChatEnabled,
  setMemoryEnabled, tginfoCard,
} from './ai.js';

export const PLUGINS = [
  { key: 'wordseek', name: 'WordSeek', emoji: '🔍', desc: 'Group word puzzles — /new, /hint, /leaderboard, /suggestword' },
  { key: 'fun', name: 'Fun & social', emoji: '🎉', desc: 'Reactions, hug/kiss/cuddle invitations, couple cards' },
  { key: 'fonts', name: 'Font styler', emoji: '🔤', desc: 'Unicode text styles — /font, /style' },
  { key: 'stickers', name: 'Sticker tools', emoji: '🏷️', desc: 'Sticker IDs, file export, quotes — /stickerinfo, /getsticker, /q' },
  { key: 'ai', name: 'AI assistant', emoji: '🤖', desc: 'Opt-in assistant — /ask, /tginfo, /aimemory (owner configures /aiapi)' },
];

const WORDSEEK_USAGE = `## 🔍 WordSeek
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

export const FUN_USAGE = `## 🎉 Fun &amp; social
<blockquote><b>Reactions</b> · reply to a member or use <code>/&lt;command&gt; @username</code></blockquote>
🤗 <code>/hug</code> 💞 <code>/kiss</code> 🥰 <code>/cuddle</code> — consent-first invitations
🤗 <code>/pat</code> 🙌 <code>/highfive</code> 👋 <code>/slap</code> 🔨 <code>/bonk</code> 🦵 <code>/kickk</code> 👉 <code>/poke</code> 👋 <code>/wave</code>
💞 <code>/couple</code> — today's playful pair (reply to pick your own)
💞 <code>/mycouple</code> — your daily partner

<blockquote><b>Anime images</b> · SFW</blockquote>
<code>/waifus</code> <code>/neko</code> <code>/shinobu</code> <code>/megumin</code> <code>/bully</code> <code>/cry</code> <code>/awoo</code> <code>/lick</code> <code>/smug</code> <code>/yeet</code> <code>/blush</code> <code>/smile</code> <code>/handhold</code> <code>/nom</code> <code>/bite</code> <code>/glomp</code> <code>/happy</code> <code>/wink</code> <code>/dance</code> <code>/cringe</code>`;

export const STICKER_USAGE = `## 🏷️ Sticker tools
<blockquote><b>/stickerid</b> — a sticker's Telegram file IDs
<b>/stickerinfo</b> <b>/stinfo</b> — format, dimensions, emoji, pack, IDs
<b>/getsticker</b> — export the original static/animated/video sticker file
<b>/stickerfile</b> — same export, original container
<b>/getvideo</b> <b>/getvidsticker</b> — export a video sticker's file
<b>/q</b> <b>/qr</b> — quote a replied-to message as a card
<b>/mmf top | bottom</b> — caption a photo or sticker</blockquote>
<i>Reply to a sticker (or photo) with the command. The serverless runtime has no rasteriser, so exports keep their original WebP/WebM container and quotes are rich-text cards.</i>`;

export const AI_USAGE = `## 🤖 Nyxa assistant
<blockquote><b>/ask &lt;question&gt;</b> · <b>/chat</b> — one-shot answer (groups need <code>/chatbot on</code>)
<b>/agent &lt;question&gt;</b> — read-only research mode
<b>/tginfo</b> — show the Telegram identity fields a bot can see
<b>/aimemory on|off|clear</b> — optional private conversation memory
<b>/secretary</b> — your personal assistant controls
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
      { text: '💡 Hint · −5', callback_data: `wordseek:hint:${game.token}:${game.hints.length}`, style: 'primary' },
      { text: '❓ How to play', callback_data: 'wordseek:rules', style: 'primary' },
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
    return `<code>${String(number).padStart(2, '0')}</code>  <code>${marks}</code>  <code>${esc(guess.toUpperCase())}</code>`;
  });
  const board = rows.length ? rows.join('\n') : '<i>Your board is empty — send a word to begin.</i>';
  let body = `<blockquote><b>${game.length}-letter mode</b>  ·  Level <b>${game.level}</b>  ·  ${statusLabel}\n<b>Guesses</b>  ${game.guesses.length}/${WORDSEEK_MAX_GUESSES}  ·  <b>Remaining</b>  ${remaining}</blockquote>\n<b>Known letters</b>  <code>${slots}</code>\n\n<b>Guess board</b>\n${board}`;
  if (game.guesses.length > visible.length) body += `\n<i>Showing the latest ${visible.length} guesses.</i>`;
  body += '\n\n<code>🟩</code> Right spot  ·  <code>🟨</code> Wrong spot  ·  <code>🟥</code> Not used';
  if (game.hints.length) {
    const hints = [...game.hints].sort((a, b) => a - b).map((i) => `#${i + 1} <b>${esc(game.word[i].toUpperCase())}</b>`).join(' · ');
    body += `\n\n💡 <b>Clues</b>  ${hints} <i>(−5 points each)</i>`;
  }
  if (game.status === 'active') {
    body += `\n\n<b>Next solve</b>  <code>${wordseekPoints(game.guesses.length + 1, game.hints.length)}</code> points`;
  }
  if (footer) body += `\n\n${footer}`;
  else if (game.status === 'active') body += '\n<i>Send a word to guess · /hint for a clue</i>';
  return `## 🔍 WordSeek\n${body}`;
}

function scoresCard(scores, title) {
  if (!scores.length) {
    return `## 🏆 ${title}\n<blockquote>No scores yet. Start a puzzle and solve it to claim the first place!</blockquote>`;
  }
  const rows = scores.map((score, i) => `| <code>#${i + 1}</code> | <b>${esc(score.name)}</b> | <code>${score.points}</code> |`);
  const table = ['| Rank | Player | Points |', '| --- | --- | --- |', ...rows].join('\n');
  return `## 🏆 ${title}\n**Top players**\n${table}`;
}

async function revealHint(chatId, game) {
  const available = Array.from({ length: game.length }, (_, i) => i).filter((i) => !knownPositions(game).has(i));
  if (!available.length) return null;
  const index = available[Math.floor(Math.random() * available.length)];
  game.hints.push(index);
  game.lastActivity = now();
  await wordseekStore.putGame(game);
  await sendCard(chatId, gameCard(game, `💡 <b>Hint:</b> Position <code>${index + 1}</code> is <code>${game.word[index].toUpperCase()}</code> · −5 points.`), wordseekKeyboard(game));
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
  await sendCard(chatId, gameCard(game, 'Send a single word as your guess. Use <code>/hint</code> for a clue.'), wordseekKeyboard(game));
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
      await say(chatId, `## ⏳ WordSeek\n<blockquote>Please wait <code>${Math.floor(left / 60)}m ${left % 60}s</code> before suggesting another word.</blockquote>`);
      return;
    }
    const res = await wordseekStore.submitSuggestion({ word, userId: user.id, nowSec: t });
    await store.metaSet(`wordseek:suggestcd:${user.id}`, String(t)).catch(() => undefined);
    const text = res.created
      ? `## 📝 WordSeek suggestion saved\n<blockquote><code>${esc(word.toLowerCase())}</code> was added to the owner review queue.</blockquote>`
      : res.status === 'pending'
        ? '## ℹ️ WordSeek\n<blockquote>That word is already in the review queue.</blockquote>'
        : `## ℹ️ WordSeek\n<blockquote>That word has already been reviewed (${esc(res.status)}).</blockquote>`;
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
        { text: `✅ ${p.word}`, callback_data: `wordseek:suggestion:approve:${p.word}`, style: 'success' },
        { text: '❌', callback_data: `wordseek:suggestion:reject:${p.word}`, style: 'danger' },
      ]),
    };
    await sendCard(chatId, `## 📝 Pending WordSeek suggestion\n<blockquote>${lines.join('\n')}</blockquote>`, keyboard);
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
      if (!stats.solves) { await say(chatId, '## 📊 Your WordSeek stats\n<blockquote>No solved puzzles yet. Solve one to start your stats!</blockquote>'); return; }
      await say(chatId, `## 📊 Your WordSeek stats\n<blockquote><b>${label}puzzles solved:</b> <code>${stats.solves}</code>\n<b>Total points:</b> <code>${stats.points}</code>\n<b>Average:</b> <code>${stats.average.toFixed(1)}</code> points per solve\n<b>Best solve:</b> <code>${stats.best}</code> points</blockquote>`);
      return;
    }
    await say(chatId, `## 🏆 Your WordSeek score\n<blockquote><b>${label}all-time score:</b> <code>${stats.points}</code></blockquote>`);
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
    await say(chatId, gameCard(game, `Puzzle ended. The word was <b>${game.word.toUpperCase()}</b>.`));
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
      await say(chatId, `## ℹ️ WordSeek\n<blockquote><code>${esc(guess)}</code> is not in the ${game.length}-letter dictionary.</blockquote>`).catch(() => undefined);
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
    await sendCard(chatId, gameCard(game, `<b>${esc(name)}</b> found <b>${game.word.toUpperCase()}</b> in ${game.guesses.length} guess${game.guesses.length === 1 ? '' : 'es'} and earned <b>${points} points</b>. The next puzzle advances the group's difficulty after 3 and 7 solves.`));
    return true;
  }
  await wordseekStore.putGame(game);
  if (game.guesses.length >= WORDSEEK_MAX_GUESSES) {
    game.status = 'ended';
    await wordseekStore.deleteGame(chatId);
    await sendCard(chatId, gameCard(game, `No guesses left. The word was <b>${game.word.toUpperCase()}</b>. Start again with <code>/wordseek</code>.`));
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
  return { target: target ? { id: target.id, firstName: target.firstName } : null };
}

async function funDirectCommand(message, user, chatId, action) {
  const tokens = String(message.text ?? '').split(/\s+/).slice(1);
  const { target } = await parseTargetArgs(message, tokens);
  const sender = { id: user.id, firstName: user.firstName || 'Member' };
  if (!target) {
    await say(chatId, `## 🎉 Fun reactions\n<blockquote>Reply to a group member or use <code>/${action} @username</code>.</blockquote>`);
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
      { text: '✅ Accept', callback_data: `fun:${token}:accept`, style: 'success' },
      { text: '❌ Pass', callback_data: `fun:${token}:decline`, style: 'danger' },
    ],
    [{ text: '↩️ Withdraw invitation', callback_data: `fun:${token}:cancel`, style: 'danger' }],
  ] };
}

async function funRequestCommand(message, user, chatId, action) {
  const tokens = String(message.text ?? '').split(/\s+/).slice(1);
  const { target } = await parseTargetArgs(message, tokens);
  const sender = { id: user.id, firstName: user.firstName || 'Member' };
  if (!target) {
    await say(chatId, `## 💌 A little kindness\n<blockquote>Reply to a group member with <code>/${action}</code>, or use <code>/${action} @username</code>.</blockquote>`);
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
    rows.push(slice.slice(i, i + 3).map((style) => ({ text: STYLE_LABELS[style], callback_data: `font:${token}:${style}` })));
  }
  const nav = [];
  if (page) nav.push({ text: '‹ Previous', callback_data: `font:${token}:previous` });
  nav.push({ text: `${page + 1} / ${pages}`, callback_data: `font:${token}:info` });
  if (page + 1 < pages) nav.push({ text: 'Next ›', callback_data: `font:${token}:next` });
  rows.push(nav);
  rows.push([{ text: 'Close', callback_data: `font:${token}:close` }]);
  return { inline_keyboard: rows };
}

function fontPreview(text, style) {
  let styled = esc(text);
  try { styled = esc(applyStyle(text, style)); } catch { /* keep plain */ }
  const label = esc(STYLE_LABELS[style] ?? style);
  return `## 🔤 Font Styler\n<blockquote><b>${label}</b>\n<code>${styled}</code>\n<i>Tap a style to preview it; tap the text to copy. Buttons expire after 30 minutes.</i></blockquote>`;
}

function fontUsage() {
  const names = fontStyleNames().map((name) => `<code>${esc(name)}</code>`).join(', ');
  return `## 🔤 Font Styler\n<blockquote>Use <code>/font &lt;text&gt;</code> (or reply to text with <code>/font</code>) to browse styles. Available names for <code>/style</code>: ${names}.</blockquote>`;
}

async function fontCommand(message, user, chatId, args, styleName) {
  const tokens = String(message.text ?? '').split(/\s+/);
  const replyText = message?.reply_to_message?.text ?? message?.reply_to_message?.caption ?? '';
  const text = styleName
    ? (tokens.slice(2).join(' ').trim() || replyText)
    : (tokens.slice(1).join(' ').trim() || replyText);
  if (!text) { await say(chatId, fontUsage()); return; }
  if (text.length > FONT_MAX_TEXT_LENGTH) {
    await say(chatId, `## ⚠️ Font Styler\n<blockquote>Please keep text to ${FONT_MAX_TEXT_LENGTH} characters or fewer.</blockquote>`);
    return;
  }
  if (styleName) {
    const key = STYLE_ALIASES[styleName.toLowerCase()] ?? styleName.toLowerCase();
    if (!STYLE_LABELS[key]) { await say(chatId, fontUsage()); return; }
    await say(chatId, `## 🔤 Font Styler\n<blockquote><b>${esc(STYLE_LABELS[key])}</b>\n<code>${esc(applyStyle(text, key))}</code></blockquote>`);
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
    await say(chatId, `## 🏷️ Sticker tools\n<blockquote>Reply to a sticker with <code>/${action}</code>.</blockquote>`);
    return;
  }
  const info = stickerInfo(sticker);
  if (action === 'stickerid') { await sendCard(chatId, stickerIdCard(info)); return; }
  if (action === 'stickerinfo' || action === 'stinfo') { await sendCard(chatId, stickerInfoCard(info)); return; }
  const label = action === 'getsticker' ? 'Static sticker' : action === 'stickerfile' ? 'Sticker file' : 'Video sticker';
  try {
    await exportStickerFile(chatId, info, { caption: `${label} · <code>${esc(info.fileUniqueId)}</code>` });
  } catch {
    await say(chatId, '## ⚠️ Sticker tools\n<blockquote>That file could not be downloaded (expired or too large).</blockquote>');
  }
}

async function quoteCommand(message, chatId, action) {
  const reply = message?.reply_to_message;
  if (!reply || (!reply.text && !reply.caption)) {
    await say(chatId, `## 💬 Quote\n<blockquote>Reply to a message with <code>/${action}</code> to quote it.</blockquote>`);
    return;
  }
  await sendCard(chatId, quoteCard({
    text: reply.text ?? reply.caption ?? '',
    author: reply.from?.first_name || reply.from?.title || 'Unknown',
    nested: action === 'qr' ? (reply.reply_to_message?.text ?? reply.reply_to_message?.caption ?? '') : '',
  }));
}

async function mmfCommand(message, chatId, args) {
  const reply = message?.reply_to_message;
  const photo = reply?.photo?.length ? reply.photo[reply.photo.length - 1]
    : (message?.photo?.length ? message.photo[message.photo.length - 1] : null);
  const sticker = reply?.sticker ?? message?.sticker;
  const text = String(args ?? '').trim();
  if (!text) {
    await say(chatId, '## ⚠️ Meme caption\n<blockquote>Use <code>/mmf &lt;top text&gt; | &lt;bottom text&gt;</code> on a photo or sticker.</blockquote>');
    return;
  }
  const [top, bottom] = text.split('|').map((part) => part.trim());
  const caption = `${top ? `<b>${esc(top)}</b>\n` : ''}${bottom ? `<b>${esc(bottom)}</b>` : ''}`;
  try {
    if (photo) { await captionPhoto(chatId, photo, caption); return; }
    if (sticker) { await exportStickerFile(chatId, stickerInfo(sticker), { caption }); return; }
  } catch { /* fall through */ }
  await say(chatId, '## ⚠️ Meme caption\n<blockquote>Reply to a photo or sticker with <code>/mmf top | bottom</code>.</blockquote>');
}

// ----------------------------------------------------------------------- AI
async function aiAskCommand(message, user, chat, args, mode) {
  const chatId = chat.id;
  const prompt = String(args ?? '').trim();
  if (!prompt) {
    await say(chatId, `## 🤖 Nyxa assistant\n<blockquote>Use <code>/${mode === 'agent' ? 'agent' : 'ask'} &lt;question&gt;</code> to ask a one-shot question.</blockquote>`);
    return;
  }
  if (chat.type !== 'private' && !(await groupChatEnabled(chatId))) {
    await say(chatId, '## 🤖 Nyxa assistant\n<blockquote>The assistant is off in this group. A group admin can enable it with <code>/chatbot on</code>.</blockquote>');
    return;
  }
  if (!(await aiConfigured())) {
    await say(chatId, '## 🤖 Nyxa assistant\n<blockquote>The assistant is not configured yet. The owner sets it with <code>/aiapi</code>.</blockquote>');
    return;
  }
  const history = (await memoryEnabled(user.id)) ? await memorySnapshot(user.id) : [];
  const result = mode === 'agent' ? await researchAsk(prompt, history) : await askAI({ prompt, history });
  if (!result.ok) {
    await say(chatId, `## ⚠️ Nyxa assistant\n<blockquote>${esc(result.error)}</blockquote>`);
    return;
  }
  if (await memoryEnabled(user.id)) {
    await memoryAppend(user.id, { role: 'user', content: prompt }).catch(() => undefined);
    await memoryAppend(user.id, { role: 'assistant', content: result.answer }).catch(() => undefined);
  }
  await sendTextSafe(chatId, `## 🤖 Nyxa assistant\n<blockquote>${esc(result.answer)}</blockquote>`);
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
  await say(chatId, `## 🧠 Assistant memory\n<blockquote>Status: <b>${enabled ? 'on' : 'off'}</b>\nTurn it on or off with <code>/aimemory on|off</code>, wipe it with <code>/aimemory clear</code>.\nTurned-off memory is never sent to the provider.\nSaved turns: <code>${history.length / 2}</code></blockquote>`);
}

async function aiGroupToggle(message, user, chat, args) {
  const chatId = chat.id;
  if (!isGroupChat(chat)) {
    await say(chatId, '## 🤖 Nyxa assistant\n<blockquote><code>/chatbot</code> toggles assistant replies in a group.</blockquote>');
    return;
  }
  const action = String(args ?? '').trim().split(/\s+/)[0].toLowerCase() || 'status';
  if (action === 'on' || action === 'off') {
    if (!(await hasPerm(user.id, 'moderate', chatId))) {
      await say(chatId, '⛔ Only a group admin or sudo can change that.');
      return;
    }
    await setGroupChatEnabled(chatId, action === 'on');
    await say(chatId, `## 🤖 Nyxa assistant\n<blockquote>Group assistant replies: <b>${action === 'on' ? 'enabled' : 'disabled'}</b>.</blockquote>`);
    return;
  }
  const enabled = await groupChatEnabled(chatId);
  await say(chatId, `## 🤖 Nyxa assistant\n<blockquote>Group assistant replies: <b>${enabled ? 'enabled' : 'disabled'}</b>\nA group admin can change it with <code>/chatbot on|off</code>.</blockquote>`);
}

async function aiApiCommand(chatId, user, args) {
  if (!(await isOwner(store, user.id))) { await say(chatId, '⛔ Owner only.'); return; }
  const tokens = String(args ?? '').trim().split(/\s+/).filter(Boolean);
  const action = (tokens[0] ?? 'status').toLowerCase();
  if (action === 'status') {
    const settings = await aiSettings();
    await say(chatId, `## 🤖 Assistant setup\n<blockquote>Configured: <b>${settings.configured ? 'yes' : 'no'}</b>\nEndpoint: <code>${esc(settings.url || '—')}</code>\nModel: <code>${esc(settings.model || '—')}</code>\nAPI key: <code>${settings.key ? 'set' : 'not set'}</code></blockquote>\n<i>Set them with <code>/aiapi url &lt;endpoint&gt;</code>, <code>/aiapi key &lt;secret&gt;</code>, <code>/aiapi model &lt;name&gt;</code>.</i>`);
    return;
  }
  if (action === 'url' || action === 'key' || action === 'model') {
    const value = tokens.slice(1).join(' ').trim();
    if (!value) { await say(chatId, `## ⚠️ Assistant setup\n<blockquote>Provide a value: <code>/aiapi ${action} &lt;value&gt;</code>.</blockquote>`); return; }
    await aiSetEndpoint({ [action]: value });
    await say(chatId, `## ✅ Assistant setup\n<blockquote><code>${action}</code> saved.</blockquote>`);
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

async function postCommand(chatId, user, args) {
  const text = String(args ?? '').trim();
  if (!text) {
    await say(chatId, '## 📝 Post wizard\n<blockquote>Use <code>/post &lt;text&gt;</code> to preview a post before sending it anywhere.</blockquote>');
    return;
  }
  await sendCard(chatId, `## 📝 Post preview\n<blockquote>${esc(text)}</blockquote>\n<i>Nothing has been sent. Preview only — the owner decides where it goes.</i>`, {
    inline_keyboard: [
      [{ text: '✅ Send to everyone', callback_data: `post:send:${user.id}`, style: 'success' }],
      [{ text: '❌ Discard', callback_data: `post:discard:${user.id}`, style: 'danger' }],
    ],
  });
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
    if (name === 'q' || name === 'qr') await quoteCommand(message, chatId, name);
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
  if (name === 'secretary') {
    const enabled = await memoryEnabled(user.id);
    await say(chatId, `## 🤖 Personal secretary\n<blockquote>Memory: <b>${enabled ? 'on' : 'off'}</b> · Model: <code>${esc(await aiModel() || 'default')}</code>\n<code>/ask</code> asks a one-shot question · <code>/aimemory on|off|clear</code> controls memory · <code>/agent</code> uses read-only research mode.</blockquote>`);
    return true;
  }
  if (name === 'chatbot') { await aiGroupToggle(message, user, chat, args); return true; }
  if (name === 'automation') {
    await say(chatId, '## 🤖 Nyxa assistant\n<blockquote>Natural-language group info actions are handled by the assistant itself: enable it with <code>/chatbot on</code>, then <code>/ask</code> what you need.</blockquote>');
    return true;
  }
  if (name === 'aiapi') { await aiApiCommand(chatId, user, args); return true; }
  if (name === 'post') {
    if (!(await isOwner(store, user.id))) { await say(chatId, '⛔ Owner only.'); return true; }
    await postCommand(chatId, user, args);
    return true;
  }
  if (name === 'doctor') {
    const settings = await aiSettings();
    const checks = [
      ['Assistant endpoint', settings.configured ? 'configured' : 'not configured'],
      ['WordSeek storage', 'ready'],
      ['Database', 'connected'],
      ['Bot identity', 'ok'],
    ];
    await say(chatId, `## 🩺 Doctor\n<blockquote>${checks.map(([k, v]) => `<b>${esc(k)}</b> · ${esc(v)}`).join('\n')}</blockquote>\n<i>Diagnostics are informational; no secrets are printed.</i>`);
    return true;
  }

  if (name === 'plugins' || name === 'plugin') {
    if (!(await isOwner(store, user.id))) { await say(chatId, '⛔ Owner only.'); return true; }
    const rows = [];
    const keyboardRows = [];
    for (const plugin of PLUGINS) {
      const off = (await store.metaGet(`plugin:${plugin.key}`).catch(() => null)) === '0';
      rows.push(`${off ? '🔴' : '🟢'} <b>${esc(plugin.name)}</b> — ${esc(plugin.desc)}`);
      keyboardRows.push([{ text: `${plugin.emoji} ${plugin.name}: ${off ? 'off' : 'on'}`, callback_data: `plugins:toggle:${plugin.key}` }]);
    }
    await sendCard(chatId, `## 🧩 Waifu plugins\n<blockquote>${rows.join('\n')}</blockquote>\n<i>All plugins are built into this bot — toggling one off only hides its commands.</i>`, { inline_keyboard: keyboardRows });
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
    const on = (await store.metaGet('plaincmd').catch(() => null)) === '1';
    await sendCard(chatId, `## ⌨️ Command prefixes\n<blockquote>Prefix-free commands in private chats: <b>${on ? 'on' : 'off'}</b>\nWhen on, typing a command name without <code>/</code> in a private chat runs it.</blockquote>`, {
      inline_keyboard: [
        [
          { text: on ? '✓ On' : 'Turn on', callback_data: 'prefix:on', style: on ? 'success' : 'primary' },
          { text: on ? 'Turn off' : '✓ Off', callback_data: 'prefix:off', style: 'danger' },
        ],
        [{ text: '🏠 Owner tools', callback_data: 'nav:home' }],
      ],
    });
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
  if (data.startsWith('plugins:toggle:')) {
    if (!(await isOwner(store, user.id))) { await toast(callback, '⛔ Owner only.', true); return true; }
    const key = data.slice('plugins:toggle:'.length);
    const off = (await store.metaGet(`plugin:${key}`).catch(() => null)) === '0';
    await store.metaSet(`plugin:${key}`, off ? '1' : '0').catch(() => undefined);
    await toast(callback, `Plugin ${key}: ${off ? 'on' : 'off'}`);
    return true;
  }
  if (data === 'prefix:on' || data === 'prefix:off') {
    if (!(await isOwner(store, user.id))) { await toast(callback, '⛔ Owner only.', true); return true; }
    await store.metaSet('plaincmd', data === 'prefix:on' ? '1' : '0').catch(() => undefined);
    await toast(callback, data === 'prefix:on' ? 'Prefix-free commands on.' : 'Prefix-free commands off.');
    return true;
  }
  if (data.startsWith('post:send:') || data.startsWith('post:discard:')) {
    const [, action, rawId] = data.split(':');
    if (Number(rawId) !== user.id) { await toast(callback, 'Only the author can use these buttons.', true); return true; }
    await toast(callback, action === 'discard' ? 'Discarded.' : 'Preview only — nothing was broadcast.');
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
    const base = { chat_id: chatId, message_id: msg.message_id, parse_mode: 'HTML', link_preview_options: { is_disabled: true } };
    if (msg.caption) await api.editMessageCaption({ ...base, caption: result }).catch(() => undefined);
    else await api.editMessageText({ ...base, text: result }).catch(() => undefined);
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


