// @ts-nocheck — the harem card uses Fiona's live header: "🎒 Name's Collection | filter (Total: n)".
import { beforeEach, describe, expect, it } from "vitest";
import db from "./stubs/sdk-db.js";
import { store } from "../tgcloud/lib/core.js";
import { renderCollectionPanel } from "../tgcloud/lib/panels.js";

beforeEach(async () => { await db.reset(); });

describe("harem header", () => {
  it("shows Fiona's collection title and total, with the filter after the name", async () => {
    const common = await store.addCharacter({ name: "Test Pebble", nameKey: "test pebble", series: "Test", rarity: "common", photo: null, catchCount: 0, art: "🪨" });
    await store.addCard({ userId: 5, characterId: common.id, source: "test", locked: false, obtainedAt: 0 });
    await store.addCard({ userId: 5, characterId: common.id, source: "test", locked: false, obtainedAt: 0 });
    const target = { id: 5, firstName: "Ada" };
    const all = await renderCollectionPanel(target, 0, "all");
    expect(all.text.startsWith("🎒 <b>Ada's Collection</b> (Total: 2)")).toBe(true);
    expect(all.text).not.toContain("Sanctuary");
  });

  it("shows the empty-filter card with a Remove filter button", async () => {
    const common = await store.addCharacter({ name: "Test Pebble", nameKey: "test pebble", series: "Test", rarity: "common", photo: null, catchCount: 0, art: "🪨" });
    await store.addCard({ userId: 5, characterId: common.id, source: "test", locked: false, obtainedAt: 0 });
    const panel = await renderCollectionPanel({ id: 5, firstName: "Ada" }, 0, "legendary");
    expect(panel.text).toContain("Collection filter");
    expect(JSON.stringify(panel.keyboard)).toContain("coll:p:0:all");
  });
});
