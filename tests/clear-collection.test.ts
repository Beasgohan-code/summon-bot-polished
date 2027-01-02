// @ts-nocheck — /removeall clears only the collection: cards, their listings and auctions, the favourite and pinned set.
import { beforeEach, describe, expect, it } from "vitest";
import db from "./stubs/sdk-db.js";
import { store } from "../tgcloud/lib/core.js";
import { newUser } from "../tgcloud/lib/types.js";
import { now } from "../tgcloud/lib/core.js";

beforeEach(async () => {
  await db.reset();
});

describe("clearCollection (/removeall)", () => {
  it("removes cards and keeps coins, stars and the user row", async () => {
    await store.upsertUser(newUser({ id: 9, firstName: "Ada" }, now()));
    const hero = await store.addCharacter({ name: "Test Hero", nameKey: "test hero", series: "Test", rarity: "common", photo: null, catchCount: 0, art: "🦸" });
    await store.addCard({ userId: 9, characterId: hero.id, source: "spawn", locked: false, obtainedAt: 0 });
    await store.addCard({ userId: 9, characterId: hero.id, source: "spawn", locked: false, obtainedAt: 0 });
    await store.metaSet("stars:9", "50");
    await store.metaSet("pinned:9", "1,2");

    const removed = await store.clearCollection(9);

    expect(removed).toBe(2);
    expect(await store.cardsByUser(9)).toHaveLength(0);
    expect(await store.getUser(9)).not.toBeNull();
    expect(await store.metaGet("stars:9")).toBe("50");
    expect(await store.metaGet("pinned:9")).toBeNull();
  });
});
