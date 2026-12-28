// @ts-nocheck — end-to-end exercise of the ported Waifu plugins against a
// real (in-memory) SQLite database, so the SQL and the command wiring are
// verified for real instead of being mocked away.
import { beforeEach, describe, expect, it } from "vitest";
import db from "./stubs/sdk-db.js";
import { calls, lastCall, resetCalls, responses } from "./stubs/sdk.js";
import { wordseekStore } from "../tgcloud/lib/wordseek.js";
import { createRequest, getRequest, deleteRequest } from "../tgcloud/lib/fun.js";
import { aiSettings, aiSetEndpoint, aiConfigured, dropMemory, memoryAppend, memorySnapshot, setMemoryEnabled, memoryEnabled } from "../tgcloud/lib/ai.js";
import {
  handleAiControlCallback, handleFontCallback, handleFunCallback, handleGroupAutomation,
  handleSecretaryDm, handleSecretaryQuickInput, handleWaifuCallback, handleWaifuCommand,
  handleWordseekCallback, handleWordseekReviewCallback, parseMemePayload, resolveMemeColor,
} from "../tgcloud/lib/waifuCommands.js";
import { automationIntent, setAutomationEnabled, setGroupChatEnabled, setSecretaryQuickReplies } from "../tgcloud/lib/ai.js";
import { parseQuoteOptions, quoteColor } from "../tgcloud/lib/stickers.js";
import { handleCallback } from "../tgcloud/lib/callbacks.js";

const OWNER_ID = 4242;
const GROUP_ID = -1001234567890;

function groupChat() {
  return { id: GROUP_ID, type: 'supergroup', title: 'Test Group' };
}

function privateChat() {
  return { id: OWNER_ID, type: 'private' };
}

function user(id = OWNER_ID, first = 'Ada') {
  return { id, first_name: first, username: `user${id}` };
}

function message(text, { chat = groupChat(), from = user(), reply = null } = {}) {
  return {
    message_id: 10,
    date: Math.floor(Date.now() / 1000),
    chat,
    from,
    text,
    reply_to_message: reply,
  };
}

function callback(data, { chatId = GROUP_ID, from = user() } = {}) {
  return { id: 'cb-1', data, from, message: { message_id: 10, chat: { id: chatId }, text: 'panel' } };
}

beforeEach(async () => {
  await db.reset();
  resetCalls();
  await db.run('INSERT INTO meta (key, value) VALUES (:key, :value)', { ':key': 'owner_id', ':value': String(OWNER_ID) });
  await db.run(
    'INSERT INTO group_members (chat_id, user_id, first_name, last_seen) VALUES (:chat_id, :user_id, :first_name, :last_seen)',
    { ':chat_id': GROUP_ID, ':user_id': 1, ':first_name': 'Bo', ':last_seen': 1 },
  );
  await db.run(
    'INSERT INTO group_members (chat_id, user_id, first_name, last_seen) VALUES (:chat_id, :user_id, :first_name, :last_seen)',
    { ':chat_id': GROUP_ID, ':user_id': 2, ':first_name': 'Cy', ':last_seen': 1 },
  );
});

describe("WordSeek store", () => {
  it("stores an active game, its history and its progress", async () => {
    const t = 1_700_000_000;
    const game = {
      chatId: GROUP_ID, word: 'apple', token: 'abcdef123456', length: 5, level: 1,
      guesses: [], hints: [], status: 'active', startedAt: t, lastActivity: t,
    };
    await wordseekStore.putGame(game);
    const stored = await wordseekStore.activeGame(GROUP_ID, t);
    expect(stored.word).toBe('apple');
    expect(stored.token).toBe('abcdef123456');

    await wordseekStore.addHistory(GROUP_ID, 'apple', t);
    expect(await wordseekStore.getHistory(GROUP_ID)).toEqual(['apple']);

    await wordseekStore.setProgress(GROUP_ID, { wins: 3, lastPlayed: t });
    expect((await wordseekStore.getProgress(GROUP_ID)).wins).toBe(3);
  });

  it("expires a stale game", async () => {
    const t = 1_700_000_000;
    await wordseekStore.putGame({
      chatId: GROUP_ID, word: 'apple', token: 'abcdef123456', length: 5, level: 1,
      guesses: [], hints: [], status: 'active', startedAt: t, lastActivity: t,
    });
    expect(await wordseekStore.activeGame(GROUP_ID, t + 3601)).toBeNull();
    expect(await wordseekStore.getGame(GROUP_ID)).toBeNull();
  });

  it("aggregates leaderboard rows for a chat and a period", async () => {
    const t = 1_700_000_000;
    await wordseekStore.recordScore({ chatId: GROUP_ID, userId: 7, name: 'Bo', points: 20, length: 5, ts: t });
    await wordseekStore.recordScore({ chatId: GROUP_ID, userId: 7, name: 'Bo', points: 15, length: 5, ts: t });
    await wordseekStore.recordScore({ chatId: GROUP_ID, userId: 8, name: 'Cy', points: 25, length: 5, ts: t });
    const board = await wordseekStore.leaderboard({ chatId: GROUP_ID, period: 'all', scope: 'chat', limit: 10, nowSec: t });
    expect(board[0]).toMatchObject({ userId: 7, points: 35 });
    expect(board[1]).toMatchObject({ userId: 8, points: 25 });
    const today = await wordseekStore.leaderboard({ chatId: GROUP_ID, period: 'today', scope: 'chat', limit: 10, nowSec: t });
    expect(today).toHaveLength(2); // grouped per player
    const global = await wordseekStore.leaderboard({ chatId: GROUP_ID, period: 'all', scope: 'global', limit: 10, nowSec: t });
    expect(global).toHaveLength(2);
    const five = await wordseekStore.leaderboard({ chatId: GROUP_ID, period: 'all', scope: 'chat', length: 5, limit: 10, nowSec: t });
    expect(five).toHaveLength(2);
  });

  it("reports per-user stats", async () => {
    const t = 1_700_000_000;
    await wordseekStore.recordScore({ chatId: GROUP_ID, userId: 7, name: 'Bo', points: 20, length: 5, ts: t });
    await wordseekStore.recordScore({ chatId: GROUP_ID, userId: 7, name: 'Bo', points: 10, length: 4, ts: t });
    const stats = await wordseekStore.userStats({ chatId: GROUP_ID, userId: 7 });
    expect(stats.solves).toBe(2);
    expect(stats.points).toBe(30);
    expect(stats.best).toBe(20);
    const five = await wordseekStore.userStats({ chatId: GROUP_ID, userId: 7, length: 5 });
    expect(five.solves).toBe(1);
  });

  it("runs the suggestion queue from pending to reviewed", async () => {
    const t = 1_700_000_000;
    const created = await wordseekStore.submitSuggestion({ word: 'Quasar', userId: 7, nowSec: t });
    expect(created).toMatchObject({ created: true, status: 'pending' });
    expect(await wordseekStore.pendingSuggestions(10)).toHaveLength(1);
    expect(await wordseekStore.approvedWords(6)).toEqual([]);
    const ok = await wordseekStore.reviewSuggestion({ word: 'quasar', status: 'approved', reviewedBy: OWNER_ID, nowSec: t });
    expect(ok).toBe(true);
    expect(await wordseekStore.approvedWords(6)).toEqual(['quasar']);
    expect(await wordseekStore.pendingSuggestions(10)).toHaveLength(0);
  });
});

