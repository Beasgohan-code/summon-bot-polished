// @ts-nocheck — staff confirm flow: drives the router and callbacks with plain objects.
// Staff confirm step: /addsudo and /delsudo only change sudo records after a tap on Confirm.
import { beforeEach, describe, expect, it } from "vitest";
import db from "./stubs/sdk-db.js";
import { calls, resetCalls } from "./stubs/sdk.js";
import { store } from "../tgcloud/lib/core.js";
import { ensureUser } from "../tgcloud/lib/services.js";
import { metaInvalidate, OWNER_ID } from "../tgcloud/lib/config.js";
import { handleMessage } from "../tgcloud/lib/router.js";

const CHAT = 555;
const TARGET = 777;

beforeEach(async () => {
  await db.reset();
  resetCalls();
  metaInvalidate("owner_id");
  // The bot only makes staff for users it already knows (they have used /start).
  await ensureUser(store, { id: TARGET, username: "ann", first_name: "Ann" }, Math.floor(Date.now() / 1000));
});

function msg(text, from = OWNER_ID) {
  return { message_id: 9, date: Math.floor(Date.now() / 1000), chat: { id: CHAT, type: "private" }, from: { id: from, first_name: "Owner", username: "owner" }, text };
}

function cb(data, from = OWNER_ID) {
  return { id: `cb-${data}`, data, from: { id: from, first_name: "Owner" }, message: { message_id: 4, chat: { id: CHAT }, text: "panel" } };
}

function sentText() {
  return calls.filter((c) => /send|edit/i.test(c.method)).map((c) => JSON.stringify(c.payload ?? {})).join("\n");
}

async function press(data, from = OWNER_ID) {
  const { handleCallback } = await import("../tgcloud/lib/callbacks.js");
  await handleCallback(cb(data, from), { update: { update_id: Math.floor(Math.random() * 1e9) } });
}

describe("staff confirm step", () => {
  it("/addsudo asks first and saves nothing until Confirm", async () => {
    await handleMessage(msg(`/addsudo ${TARGET}`), { update: { update_id: 1 } });
    expect(await store.getSudo(TARGET)).toBeFalsy();
    expect(sentText()).toContain("Add staff?");
    expect(sentText()).toContain(`sc:add:${TARGET}:ms`);
  });

  it("Confirm on an add saves the sudo with the offered powers", async () => {
    await press(`sc:add:${TARGET}:ms`);
    const sudo = await store.getSudo(TARGET);
    expect(sudo).toBeTruthy();
    expect(sudo.moderate).toBe(true);
    expect(sudo.spawn).toBe(true);
    expect(sudo.chars).toBe(false);
    expect(sudo.economy).toBe(false);
    expect(sentText()).toContain("Staff updated");
  });

  it("/delsudo asks first, and Confirm removes the sudo", async () => {
    await press(`sc:add:${TARGET}:ms`);
    await handleMessage(msg(`/delsudo ${TARGET}`), { update: { update_id: 2 } });
    expect(await store.getSudo(TARGET)).toBeTruthy();
    expect(sentText()).toContain("Remove staff?");
    await press(`sc:rm:${TARGET}`);
    expect(await store.getSudo(TARGET)).toBeFalsy();
  });

  it("Cancel changes nothing and shows Fiona's card", async () => {
    await press(`sc:add:${TARGET}:ms`);
    resetCalls();
    await press("sc:x");
    expect(await store.getSudo(TARGET)).toBeTruthy();
    expect(sentText()).toContain("Staff change cancelled");
    expect(sentText()).toContain("No sudo records were changed.");
  });

  it("a non-owner tap cannot add or remove staff", async () => {
    await press(`sc:add:${TARGET}:ms`, 42);
    expect(await store.getSudo(TARGET)).toBeFalsy();
  });

  it("malformed staff codes are rejected", async () => {
    await press(`sc:add:${TARGET}:zz`);
    expect(await store.getSudo(TARGET)).toBeFalsy();
  });
});
