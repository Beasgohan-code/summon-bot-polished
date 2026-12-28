// @ts-nocheck — text typed while a confirm button waits gets Fiona's "Almost done" card.
import { beforeEach, describe, expect, it } from "vitest";
import db from "./stubs/sdk-db.js";
import { calls, resetCalls } from "./stubs/sdk.js";
import { handleMessage } from "../tgcloud/lib/router.js";
import { store } from "../tgcloud/lib/core.js";

const OWNER_ID = 4242;

beforeEach(async () => {
  await db.reset();
  resetCalls();
  await db.run("INSERT INTO meta (key, value) VALUES (:key, :value)", { ":key": "owner_id", ":value": String(OWNER_ID) });
});

describe("Almost done", () => {
  it("answers typed text during an adjust confirm with the card", async () => {
    await store.setState({ userId: OWNER_ID, chatId: OWNER_ID, action: "adj:confirm:coins:77:500", data: "", expiresAt: Math.floor(Date.now() / 1000) + 120 });
    const message = { message_id: 1, date: Math.floor(Date.now() / 1000), chat: { id: OWNER_ID, type: "private" },
      from: { id: OWNER_ID, first_name: "Ada", username: "ada" }, text: "hello" };
    await handleMessage(message, { update: { update_id: 5 } });
    expect(JSON.stringify(calls)).toContain("Almost done");
  });
});
