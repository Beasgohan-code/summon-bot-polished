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
  handleFontCallback, handleFunCallback, handleWaifuCallback, handleWaifuCommand,
  handleWordseekCallback, handleWordseekReviewCallback,
} from "../tgcloud/lib/waifuCommands.js";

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
    expect(JSON.stringify(lastCall('sendRichMessage') ?? lastCall('sendMessage'))).toContain('WORDSEEK');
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
    expect(JSON.stringify(sent)).toContain('Waifu plugins');

    await handleWaifuCallback(callback('plugins:toggle:fun', { chatId: OWNER_ID }), OWNER_ID, user(), 'plugins:toggle:fun');
    const row = await db.get('SELECT value FROM meta WHERE key = :key', { ':key': 'plugin:fun' });
    expect(row.value).toBe('0');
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