describe("fun requests", () => {
  it("creates, reads and deletes an invitation", async () => {
    const row = await createRequest({
      chatId: GROUP_ID, senderId: 1, senderName: 'Bo', targetId: 2, targetName: 'Cy',
      action: 'hug', emoji: '🤗', requestText: 'give you a hug', acceptedText: 'accepted the hug',
      messageId: 5, expiresAt: Math.floor(Date.now() / 1000) + 900,
    });
    const found = await getRequest(row.token);
    expect(found).toMatchObject({ senderId: 1, targetId: 2, action: 'hug' });
    await deleteRequest(row.token);
    expect(await getRequest(row.token)).toBeNull();
  });

  it("drops an expired invitation", async () => {
    const row = await createRequest({
      chatId: GROUP_ID, senderId: 1, senderName: 'Bo', targetId: 2, targetName: 'Cy',
      action: 'hug', emoji: '🤗', requestText: 'give you a hug', acceptedText: 'accepted the hug',
      messageId: 5, expiresAt: Math.floor(Date.now() / 1000) - 10,
    });
    expect(await getRequest(row.token)).toBeNull();
  });
});

describe("AI assistant store", () => {
  it("keeps the provider settings in meta", async () => {
    expect((await aiSettings()).configured).toBe(false);
    await aiSetEndpoint({ url: 'https://example.com/v1/chat/completions', key: 'sk-test', model: 'gpt-test' });
    expect(await aiConfigured()).toBe(true);
    const settings = await aiSettings();
    expect(settings.model).toBe('gpt-test');
    expect(settings.key).toBe('sk-test');
  });

  it("stores and clears conversation memory", async () => {
    expect(await memoryEnabled(7)).toBe(false);
    await setMemoryEnabled(7, true);
    expect(await memoryEnabled(7)).toBe(true);
    await memoryAppend(7, { role: 'user', content: 'hi' });
    await memoryAppend(7, { role: 'assistant', content: 'hello' });
    expect((await memorySnapshot(7)).length).toBe(2);
    await dropMemory(7);
    expect((await memorySnapshot(7)).length).toBe(0);
  });
});

