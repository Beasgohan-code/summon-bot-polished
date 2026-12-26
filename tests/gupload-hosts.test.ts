// @ts-nocheck — /gupload host step: a media reply asks where to host it, then saves the hosted link.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import db from "./stubs/sdk-db.js";
import { calls, resetCalls } from "./stubs/sdk.js";
import { store } from "../tgcloud/lib/core.js";
import { metaInvalidate, OWNER_ID } from "../tgcloud/lib/config.js";
import { handleMessage } from "../tgcloud/lib/router.js";

const CHAT = 556;

beforeEach(async () => {
  await db.reset();
  resetCalls();
  metaInvalidate("owner_id");
  await store.metaSet("imgbb:keys", "imgbb-key-1");
  metaInvalidate("imgbb:keys");
});

afterEach(() => vi.unstubAllGlobals());

function msg(text, extra = {}) {
  return { message_id: 11, date: Math.floor(Date.now() / 1000), chat: { id: CHAT, type: "private" }, from: { id: OWNER_ID, first_name: "Owner", username: "owner" }, text, ...extra };
}

function sentText() {
  return calls.filter((c) => /send|edit/i.test(c.method)).map((c) => JSON.stringify(c.payload ?? {})).join("\n");
}

async function press(data) {
  const { handleCallback } = await import("../tgcloud/lib/callbacks.js");
  await handleCallback({ id: `cb-${data}`, data, from: { id: OWNER_ID, first_name: "Owner" }, message: { message_id: 4, chat: { id: CHAT }, text: "panel" } }, { update: { update_id: Math.floor(Math.random() * 1e9) } });
}

describe("/gupload host choice", () => {
  it("offers the hosts after a photo reply and saves the chosen host's link", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response("https://files.catbox.moe/aoi.jpg\n", { status: 200 })));
    const photoReply = { message_id: 3, chat: { id: CHAT }, photo: [{ file_id: "small" }, { file_id: "big" }] };
    await handleMessage(msg("/gupload Aoi", { reply_to_message: photoReply }), {});
    expect(await store.getState(OWNER_ID, CHAT)).toMatchObject({ action: "up:host" });
    expect(sentText()).toContain("up:host:imgbb");
    expect(sentText()).toContain("up:host:catbox");

    await press("up:host:catbox");
    expect((await store.getState(OWNER_ID, CHAT)).action).toBe("up:series");

    await handleMessage(msg("Anime"), {});
    await handleMessage(msg("1"), {});
    await press("up:ok");

    const saved = await store.getCharacterByKey("aoi");
    expect(saved?.photo).toBe("https://files.catbox.moe/aoi.jpg");
  });

  it("keeps the Telegram file when Telegram is chosen", async () => {
    const photoReply = { message_id: 3, chat: { id: CHAT }, photo: [{ file_id: "tg-file" }] };
    await handleMessage(msg("/gupload Brin", { reply_to_message: photoReply }), {});
    await press("up:host:telegram");
    await handleMessage(msg("-"), {});
    await handleMessage(msg("2"), {});
    await press("up:ok");
    const saved = await store.getCharacterByKey("brin");
    expect(saved?.photo).toBe("tg-file");
  });

  it("refuses a host that is not set up for the file", async () => {
    const videoReply = { message_id: 3, chat: { id: CHAT }, video: { file_id: "vid" } };
    await handleMessage(msg("/gupload Cy", { reply_to_message: videoReply }), {});
    await press("up:host:imgbb");
    expect((await store.getState(OWNER_ID, CHAT)).action).toBe("up:host");
  });
});
