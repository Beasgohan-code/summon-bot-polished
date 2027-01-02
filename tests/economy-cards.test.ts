// @ts-nocheck — economy cards: Fiona's wording for /bio, /allowclaim and /add.
import { beforeEach, describe, expect, it } from "vitest";
import db from "./stubs/sdk-db.js";
import { calls, resetCalls } from "./stubs/sdk.js";
import { handleMessage } from "../tgcloud/lib/router.js";
import { store } from "../tgcloud/lib/core.js";

const OWNER_ID = 4242;
const now = () => Math.floor(Date.now() / 1000);

beforeEach(async () => {
  await db.reset();
  resetCalls();
  await db.run("INSERT INTO meta (key, value) VALUES (:key, :value)", { ":key": "owner_id", ":value": String(OWNER_ID) });
});

function msg(text, chat = { id: OWNER_ID, type: "private" }) {
  return { message_id: 1, date: now(), chat, from: { id: OWNER_ID, first_name: "Ada", username: "ada" }, text };
}

function sentText() {
  return calls.map((c) => String(c.payload?.rich_message?.markdown ?? c.payload?.text ?? "")).join("\n");
}

describe("economy cards", () => {
  it("/allowclaim with no argument in private shows the current gate card", async () => {
    await handleMessage(msg("/allowclaim"), { update: { update_id: 1 } });
    expect(sentText()).toContain("No claim group is configured");
  });

  it("/allowclaim accepts a group id in private and shows it as set", async () => {
    await handleMessage(msg("/allowclaim -1001234567890"), { update: { update_id: 2 } });
    expect(sentText()).toContain("Claim group set");
    expect(await store.metaGet("claim_group")).toBe("-1001234567890");
  });

  it("/bio without the bot in the bio shows Fiona's prompt card", async () => {
    await handleMessage(msg("/bio"), { update: { update_id: 3 } });
    expect(sentText()).toContain("#### 💫 Bio bonus");
    expect(sentText()).toContain("then run /bio to claim");
  });

  it("/add coins shows the target, update and balance lines", async () => {
    await handleMessage(msg("/add c 500 77"), { update: { update_id: 4 } });
    const out = sentText();
    expect(out).toContain("#### ⚡ Admin credit");
    expect(out).toContain("**Updated:** 💰 +500 Coins");
    expect(out).toContain("**Coins:**");
    expect(out).toContain("**Stars:**");
  });
});
