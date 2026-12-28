// @ts-nocheck — end-to-end exercise of the ported Waifu plugins against a
// real (in-memory) SQLite database, so the SQL and the command wiring are
// verified for real instead of being mocked away.
import { beforeEach, describe, expect, it } from "vitest";
import db from "./stubs/sdk-db.js";
import { calls, lastCall, resetCalls, responses } from "./stubs/sdk.js";
import { aiSettings, aiSetEndpoint, aiConfigured, dropMemory, memoryAppend, memorySnapshot, setMemoryEnabled, memoryEnabled } from "../tgcloud/lib/ai.js";
import {
  handleAiControlCallback, handleGroupAutomation,
  handleSecretaryDm, handleSecretaryQuickInput, handleWaifuCallback, handleWaifuCommand,
} from "../tgcloud/lib/waifuCommands.js";
import { automationIntent, setAutomationEnabled, setGroupChatEnabled, setSecretaryQuickReplies } from "../tgcloud/lib/ai.js";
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
    ['ask', 'hello', 'private'],
    ['chat', 'hello', 'private'],
    ['agent', 'hello', 'private'],
    ['tginfo', '', 'private'],
    ['aimemory', 'status', 'private'],
    ['chatbot', 'status', 'group'],
    ['automation', 'status', 'group'],
    ['secretary', 'status', 'private'],
    ['doctor', '', 'private'],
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