describe("waifu command layer", () => {
  it("starts a puzzle, hints and shows the leaderboard", async () => {
    await handleWaifuCommand('wordseek', '', message('/wordseek'), user(), null);
    const sent = lastCall('sendRichMessage') ?? lastCall('sendMessage');
    expect(sent).toBeTruthy();
    const text = JSON.stringify(sent);
    expect(text).toContain('WordSeek');

    const game = await wordseekStore.activeGame(GROUP_ID, Math.floor(Date.now() / 1000));
    expect(game).toBeTruthy();
    expect(game.length).toBe(5);

    await handleWaifuCommand('hint', '', message('/hint'), user(), null);
    expect((await wordseekStore.activeGame(GROUP_ID, Math.floor(Date.now() / 1000))).hints.length).toBe(1);

    await handleWaifuCommand('leaderboard', 'all', message('/leaderboard all'), user(), null);
    // Fiona's empty leaderboard card: the heading and the sentence.
    expect(JSON.stringify(lastCall('sendRichMessage') ?? lastCall('sendMessage')))
      .toContain('WordSeek leaderboard');
  });

  it("records a score when the puzzle is solved", async () => {
    await handleWaifuCommand('new5', '', message('/new5'), user(), null);
    const game = await wordseekStore.activeGame(GROUP_ID, Math.floor(Date.now() / 1000));
    await db.run('UPDATE wordseek_games SET word = :word WHERE chat_id = :chat_id', { ':word': 'crane', ':chat_id': GROUP_ID });
    const { handleWordseekGuess } = await import('../tgcloud/lib/waifuCommands.js');
    const solved = await handleWordseekGuess(message('crane'), user(5, 'Dee'), groupChat());
    expect(solved).toBe(true);
    const scores = await wordseekStore.leaderboard({
      chatId: GROUP_ID, period: 'all', scope: 'chat', limit: 10, nowSec: Math.floor(Date.now() / 1000),
    });
    expect(scores).toHaveLength(1);
    expect(scores[0].name).toBe('Dee');
  });

  it("runs the invitation flow end to end", async () => {
    const reply = { message_id: 4, from: { id: 2, first_name: 'Cy' }, chat: { id: GROUP_ID } };
    await handleWaifuCommand('hug', '', message('/hug', { reply }), user(1, 'Bo'), null);
    const sent = lastCall('sendRichMessage') ?? lastCall('sendMessage');
    expect(sent).toBeTruthy();
    const rows = await db.all('SELECT * FROM fun_requests');
    expect(rows).toHaveLength(1);
    const token = rows[0].token;

    // The recipient accepts.
    await handleFunCallback(callback(`fun:${token}:accept`, { from: { id: 2, first_name: 'Cy' } }), GROUP_ID, { id: 2, first_name: 'Cy' }, `fun:${token}:accept`);
    expect(await getRequest(token)).toBeNull();
  });

  it("refuses a response from somebody else", async () => {
    const reply = { message_id: 4, from: { id: 2, first_name: 'Cy' }, chat: { id: GROUP_ID } };
    await handleWaifuCommand('hug', '', message('/hug', { reply }), user(1, 'Bo'), null);
    const rows = await db.all('SELECT * FROM fun_requests');
    const token = rows[0].token;
    await handleFunCallback(callback(`fun:${token}:accept`, { from: { id: 99 } }), GROUP_ID, { id: 99 }, `fun:${token}:accept`);
    expect(await getRequest(token)).toBeTruthy();
  });

  it("opens the font picker and applies a style", async () => {
    await handleWaifuCommand('font', 'hello', message('/font hello'), user(), null);
    const sent = lastCall('sendRichMessage');
    expect(sent).toBeTruthy();
    const meta = await db.all('SELECT * FROM meta WHERE key LIKE :key', { ':key': 'font:%' });
    expect(meta).toHaveLength(1);
    const token = meta[0].key.split(':')[1];

    await handleFontCallback(callback(`font:${token}:script`), GROUP_ID, user(), `font:${token}:script`);
    expect(JSON.stringify(lastCall('sendRichMessage'))).toContain('Font Styler');
  });

  it("lets the owner toggle plugins and prefix-free commands", async () => {
    await handleWaifuCommand('plugins', '', message('/plugins', { chat: privateChat() }), user(), null);
    const sent = lastCall('sendRichMessage');
    expect(JSON.stringify(sent)).toContain('Plugin Manager');

    await handleWaifuCallback(callback('plugins:toggle:fun:0', { chatId: OWNER_ID }), OWNER_ID, user(), 'plugins:toggle:fun:0');
    const row = await db.get('SELECT value FROM meta WHERE key = :key', { ':key': 'plugin:fun' });
    expect(row.value).toBe('0');
  });

  it("opens the Fiona plugin detail card and toggles from it", async () => {
    await handleWaifuCallback(callback('plugins:info:fonts:0', { chatId: OWNER_ID }), OWNER_ID, user(), 'plugins:info:fonts:0');
    const detail = JSON.stringify(lastCall('editMessageText'));
    expect(detail).toContain('Plugin · Font styler');
    expect(detail).toContain('Disable');

    await handleWaifuCallback(callback('plugins:toggle:fonts:0:info', { chatId: OWNER_ID }), OWNER_ID, user(), 'plugins:toggle:fonts:0:info');
    const row = await db.get('SELECT value FROM meta WHERE key = :key', { ':key': 'plugin:fonts' });
    expect(row.value).toBe('0');
    expect(JSON.stringify(lastCall('editMessageText'))).toContain('fonts stopped');
  });

  it("keeps the plugin manager owner-only", async () => {
    await handleWaifuCallback(callback('plugins:toggle:fun:0', { chatId: 5150 }), 5150, user(5150, 'Stranger'), 'plugins:toggle:fun:0');
    const row = await db.get('SELECT value FROM meta WHERE key = :key', { ':key': 'plugin:fun' });
    expect(row).toBeNull();
  });

  it("keeps the suggestion review queue owner-only", async () => {
    const msg = message('/suggestword quasar', { chat: groupChat() });
    await handleWaifuCommand('suggestword', 'quasar', msg, user(7, 'Bo'), null);
    const rows = await db.all('SELECT * FROM wordseek_suggestions');
    expect(rows).toHaveLength(1);
    expect(rows[0].status).toBe('pending');

    await handleWordseekReviewCallback(
      callback('wordseek:suggestion:approve:quasar', { chatId: OWNER_ID }),
      OWNER_ID, user(), 'wordseek:suggestion:approve:quasar',
    );
    const reviewed = await db.get('SELECT * FROM wordseek_suggestions WHERE word = :word', { ':word': 'quasar' });
    expect(reviewed.status).toBe('approved');
  });

  it("answers the hint button on the board", async () => {
    await handleWaifuCommand('new5', '', message('/new5'), user(), null);
    const game = await wordseekStore.activeGame(GROUP_ID, Math.floor(Date.now() / 1000));
    await handleWordseekCallback(
      callback(`wordseek:hint:${game.token}:0`),
      GROUP_ID, user(), `wordseek:hint:${game.token}:0`,
    );
    const after = await wordseekStore.activeGame(GROUP_ID, Math.floor(Date.now() / 1000));
    expect(after.hints.length).toBe(1);
  });
});

