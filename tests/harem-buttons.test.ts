// @ts-nocheck — Harem buttons match Fiona's: Collection / AMV switch-inline row, page row, Remove filter.
import { beforeEach, describe, expect, it } from "vitest";
import db from "./stubs/sdk-db.js";
import { calls, lastCall, resetCalls } from "./stubs/sdk.js";
import { store } from "../tgcloud/lib/core.js";
import { collectionKeyboard } from "../tgcloud/lib/ui.js";
import inlineQuery from "../tgcloud/handlers/inline_query.js";

beforeEach(async () => {
  await db.reset();
  resetCalls();
});

describe("harem keyboard", () => {
  it("opens the owner's collection and AMV inline from the first row", () => {
    const kb = collectionKeyboard(0, 3, "all", 42);
    expect(kb.inline_keyboard[0].map((b) => b.switch_inline_query_current_chat)).toEqual(["collection.42", "collection.42.AMV"]);
    expect(kb.inline_keyboard[0].map((b) => b.text)).toEqual(["Collection", "AMV"]);
    expect(kb.inline_keyboard[1][1].text).toBe("1 / 3");
  });

  it("offers Filter rarity on every page, and Remove filter only when a filter is on", () => {
    const plain = collectionKeyboard(0, 1, "all", 42).inline_keyboard.flat();
    expect(plain.map((b) => b.text)).toContain("Filter rarity");
    expect(plain.find((b) => b.text === "Filter rarity").callback_data).toBe("coll:filter:all");
    expect(plain.map((b) => b.text)).not.toContain("Remove filter");
    const filtered = collectionKeyboard(0, 1, "amv", 42).inline_keyboard.at(-1);
    expect(filtered.map((b) => b.text)).toEqual(["Filter rarity", "Remove filter"]);
    expect(filtered[0].callback_data).toBe("coll:filter:amv");
    expect(filtered[1].callback_data).toBe("coll:p:0:all");
  });
});

describe("inline collection query", () => {
  it("lists only the collector's characters, and only AMV for the AMV query", async () => {
    const user = await store.getUser(5);
    expect(user).toBeNull();
    const amv = await store.addCharacter({ name: "Test Reel", nameKey: "test reel", series: "Test", rarity: "amv", photo: null, catchCount: 0, art: "🎞️" });
    const common = await store.addCharacter({ name: "Test Pebble", nameKey: "test pebble", series: "Test", rarity: "common", photo: null, catchCount: 0, art: "🪨" });
    const other = await store.addCharacter({ name: "Test Other", nameKey: "test other", series: "Test", rarity: "common", photo: null, catchCount: 0, art: "🧭" });
    for (const characterId of [amv.id, common.id]) await store.addCard({ userId: 5, characterId, source: "test", locked: false, obtainedAt: 0 });
    await store.addCard({ userId: 6, characterId: other.id, source: "test", locked: false, obtainedAt: 0 });

    const from = { id: 5, first_name: "Ada" };
    await inlineQuery({ id: "q1", from, query: "collection.5" }, { update: {} });
    const all = lastCall("answerInlineQuery").results.map((r) => r.id);
    expect(all.sort()).toEqual([String(amv.id), String(common.id)].sort());

    await inlineQuery({ id: "q2", from, query: "collection.5.AMV" }, { update: {} });
    const onlyAmv = lastCall("answerInlineQuery").results.map((r) => r.id);
    expect(onlyAmv).toEqual([String(amv.id)]);
  });
});
