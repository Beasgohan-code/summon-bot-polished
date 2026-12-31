// @ts-nocheck — Fiona's /gift: a preview with Confirm and Cancel; the card moves only on Confirm.
import { beforeEach, describe, expect, it } from "vitest";
import db from "./stubs/sdk-db.js";
import { calls, resetCalls } from "./stubs/sdk.js";
import { handleMessage } from "../tgcloud/lib/router.js";
import { store } from "../tgcloud/lib/core.js";
import { normalizeName } from "../tgcloud/lib/game.js";
import { giftPreviewCaption, giftPreviewKeyboard } from "../tgcloud/lib/ui.js";
import { newUser } from "../tgcloud/lib/types.js";

const now = () => Math.floor(Date.now() / 1000);

beforeEach(async () => { await db.reset(); resetCalls(); });

describe("gift confirm step", () => {
  it("shows the preview with Confirm and Cancel, and keeps the card until confirmed", async () => {
    const ch = await store.addCharacter({ name: "Aoi", nameKey: normalizeName("Aoi"), series: "Show", rarity: "common", photo: null, catchCount: 0, art: "🌸" });
    await store.upsertUser(newUser({ id: 11, firstName: "Ada" }, now()));
    await store.upsertUser(newUser({ id: 22, firstName: "Ben" }, now()));
    const card = await store.addCard({ userId: 11, characterId: ch.id, source: "test", locked: false, obtainedAt: 0 });
    const message = { message_id: 1, date: now(), chat: { id: 11, type: "private" },
      from: { id: 11, first_name: "Ada", username: "ada" }, text: `/gift ${card.id} 22` };
    await handleMessage(message, { update: { update_id: 9 } });
    const preview = calls.find((c) => /sendPhoto|sendAnimation|sendVideo|sendMessage/i.test(c.method));
    expect(JSON.stringify(preview?.payload ?? {})).toContain("Gift Character");
    expect(JSON.stringify(preview?.payload ?? {})).toContain("gift:ok");
    // Still owned by Ada: nothing moved before Confirm.
    expect((await store.getCard(card.id)).userId).toBe(11);
    expect(giftPreviewCaption("Aoi")).toContain("🎁 Gift Character");
    expect(JSON.stringify(giftPreviewKeyboard())).toContain("Cancel Gift");
  });

  it("refuses to gift to yourself before showing a preview", async () => {
    const ch = await store.addCharacter({ name: "Aoi", nameKey: normalizeName("Aoi"), series: "Show", rarity: "common", photo: null, catchCount: 0, art: "🌸" });
    await store.upsertUser(newUser({ id: 11, firstName: "Ada" }, now()));
    const card = await store.addCard({ userId: 11, characterId: ch.id, source: "test", locked: false, obtainedAt: 0 });
    const message = { message_id: 2, date: now(), chat: { id: 11, type: "private" },
      from: { id: 11, first_name: "Ada", username: "ada" }, text: `/gift ${card.id} 11` };
    await handleMessage(message, { update: { update_id: 10 } });
    expect(JSON.stringify(calls)).toContain("Can't gift (self)");
    expect((await store.getCard(card.id)).userId).toBe(11);
  });
});
