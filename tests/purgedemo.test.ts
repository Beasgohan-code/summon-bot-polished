// @ts-nocheck — /purgedemo: deletes the starter characters nobody owns, never an owned one.
import { beforeEach, describe, expect, it } from "vitest";
import db from "./stubs/sdk-db.js";
import { calls, resetCalls } from "./stubs/sdk.js";
import { handleMessage } from "../tgcloud/lib/router.js";
import { store } from "../tgcloud/lib/core.js";
import { normalizeName } from "../tgcloud/lib/game.js";
import { DEMO_CHARACTER_NAMES } from "../tgcloud/lib/demoCharacters.js";

const OWNER_ID = 4242;

beforeEach(async () => {
  await db.reset();
  resetCalls();
  await db.run("INSERT INTO meta (key, value) VALUES (:key, :value)", { ":key": "owner_id", ":value": String(OWNER_ID) });
});

function ownerMessage(text) {
  return { message_id: 1, date: Math.floor(Date.now() / 1000), chat: { id: OWNER_ID, type: "private" },
    from: { id: OWNER_ID, first_name: "Ada", username: "ada" }, text };
}

async function addDemo(name) {
  return store.addCharacter({ name, nameKey: normalizeName(name), series: "Demo", rarity: "common", photo: null, catchCount: 0, art: "🪨" });
}

describe("/purgedemo", () => {
  it("only counts without 'yes', then deletes unowned demo characters and keeps owned ones", async () => {
    const [freeName, ownedName] = DEMO_CHARACTER_NAMES;
    const free = await addDemo(freeName);
    const owned = await addDemo(ownedName);
    await store.addCard({ userId: 77, characterId: owned.id, source: "test", locked: false, obtainedAt: 0 });
    const real = await store.addCharacter({ name: "Owner Original", nameKey: "owner original", series: "Mine", rarity: "rare", photo: null, catchCount: 0, art: "⭐" });

    await handleMessage(ownerMessage("/purgedemo"), { update: { update_id: 1 } });
    expect(await store.getCharacter(free.id)).not.toBeNull();
    expect(JSON.stringify(calls)).toContain("1 starter character(s)");

    resetCalls();
    await handleMessage(ownerMessage("/purgedemo yes"), { update: { update_id: 2 } });
    expect(await store.getCharacter(free.id)).toBeNull();
    expect(await store.getCharacter(owned.id)).not.toBeNull();
    expect(await store.getCharacter(real.id)).not.toBeNull();
  });

  it("refuses non-owners", async () => {
    const free = await addDemo(DEMO_CHARACTER_NAMES[0]);
    await handleMessage({ ...ownerMessage("/purgedemo yes"), from: { id: 9, first_name: "Eve" }, chat: { id: 9, type: "private" } }, { update: { update_id: 3 } });
    expect(await store.getCharacter(free.id)).not.toBeNull();
  });
});