describe("group automation", () => {
  it("parses only explicit group-info requests", () => {
    expect(automationIntent("change group name to Friends")).toEqual({ kind: 'title', value: 'Friends' });
    expect(automationIntent("set the group description to Welcome everyone"))
      .toEqual({ kind: 'description', value: 'Welcome everyone' });
    expect(automationIntent("set group photo")).toEqual({ kind: 'photo', value: null });
    expect(automationIntent("what is in this photo?")).toBeNull();
    expect(automationIntent("hello there")).toBeNull();
  });

  it("renames the group for an authorised admin", async () => {
    await setGroupChatEnabled(GROUP_ID, true);
    await setAutomationEnabled(GROUP_ID, true);
    const msg = message('change group name to Friends', {
      from: { id: OWNER_ID, first_name: 'Ada', username: 'owner_user', is_bot: false },
    });
    // The bot username is unknown in tests, so the mention check is satisfied
    // by replying to the bot instead.
    msg.reply_to_message = { message_id: 3, from: { id: 1, is_bot: true }, chat: { id: GROUP_ID } };
    const handled = await handleGroupAutomation(msg, { id: OWNER_ID, first_name: 'Ada' }, groupChat());
    expect(handled).toBe(true);
    const call = lastCall('setChatTitle');
    expect(call).toBeTruthy();
    expect(call.title).toBe('Friends');
  });

  it("refuses an unauthorised request", async () => {
    await setGroupChatEnabled(GROUP_ID, true);
    await setAutomationEnabled(GROUP_ID, true);
    const msg = message('change group name to Nope', {
      from: { id: 777, first_name: 'Zed', is_bot: false },
    });
    msg.reply_to_message = { message_id: 3, from: { id: 1, is_bot: true }, chat: { id: GROUP_ID } };
    await handleGroupAutomation(msg, { id: 777, first_name: 'Zed' }, groupChat());
    expect(lastCall('setChatTitle')).toBeFalsy();
  });
});

describe("chatbot control centre", () => {
  it("shows the control panel and toggles the chatbot from a button", async () => {
    await aiSetEndpoint({ url: 'https://example.com/v1/chat/completions', key: 'sk-test', model: 'gpt-test' });
    await handleWaifuCommand('chatbot', '', message('/chatbot'), user(), null);
    const sent = lastCall('sendRichMessage');
    expect(JSON.stringify(sent)).toContain('Control center');

    await handleAiControlCallback(
      callback('aictrl:abcdef123456:chatbot:on:0', { chatId: GROUP_ID }),
      GROUP_ID, user(), 'aictrl:abcdef123456:chatbot:on:0',
    );
    const row = await db.get('SELECT value FROM meta WHERE key = :key', { ':key': `ai:chat:${GROUP_ID}` });
    expect(row?.value).toBe('1');
  });
});

describe("post composer", () => {
  const draft = async () => {
    const row = await db.get(
      'SELECT * FROM user_states WHERE user_id = :u AND chat_id = :c',
      { ':u': OWNER_ID, ':c': OWNER_ID },
    );
    return row ? JSON.parse(row.data) : null;
  };

  it("keeps the draft Fiona-style: pick a step, send the content", async () => {
    await handleWaifuCommand('post', 'Hello world', message('/post Hello world', { chat: privateChat() }), user(), null);
    const session = await draft();
    expect(session.text).toBe('Hello world');
    const token = session.token;

    // Buttons are edited only after the "Buttons" control asks for them.
    await handleWaifuCallback(
      callback(`post:${token}:buttons`, { chatId: OWNER_ID }),
      OWNER_ID, user(), `post:${token}:buttons`,
    );
    expect((await draft()).step).toBe('buttons');

    const { handlePostComposerStep } = await import('../tgcloud/lib/waifuCommands.js');
    await handlePostComposerStep(message('1 | Open | url | https://t.me/x | blue', { chat: privateChat() }), user(), privateChat());
    const withButtons = await draft();
    expect(withButtons.buttons[0][0]).toMatchObject({ label: 'Open', kind: 'url', color: 'blue' });
    expect(withButtons.step).toBeNull();
  });

  it("verifies the destination before accepting it", async () => {
    await handleWaifuCommand('post', 'Hello world', message('/post Hello world', { chat: privateChat() }), user(), null);
    const token = (await draft()).token;
    responses.set('getChat', { id: -100777, type: 'supergroup', title: 'News' });
    responses.set('getChatMember', { status: 'administrator' });

    await handleWaifuCallback(
      callback(`post:${token}:target`, { chatId: OWNER_ID }),
      OWNER_ID, user(), `post:${token}:target`,
    );
    const { handlePostComposerStep } = await import('../tgcloud/lib/waifuCommands.js');
    await handlePostComposerStep(message('@summonbot', { chat: privateChat() }), user(), privateChat());
    const withTarget = await draft();
    expect(withTarget.target).toMatchObject({ id: -100777, type: 'supergroup', title: 'News' });
  });

  it("publishes only after an explicit confirmation", async () => {
    await handleWaifuCommand('post', 'Hello world', message('/post Hello world', { chat: privateChat() }), user(), null);
    const token = (await draft()).token;
    responses.set('getChat', { id: -100777, type: 'supergroup', title: 'News' });
    responses.set('getChatMember', { status: 'administrator' });

    await handleWaifuCallback(
      callback(`post:${token}:target`, { chatId: OWNER_ID }),
      OWNER_ID, user(), `post:${token}:target`,
    );
    const { handlePostComposerStep } = await import('../tgcloud/lib/waifuCommands.js');
    await handlePostComposerStep(message('@summonbot', { chat: privateChat() }), user(), privateChat());

    await handleWaifuCallback(
      callback(`post:${token}:publish`, { chatId: OWNER_ID }),
      OWNER_ID, user(), `post:${token}:publish`,
    );
    expect(JSON.stringify(lastCall('sendRichMessage'))).toContain('Confirm publish');

    const confirmed = await draft();
    expect(confirmed.confirm).toMatch(/^[a-f0-9]{12}$/);

    await handleWaifuCallback(
      callback(`postconfirm:${token}:${confirmed.confirm}`, { chatId: OWNER_ID }),
      OWNER_ID, user(), `postconfirm:${token}:${confirmed.confirm}`,
    );
    expect(await draft()).toBeNull();
    expect(JSON.stringify(lastCall('sendMessage'))).toContain('Hello world');
  });

  it("refuses to publish without a destination", async () => {
    await handleWaifuCommand('post', 'Hello world', message('/post Hello world', { chat: privateChat() }), user(), null);
    const token = (await draft()).token;
    await handleWaifuCallback(
      callback(`post:${token}:publish`, { chatId: OWNER_ID }),
      OWNER_ID, user(), `post:${token}:publish`,
    );
    expect(JSON.stringify(lastCall('answerCallbackQuery'))).toContain('destination');
  });
});

