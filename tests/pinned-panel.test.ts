// @ts-nocheck — Fiona's pinned card: numbered rows with #id, an Unpin button for the owner only.
import { beforeEach, describe, expect, it } from "vitest";
import db from "./stubs/sdk-db.js";
import { store } from "../tgcloud/lib/core.js";
import { renderPinnedPanel } from "../tgcloud/lib/panels.js";
import { normalizeName } from "../tgcloud/lib/game.js";

beforeEach(async () => { await db.reset(); });

describe("pinned panel", () => {
  it("numbers the pinned characters and gives the owner an Unpin button", async () => {
    const ch = await store.addCharacter({ name: "Test Pebble", nameKey: normalizeName("Test Pebble"), series: "Test", rarity: "common", photo: null, catchCount: 0, art: "🪨" });
    await store.metaSet("pinned:5", JSON.stringify([ch.id]));
    const owner = await renderPinnedPanel({ id: 5, firstName: "Ada" }, true);
    expect(owner.text).toContain("1. **Test Pebble**");
    expect(owner.text).toContain(`\`#${ch.id}\``);
    expect(owner.text).toContain("1/10 pinned");
    expect(JSON.stringify(owner.keyboard)).toContain(`pinnedchars:remove:5:${ch.id}`);
    const other = await renderPinnedPanel({ id: 5, firstName: "Ada" }, false);
    expect(other.keyboard).toBeUndefined();
  });

  it("shows Fiona's empty card when nothing is pinned", async () => {
    const panel = await renderPinnedPanel({ id: 9, firstName: "Ben" }, true);
    expect(panel.text).toContain("You haven't pinned any characters yet.");
  });
});
