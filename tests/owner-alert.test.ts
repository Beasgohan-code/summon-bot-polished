// @ts-nocheck — owner alert: one DM to the owner, then a cooldown for repeats of the same key.
import { beforeEach, describe, expect, it } from "vitest";
import db from "./stubs/sdk-db.js";
import { calls, resetCalls } from "./stubs/sdk.js";
import { metaInvalidate, OWNER_ID } from "../tgcloud/lib/config.js";
import { notifyOwnerAlert, resetOwnerAlerts } from "../tgcloud/lib/ownerAlert.js";

beforeEach(async () => {
  await db.reset();
  resetCalls();
  resetOwnerAlerts();
  metaInvalidate("owner_id");
});

describe("owner alert", () => {
  it("DMs the owner a Summon Bot alert card", async () => {
    expect(await notifyOwnerAlert("k1", "A message could not be handled", "boom")).toBe(true);
    const sent = calls.filter((c) => /sendRichMessage/.test(c.method));
    expect(sent.length).toBe(1);
    expect(sent[0].payload.chat_id).toBe(OWNER_ID);
    const md = sent[0].payload.rich_message.markdown;
    expect(md).toContain("Summon Bot alert");
    expect(md).toContain("boom");
  });

  it("drops a repeat of the same key inside the cooldown, but not a new key", async () => {
    await notifyOwnerAlert("same", "first");
    expect(await notifyOwnerAlert("same", "second")).toBe(false);
    expect(await notifyOwnerAlert("other", "third")).toBe(true);
  });
});