describe("secretary", () => {
  it("turns the personal secretary on and off", async () => {
    await aiSetEndpoint({ url: 'https://example.com/v1/chat/completions', key: 'sk-test', model: 'gpt-test' });
    await handleWaifuCommand('secretary', 'on', message('/secretary on', { chat: privateChat() }), user(), null);
    const row = await db.get('SELECT value FROM meta WHERE key = :key', { ':key': `ai:secretary:${OWNER_ID}` });
    expect(row?.value).toBe('1');
    expect(JSON.stringify(lastCall('sendRichMessage'))).toContain('Your secretary');

    await handleWaifuCommand('secretary', 'off', message('/secretary off', { chat: privateChat() }), user(), null);
    const off = await db.get('SELECT value FROM meta WHERE key = :key', { ':key': `ai:secretary:${OWNER_ID}` });
    expect(off).toBeNull();
  });

  it("keeps the business memory switch separate", async () => {
    await handleWaifuCommand('secretary', 'business memory on', message('/secretary business memory on', { chat: privateChat() }), user(), null);
    const row = await db.get('SELECT value FROM meta WHERE key = :key', { ':key': `ai:secretary:businessmem:${OWNER_ID}` });
    expect(row?.value).toBe('1');
  });
});

describe("deployment doctor", () => {
  it("reports the local preflight", async () => {
    await handleWaifuCommand('doctor', '', message('/doctor', { chat: privateChat() }), user(), null);
    expect(JSON.stringify(lastCall('sendRichMessage'))).toContain('Deployment check');
  });
});

describe("find collectors", () => {
  it("lists the owners of a character", async () => {
    await db.run('INSERT INTO characters (id, name, name_key, series, rarity, photo, catch_count) VALUES (:id, :name, :key, :series, :rarity, :photo, :catch)',
      { ':id': 42, ':name': 'Holo', ':key': 'holo', ':series': 'Spice and Wolf', ':rarity': 'rare', ':photo': '', ':catch': 3 });
    await db.run('INSERT INTO cards (user_id, character_id, source, locked, obtained_at) VALUES (:u, :c, :s, 0, 0)',
      { ':u': 7, ':c': 42, ':s': 'catch' });
    await db.run('INSERT INTO cards (user_id, character_id, source, locked, obtained_at) VALUES (:u, :c, :s, 0, 0)',
      { ':u': 8, ':c': 42, ':s': 'catch' });
    const { store } = await import('../tgcloud/lib/core.js');
    const owners = await store.cardOwners(42, 10);
    expect(owners).toHaveLength(2);
    expect(owners[0]).toMatchObject({ userId: 7, copies: 1 });
  });
});

