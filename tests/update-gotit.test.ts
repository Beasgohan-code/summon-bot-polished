// @ts-nocheck — the update prompt is edited into Fiona's "Got it" once the new value arrives.
import { beforeEach, describe, expect, it } from "vitest";
import db from "./stubs/sdk-db.js";
import { calls, resetCalls } from "./stubs/sdk.js";
import { handleMessage } from "../tgcloud/lib/router.js";
import { store } from "../tgcloud/lib/core.js";
import { normalizeName } from "../tgcloud/lib/game.js";

const OWNER_ID = 4242;

beforeEach(async () => {
  await db.reset();
  resetCalls();
  await db.run("INSERT INTO meta (key, value) VALUES (:key, :value)", { ":key": "owner_id", ":value": String(OWNER_ID) });
});

describe("update wizard Got it", () => {
  it("edits the prompt message into Got it before the preview is sent", async () => {
    const character = await store.addCharacter({ name: "Aoi", nameKey: normalizeName("Aoi"), series: "Show", rarity: "common", photo: null, catchCount: 0, art: "🌸" });
    await store.setState({ userId: OWNER_ID, chatId: OWNER_ID, action: `upd:field:${character.id}:name`, data: "555", expiresAt: Math.floor(Date.now() / 1000) + 120 });
    const message = { message_id: 9, date: Math.floor(Date.now() / 1000), chat: { id: OWNER_ID, type: "private" },
      from: { id: OWNER_ID, first_name: "Ada", username: "ada" }, text: "Aoi Two" };
    await handleMessage(message, { update: { update_id: 6 } });
    const edit = calls.find((c) => /editMessageText/i.test(c.method));
    expect(edit).toBeTruthy();
    expect(edit.payload.message_id).toBe(555);
    expect(JSON.stringify(edit.payload)).toContain("Got it");
    expect(calls.some((c) => /sendRich/i.test(c.method))).toBe(true);
  });
});
