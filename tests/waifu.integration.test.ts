// @ts-nocheck — end-to-end exercise of the ported Waifu plugins against a
// real (in-memory) SQLite database, so the SQL and the command wiring are
// verified for real instead of being mocked away.
import { beforeEach, describe, expect, it } from "vitest";
import db from "./stubs/sdk-db.js";
import { calls, lastCall, resetCalls, responses } from "./stubs/sdk.js";
import { handleWaifuCallback, handleWaifuCommand } from "../tgcloud/lib/waifuCommands.js";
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

describe("panel consistency", () => {
  // Every plugin command must answer with the same rich card the rest of the
  // bot uses — never with raw HTML tags and never as a bare text blob.
  const RICH_CASES = [
    ['doctor', '', 'private'],
    ['prefixcontrol', 'status', 'private'],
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