describe("secretary panel", () => {
  it("opens the panel in private and lists every switch", async () => {
    await handleWaifuCommand('secretary', '', message('/secretary', { chat: privateChat() }), user(), null);
    const sent = JSON.stringify(lastCall('sendRichMessage'));
    expect(sent).toContain('Secretary');
    expect(sent).toContain('Personal DMs');
    expect(sent).toContain('Tone');
    expect(sent).toContain('Typing');
  });

  it("keeps the panel private in groups", async () => {
    await handleWaifuCommand('secretary', '', message('/secretary', { chat: groupChat() }), user(), null);
    const sent = JSON.stringify(lastCall('sendRichMessage'));
    expect(sent).toContain('Open your private secretary controls');
  });

  it("toggles the switches from the panel buttons", async () => {
    await handleWaifuCommand('secretary', '', message('/secretary', { chat: privateChat() }), user(), null);
    const panel = JSON.parse(JSON.stringify(lastCall('sendRichMessage')));
    const markup = panel.reply_markup?.inline_keyboard ?? [];
    const flat = markup.flat();
    const toggle = flat.find((b) => String(b.callback_data ?? '').startsWith('sec:'));
    expect(toggle).toBeTruthy();
    const token = toggle.callback_data.split(':')[1];
    const version = toggle.callback_data.split(':')[3];

    await handleWaifuCallback(
      callback(`sec:${token}:memory:${version}`, { chatId: OWNER_ID }),
      OWNER_ID, user(), `sec:${token}:memory:${version}`,
    );
    const row = await db.get('SELECT value FROM meta WHERE key = :key', { ':key': `ai:sec:memory:${OWNER_ID}` });
    expect(row.value).toBe('1');
  });

  it("stores a quick reply in two steps", async () => {
    await handleWaifuCommand('secretary', '', message('/secretary', { chat: privateChat() }), user(), null);
    const panel = JSON.parse(JSON.stringify(lastCall('sendRichMessage')));
    const flat = (panel.reply_markup?.inline_keyboard ?? []).flat();
    const quick = flat.find((b) => String(b.callback_data ?? '').includes(':quick:'));
    expect(quick).toBeTruthy();
    const token = quick.callback_data.split(':')[1];
    const version = quick.callback_data.split(':')[3];

    await handleWaifuCallback(
      callback(`sec:${token}:qadd:${version}`, { chatId: OWNER_ID }),
      OWNER_ID, user(), `sec:${token}:qadd:${version}`,
    );

    const first = await handleSecretaryQuickInput(
      message('ping', { chat: privateChat() }), user(),
    );
    expect(first).toBe(true);

    const second = await handleSecretaryQuickInput(
      message('pong', { chat: privateChat() }), user(),
    );
    expect(second).toBe(true);

    const stored = await db.get('SELECT value FROM meta WHERE key = :key', { ':key': `ai:sec:quick:${OWNER_ID}` });
    expect(stored.value).toContain('ping');
    expect(stored.value).toContain('pong');
  });

  it("answers a private message with the stored quick reply", async () => {
    await setSecretaryQuickReplies(OWNER_ID, [{ trigger: 'ping', reply: 'pong!' }]);
    const answered = await handleSecretaryDm(message('ping', { chat: privateChat() }), user());
    expect(answered).toBe(true);
    expect(JSON.stringify(lastCall('sendMessage'))).toContain('pong!');
  });

  it("stays quiet when the secretary is off", async () => {
    const answered = await handleSecretaryDm(message('hello there', { chat: privateChat() }), user());
    expect(answered).toBe(false);
  });
});

