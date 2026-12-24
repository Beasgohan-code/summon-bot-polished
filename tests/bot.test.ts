import { describe, expect, it } from "vitest";
import { createBot } from "../src/bot.js";
import { MemoryStore } from "../src/store/memory.js";
import { ensureSeeded } from "../src/seed.js";
import type { Env } from "../src/env.js";
import type { BotFullInfo } from "grammy/types";

interface ApiCall {
  method: string;
  body: Record<string, unknown>;
}

const BOT_INFO = {
  id: 999,
  is_bot: true,
  first_name: "Fiona",
  username: "fiona_test_bot",
  can_join_groups: true,
  can_read_all_group_messages: true,
  supports_inline_queries: true,
} as unknown as BotFullInfo;

function fakeTelegram(calls: ApiCall[]): typeof fetch {
  let messageSeq = 5000;
  return (async (input: unknown, init?: { body?: BodyInit }) => {
    const url = String(input);
    const method = url.split("/").pop() ?? "";
    let body: Record<string, unknown> = {};
    if (init?.body) {
      try {
        body = JSON.parse(String(init.body)) as Record<string, unknown>;
      } catch {
        body = { _raw: String(init.body).slice(0, 200) };
      }
    }
    calls.push({ method, body });
    let result: unknown = true;
    if (method === "getMe") result = BOT_INFO;
    else if (method === "sendMessage" || method === "sendPhoto") {
      result = {
        message_id: ++messageSeq,
        date: 1_730_000_000,
        chat: { id: body.chat_id, type: "private" },
        text: body.text ?? body.caption ?? "",
      };
    } else if (method === "sendDice") {
      result = {
        message_id: ++messageSeq,
        date: 1_730_000_000,
        chat: { id: body.chat_id, type: "private" },
        dice: { value: 6, emoji: "🎲" },
      };
    } else if (method === "sendPoll") {
      result = {
        message_id: ++messageSeq,
        date: 1_730_000_000,
        chat: { id: body.chat_id, type: "supergroup" },
        poll: { id: "poll-1", question: body.question, options: [], is_closed: false },
      };
    } else if (method === "getChatMember") {
      result = { status: "administrator", user: { id: body.user_id, is_bot: false, first_name: "Admin" } };
    }
    return new Response(JSON.stringify({ ok: true, result }), {
      headers: { "content-type": "application/json" },
    });
  }) as typeof fetch;
}

let updateSeq = 100;
function update(partial: Record<string, unknown>): Record<string, unknown> {
  return { update_id: ++updateSeq, ...partial };
}

function commandEntities(text: string): { type: string; offset: number; length: number }[] | undefined {
  if (!text.startsWith("/")) return undefined;
  const first = text.split(/\s+/)[0];
  return [{ type: "bot_command", offset: 0, length: first.length }];
}

function privateMsg(userId: number, text: string): Record<string, unknown> {
  return update({
    message: {
      message_id: ++updateSeq,
      date: 1_730_000_000,
      chat: { id: userId, type: "private", first_name: "Tester" },
      from: { id: userId, is_bot: false, first_name: "Tester", username: `u${userId}` },
      text,
      entities: commandEntities(text),
    },
  });
}

function groupMsg(chatId: number, userId: number, text: string): Record<string, unknown> {
  return update({
    message: {
      message_id: ++updateSeq,
      date: 1_730_000_000,
      chat: { id: chatId, type: "supergroup", title: "Test Group" },
      from: { id: userId, is_bot: false, first_name: "Tester", username: `u${userId}` },
      text,
      entities: commandEntities(text),
    },
  });
}

async function setup() {
  const store = new MemoryStore();
  await ensureSeeded(store);
  const calls: ApiCall[] = [];
  const env = {
    BOT_TOKEN: "999:test-token",
    OWNER_ID: "1",
    WEBHOOK_SECRET: "test-secret",
    DB: {} as D1Database,
  } as unknown as Env;
  const bot = createBot({ store, env, botInfo: BOT_INFO, fetch: fakeTelegram(calls) });
  return { store, calls, bot };
}