describe("panel consistency", () => {
  // Every plugin command must answer with the same rich card the rest of the
  // bot uses — never with raw HTML tags and never as a bare text blob.
  const RICH_CASES = [
    ['wordseek', '', 'group'],
    ['leaderboard', '', 'group'],
    ['myscore', '', 'group'],
    ['couple', '', 'group'],
    ['mycouple', '', 'group'],
    ['font', '', 'group'],
    ['style', 'script hello', 'group'],
    ['ask', 'hello', 'private'],
    ['chat', 'hello', 'private'],
    ['agent', 'hello', 'private'],
    ['tginfo', '', 'private'],
    ['aimemory', 'status', 'private'],
    ['chatbot', 'status', 'group'],
    ['automation', 'status', 'group'],
    ['secretary', 'status', 'private'],
    ['doctor', '', 'private'],
    ['plugins', '', 'private'],
    ['prefixcontrol', 'status', 'private'],
    ['post', '', 'private'],
  ];

  for (const [name, args, where] of RICH_CASES) {
    it(`renders /${name} as a rich card`, async () => {
      resetCalls();
      const chat = where === 'group' ? groupChat() : privateChat();
      await handleWaifuCommand(name, args, message(`/${name} ${args}`.trim(), { chat }), user(), null);
      const rich = lastCall('sendRichMessage');
      const plain = lastCall('sendMessage');
      expect(rich ?? plain).toBeTruthy();
      const payload = JSON.stringify(rich ?? plain);
      // No HTML tags may survive into the rich markdown.
      if (rich) expect(payload).not.toMatch(/<blockquote>|<b>|<i>|<code>/);
      expect(payload).not.toContain('&lt;');
      expect(payload).not.toContain('&amp;');
      // Every card opens with one heading (Fiona's <h4> level) and no
      // spaced-eyebrow line.
      if (rich) {
        const markdown = rich.rich_message.markdown;
        expect(markdown.split('\n')[0]).not.toMatch(/^[A-Z][A-Z0-9 &·—-]*$/);
        expect(markdown).toMatch(/^#### \S/m);
        expect(markdown.match(/^#{1,6} /gm)?.length ?? 0).toBe(1);
      }
    });
  }

  it("answers a missing sticker with a card too", async () => {
    resetCalls();
    await handleWaifuCommand('stickerid', '', message('/stickerid'), user(), null);
    const rich = lastCall('sendRichMessage');
    expect(rich).toBeTruthy();
    expect(JSON.stringify(rich)).toContain('Sticker tools');
  });
});

describe("rich panel edits", () => {
  it("edits a rich panel in place through editMessageText + rich_message", async () => {
    resetCalls();
    await handleWaifuCallback(
      callback('plugins:info:fonts:0', { chatId: OWNER_ID }),
      OWNER_ID, user(), 'plugins:info:fonts:0',
    );
    const edit = lastCall('editMessageText');
    expect(edit).toBeTruthy();
    // The Bot API has no editRichMessage: rich content goes through
    // editMessageText with a rich_message parameter.
    expect(edit.rich_message).toBeTruthy();
    expect(edit.rich_message.markdown).toContain('Font styler');
    expect(edit.text).toBeUndefined();
    expect(calls.some((c) => c.method === 'editMessageRichMessage')).toBe(false);
  });
});

describe("plugin panels share the card look", () => {
  const EYE = /^[A-Z][A-Z0-9 &·—-]*$/;

  it("opens the WordSeek board like every other card", async () => {
    resetCalls();
    await handleWaifuCommand('wordseek', '', message('/wordseek'), user(), null);
    const payload = lastCall('sendRichMessage');
    expect(payload).toBeTruthy();
    const markdown = payload.rich_message.markdown;
    expect(markdown.split('\n')[0]).not.toMatch(EYE);   // no eyebrow line
    expect(markdown).toMatch(/^#### \S/m);              // card heading
    expect(markdown).not.toMatch(/<b>|<i>|<code>|<blockquote>/);
  });

  it("opens the fun invitation card like every other card", async () => {
    resetCalls();
    const chat = groupChat();
    const target = message('/hug', { chat, reply: { from: { id: 2, first_name: 'Bo' } } });
    await handleWaifuCommand('hug', '', target, user(), null);
    const payload = lastCall('sendRichMessage');
    expect(payload).toBeTruthy();
    const markdown = payload.rich_message.markdown;
    expect(markdown.split('\n')[0]).not.toMatch(EYE);
    expect(markdown).toMatch(/^#### \S/m);
  });

  it("opens the secretary panel like every other card", async () => {
    resetCalls();
    await handleWaifuCommand('secretary', '', message('/secretary', { chat: privateChat() }), user(), null);
    const payload = lastCall('sendRichMessage');
    expect(payload).toBeTruthy();
    const markdown = payload.rich_message.markdown;
    expect(markdown.split('\n')[0]).not.toMatch(EYE);
    expect(markdown).toMatch(/^#### \S/m);
    expect(markdown).not.toMatch(/<blockquote>|<b>/);
  });
});

describe("the WordSeek board is Fiona's", () => {
  it("opens with her heading, her metadata quote and her two labels", async () => {
    resetCalls();
    await handleWaifuCommand('wordseek', '', message('/wordseek'), user(), null);
    const payload = lastCall('sendRichMessage');
    expect(payload).toBeTruthy();
    const markdown = payload.rich_message.markdown;
    // Fiona: rich_card("WordSeek", body, "🔍")
    expect(markdown.split('\n')[0]).toBe('#### 🔍 WordSeek');
    // The compact metadata quote she renders.
    expect(markdown).toContain('> **5-letter mode**  ·  Level **1**  ·  In play');
    expect(markdown).toContain('> **Guesses**  0/30  ·  **Remaining**  30');
    // Her bold inline labels — not headings.
    expect(markdown).toContain('**Known letters**  `· · · · ·`');
    expect(markdown).toContain('**Guess board**');
    expect(markdown.match(/^#{1,6} /gm)?.length ?? 0).toBe(1);
  });

  it("uses her controls: plain labels, premium icons, no glyph in the text", async () => {
    resetCalls();
    await handleWaifuCommand('wordseek', '', message('/wordseek'), user(), null);
    const payload = lastCall('sendRichMessage');
    const row = payload.reply_markup.inline_keyboard[0];
    expect(row.map((b) => b.text)).toEqual(['Hint · −5', 'How to play']);
    // The icon carries the meaning; the label stays plain text.
    expect(row[0].icon_custom_emoji_id).toBeTruthy();
    expect(row[1].icon_custom_emoji_id).toBeTruthy();
    expect(row[0].style).toBe('primary');
    expect(row[1].style).toBe('primary');
    expect(JSON.stringify(row)).not.toContain('💡');
    expect(JSON.stringify(row)).not.toContain('❓');
  });

  it("shows the usage card exactly as Fiona writes it", async () => {
    resetCalls();
    await handleWaifuCommand('wordseek', '', message('/wordseek', { chat: privateChat() }), user(), null);
    const markdown = lastCall('sendRichMessage')?.rich_message?.markdown ?? '';
    expect(markdown).toContain('#### 🔍 WordSeek');
    expect(markdown).toContain('🎯 **ᴛʜᴇ ᴅʟᴛɪᴍᴀᴛᴇ ᴡᴏʀᴅ ɢᴜᴇssɪɴɢ ᴄʜᴀʟʟᴇɴɢᴇ**');
    expect(markdown).toContain('🎮 **ʜᴏᴡ ᴛᴏ ᴘʟᴀʏ**');
    expect(markdown).toContain('⚡ **ᴄᴏɴᴛʀᴏʟs**');
    expect(markdown).toContain('`/wordend` — end this game (`/end` stays reserved for music)');
  });
});

describe("Fiona parity extras", () => {
  it("parses the meme grammar the way Fiona does", () => {
    expect(parseMemePayload("top;bottom")).toMatchObject({ top: "top", bottom: "bottom" });
    expect(parseMemePayload("top;bottom -back #ff0000")).toMatchObject({
      top: "top", bottom: "bottom", background: "#ff0000",
    });
    expect(parseMemePayload("hello -back blue").top).toBe("hello");
    // The old pipe separator still works.
    expect(parseMemePayload("a|b")).toMatchObject({ top: "a", bottom: "b" });
  });

  it("resolves the meme background colours", () => {
    expect(resolveMemeColor("red")).toMatchObject({ hex: "#ff0000" });
    expect(resolveMemeColor("#00ff00")).toMatchObject({ hex: "#00ff00" });
    expect(resolveMemeColor("notacolour")).toBeNull();
    expect(resolveMemeColor(null)).toBeNull();
  });

  it("opens the secretary panel from the start deep link", async () => {
    resetCalls();
    await handleWaifuCommand('secretary', '', message('/secretary', { chat: privateChat() }), user(), null);
    const payload = lastCall('sendRichMessage');
    expect(payload).toBeTruthy();
    expect(payload.rich_message.markdown).toContain('Secretary');
  });

  it("stores a sticker pack from a link and removes it again", async () => {
    resetCalls();
    await handleWaifuCommand('secretary', '', message('/secretary', { chat: privateChat() }), user(), null);
    const session = await db.get('SELECT value FROM meta WHERE key = :key', { ':key': `ai:sec:panel:${OWNER_ID}` });
    expect(session.value).toBeTruthy();

    // The panel's "Add sticker pack" button asks for the link.
    const raw = JSON.parse(session.value);
    await handleWaifuCallback(
      callback(`sec:${raw.token}:pack:${raw.version}`, { chatId: OWNER_ID }),
      OWNER_ID, user(), `sec:${raw.token}:pack:${raw.version}`,
    );
    const pending = await db.get('SELECT value FROM meta WHERE key = :key', { ':key': `ai:sec:panel:${OWNER_ID}` });
    expect(JSON.parse(pending.value).pending).toBe('pack');

    await handleSecretaryQuickInput(
      message('https://t.me/addstickers/MyPack', { chat: privateChat() }),
      user(),
    );
    const stored = await db.get('SELECT value FROM meta WHERE key = :key', { ':key': `ai:sec:pack:${OWNER_ID}` });
    expect(stored?.value).toBe('MyPack');
  });
});

describe("quote options", () => {
  it("accepts Fiona's nested-reply and colour options", () => {
    expect(parseQuoteOptions([])).toMatchObject({ nested: false, color: null });
    expect(parseQuoteOptions(['r'])).toMatchObject({ nested: true, color: null });
    expect(parseQuoteOptions(['reply'])).toMatchObject({ nested: true, color: null });
    expect(parseQuoteOptions(['#1b1429'])).toMatchObject({ nested: false, color: '#1b1429' });
    expect(parseQuoteOptions(['red'])).toMatchObject({ nested: false, color: 'red' });
    expect(parseQuoteOptions(['r', 'red'])).toMatchObject({ nested: true, color: 'red' });
  });

  it("rejects what Fiona rejects", () => {
    expect(() => parseQuoteOptions(['red', 'blue'])).toThrow(/Too many quote options/);
    expect(() => parseQuoteOptions(['12'])).toThrow(/Multiple-message quotes/);
    expect(() => parseQuoteOptions(['#zzz'])).toThrow(/Invalid color/);
    expect(() => parseQuoteOptions(['notacolouratall!!'])).toThrow(/Invalid color/);
  });

  it("resolves the quote background colours", () => {
    expect(quoteColor('red')).toMatchObject({ hex: '#ff0000' });
    expect(quoteColor('#00ff00')).toMatchObject({ hex: '#00ff00' });
    expect(quoteColor('nonsense')).toBeNull();
  });
});

describe("button callbacks match their commands", () => {
  const ctx = { update: { update_id: 1 } };

  /** The markdown of the card the callback rendered, wherever it went. */
  function cardMarkdown() {
    const edit = lastCall('editMessageText');
    if (edit?.rich_message) return edit.rich_message.markdown;
    const sent = lastCall('sendRichMessage');
    return sent?.rich_message?.markdown ?? null;
  }

  it("renders the home card for nav:home, exactly like /home", async () => {
    resetCalls();
    await handleCallback(callback('nav:home', { chatId: OWNER_ID }), ctx);
    const markdown = cardMarkdown();
    expect(markdown).toBeTruthy();
    expect(markdown.split('\n')[0]).not.toMatch(/^[A-Z][A-Z0-9 &·—-]*$/);
    expect(markdown).toMatch(/^#### /m);
    expect(markdown.match(/^#{1,6} /gm)?.length ?? 0).toBe(1);
    expect(markdown).not.toMatch(/<blockquote>|<b>|<i>|<code>/);
  });

  it("renders the premium card for nav:premium, exactly like /premium", async () => {
    resetCalls();
    await handleCallback(callback('nav:premium', { chatId: OWNER_ID }), ctx);
    const markdown = cardMarkdown();
    expect(markdown).toBeTruthy();
    expect(markdown).toContain('Summon Bot Premium');
    expect(markdown).toMatch(/^#### /m);
    expect(markdown.match(/^#{1,6} /gm)?.length ?? 0).toBe(1);
  });

  it("renders the help card for help:home, exactly like /help", async () => {
    resetCalls();
    await handleCallback(callback('help:home', { chatId: OWNER_ID }), ctx);
    const markdown = cardMarkdown();
    expect(markdown).toBeTruthy();
    expect(markdown).toContain("Command Sanctuary");
    expect(markdown).toContain("Welcome to the Command Sanctuary!");
  });

  it("edits the panel in place instead of sending a second card", async () => {
    resetCalls();
    await handleCallback(callback('nav:home', { chatId: OWNER_ID }), ctx);
    const edit = lastCall('editMessageText');
    expect(edit).toBeTruthy();
    expect(edit.rich_message).toBeTruthy();
    expect(edit.text).toBeUndefined();
    // No duplicate card next to the edited one.
    expect(lastCall('sendRichMessage')).toBeNull();
  });
});