describe("bot end-to-end (fake Telegram API)", () => {
  it("/start replies with the home panel and inline menu", async () => {
    const { bot, calls } = await setup();
    await bot.handleUpdate(privateMsg(42, "/start") as never);
    const sent = calls.filter((c) => c.method === "sendMessage");
    const allBodies = JSON.stringify(sent.map((s) => s.body));
    expect(allBodies).toContain("Fiona");
    expect(allBodies).toContain("nav:collection");
    expect(allBodies).toContain("nav:premium");
  });

  it("/daily credits the wallet exactly once (duplicate update ignored)", async () => {
    const { bot, store, calls } = await setup();
    const upd = privateMsg(43, "/daily");
    await bot.handleUpdate(upd as never);
    const afterFirst = (await store.getUser(43))?.balance ?? 0;
    expect(afterFirst).toBeGreaterThan(500);
    const sendsAfterFirst = calls.filter((c) => c.method === "sendMessage").length;
    await bot.handleUpdate(upd as never); // Telegram redelivery
    expect((await store.getUser(43))?.balance).toBe(afterFirst);
    expect(calls.filter((c) => c.method === "sendMessage").length).toBe(sendsAfterFirst);
  });

  it("group chat spawns a character and a correct guess catches it", async () => {
    const { bot, store, calls } = await setup();
    const chatId = -100_123;
    const group = await store.upsertGroup({
      chatId, title: "Test Group", spawnEvery: 2, msgCount: 0, enabled: true,
      welcome: "", warnLimit: 3, spawnSeconds: 120, locked: false,
    });
    void group;
    await bot.handleUpdate(groupMsg(chatId, 51, "hello everyone") as never);
    expect(await store.getSpawn(chatId)).toBeNull();
    await bot.handleUpdate(groupMsg(chatId, 51, "second message") as never);
    const spawn = await store.getSpawn(chatId);
    expect(spawn).not.toBeNull();
    const character = await store.getCharacter(spawn!.characterId);
    expect(character).not.toBeNull();
    const spawnCalls = calls.filter((c) => c.method === "sendMessage" || c.method === "sendPhoto");
    expect(JSON.stringify(spawnCalls.map((c) => c.body))).toContain("appeared");

    await bot.handleUpdate(groupMsg(chatId, 52, character!.name) as never);
    expect(await store.getSpawn(chatId)).toBeNull();
    const cards = await store.cardsByUser(52);
    expect(cards).toHaveLength(1);
    expect(cards[0].characterId).toBe(character!.id);
    // celebration edits the spawn message
    expect(calls.some((c) => c.method === "editMessageCaption" || c.method === "editMessageText")).toBe(true);
  });

  it("nav callbacks edit the panel in place", async () => {
    const { bot, calls } = await setup();
    await bot.handleUpdate(privateMsg(44, "/start") as never);
    calls.length = 0;
    const cb = update({
      callback_query: {
        id: "cb1",
        from: { id: 44, is_bot: false, first_name: "Tester" },
        chat_instance: "x",
        data: "nav:help",
        message: {
          message_id: 4242,
          date: 1_730_000_000,
          chat: { id: 44, type: "private", first_name: "Tester" },
          text: "panel",
        },
      },
    });
    await bot.handleUpdate(cb as never);
    const edits = calls.filter((c) => c.method === "editMessageText");
    expect(edits.length).toBeGreaterThan(0);
    expect(JSON.stringify(edits.map((c) => c.body))).toContain("Quick start");
  });

  it("/spin uses the dice roll", async () => {
    const { bot, store, calls } = await setup();
    await bot.handleUpdate(privateMsg(45, "/start") as never);
    const before = (await store.getUser(45))?.balance ?? 0;
    calls.length = 0;
    await bot.handleUpdate(privateMsg(45, "/spin") as never);
    const after = (await store.getUser(45))?.balance ?? 0;
    expect(calls.some((c) => c.method === "sendDice")).toBe(true);
    expect(after - before).toBe(3000); // fake dice = 6 → lucky
  });
});
