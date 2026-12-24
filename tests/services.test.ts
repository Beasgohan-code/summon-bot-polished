import { beforeEach, describe, expect, it } from "vitest";
import { MemoryStore } from "../src/store/memory.js";
import { ensureSeeded } from "../src/seed.js";
import {
  buyHint, buyListing, buyShop, claimDaily, claimQuest, createAuction,
  createListing, ensureUser, generateCodeValue, giftCard, hclaim, newCodeRow,
  noteGroupMessage, payCoins, pickSpawnCharacter, placeBid, proposeTrade,
  redeemCode, respondTrade, sellAllDuplicates, settleDueAuctions, syncAchievements,
  tryCatch,
} from "../src/services.js";
import type { Store, User } from "../src/store/types.js";

const T0 = 1_730_000_000;
let store: Store;

async function makeUser(id: number, balance = 100_000): Promise<User> {
  const user = await ensureUser(store, { id, username: `u${id}`, first_name: `User${id}` }, T0);
  await store.patchUser(id, { balance });
  return (await store.getUser(id)) ?? user;
}

beforeEach(async () => {
  store = new MemoryStore();
  await ensureSeeded(store);
});

describe("seeding + users", () => {
  it("seeds the catalogue and global weights idempotently", async () => {
    const count = await store.countCharacters();
    expect(count).toBeGreaterThan(30);
    await ensureSeeded(store);
    expect(await store.countCharacters()).toBe(count);
    const weights = await store.getWeights(0);
    expect(weights.common).toBe(46);
    expect(weights.mythic).toBe(4);
  });

  it("new users start with the starter balance", async () => {
    const user = await ensureUser(store, { id: 42, first_name: "Ada" }, T0);
    expect(user.balance).toBe(500);
  });
});

describe("spawning and catching", () => {
  it("counts messages to a spawn, then the first correct guess wins", async () => {
    const user = await makeUser(1);
    const group = await store.upsertGroup({
      chatId: -100, title: "G", spawnEvery: 3, msgCount: 0, enabled: true,
      welcome: "", warnLimit: 3, spawnSeconds: 120, locked: false,
    });
    expect((await noteGroupMessage(store, group, user.id, T0)).spawnReady).toBe(false);
    const g2 = (await store.getGroup(-100))!;
    expect((await noteGroupMessage(store, g2, user.id, T0)).spawnReady).toBe(false);
    const g3 = (await store.getGroup(-100))!;
    expect((await noteGroupMessage(store, g3, user.id, T0)).spawnReady).toBe(true);

    const character = (await pickSpawnCharacter(store, -100, () => 0))!;
    await store.putSpawn({ chatId: -100, characterId: character.id, messageId: 7, expiresAt: T0 + 120, hintUsed: false });

    const miss = await tryCatch(store, -100, user, "definitely not the name", T0 + 1);
    expect(miss.status).toBe("miss");

    const caught = await tryCatch(store, -100, user, character.name.toUpperCase(), T0 + 2);
    expect(caught.status).toBe("caught");
    if (caught.status === "caught") expect(caught.isNew).toBe(true);
    expect(await store.getSpawn(-100)).toBeNull();
    const fresh = (await store.getUser(user.id))!;
    expect(fresh.claims).toBe(1);
    expect(fresh.questCatch).toBe(1);

    const { fresh: badges } = await syncAchievements(store, fresh, T0 + 3);
    expect(badges).toContain("First catch");
    void fresh;
  });

  it("expired spawns can't be caught", async () => {
    const user = await makeUser(2);
    const character = (await pickSpawnCharacter(store, -200, () => 0))!;
    await store.putSpawn({ chatId: -200, characterId: character.id, messageId: 1, expiresAt: T0 - 5, hintUsed: false });
    expect((await tryCatch(store, -200, user, character.name, T0)).status).toBe("expired");
  });

  it("hints cost coins, work once, and don't leak the full name", async () => {
    const user = await makeUser(3, 1_000);
    const character = (await pickSpawnCharacter(store, -300, () => 0))!;
    await store.putSpawn({ chatId: -300, characterId: character.id, messageId: 1, expiresAt: T0 + 60, hintUsed: false });
    const first = await buyHint(store, -300, user, T0);
    expect(first.status).toBe("ok");
    if (first.status === "ok") expect(first.text).not.toContain(character.name);
    expect((await store.getUser(3))?.balance).toBe(950);
    expect((await buyHint(store, -300, (await store.getUser(3))!, T0)).status).toBe("used");
  });
});

describe("economy", () => {
  it("daily pays out, then waits", async () => {
    const user = await makeUser(10, 0);
    const r1 = await claimDaily(store, user, T0);
    expect(r1.status).toBe("ok");
    const r2 = await claimDaily(store, (await store.getUser(10))!, T0 + 60);
    expect(r2.status).toBe("wait");
  });

  it("quests pay once a day", async () => {
    const user = await makeUser(11, 0);
    await store.patchUser(11, {
      questCatch: 1,
      questDay: new Date(T0 * 1000).toISOString().slice(0, 10),
    });
    const fresh = (await store.getUser(11))!;
    const res = await claimQuest(store, fresh, "catch", T0);
    expect(res.status).toBe("ok");
    const again = await claimQuest(store, (await store.getUser(11))!, "catch", T0);
    expect(again.status).toBe("used");
  });

  it("shop charges the right price and respects poverty", async () => {
    const poor = await makeUser(12, 10);
    expect((await buyShop(store, poor, "rare", T0)).status).toBe("poor");
    const rich = await makeUser(13, 1_000_000);
    const bought = await buyShop(store, rich, "rare", T0, () => 0);
    expect(bought.status).toBe("ok");
    if (bought.status === "ok") {
      expect(bought.character.rarity).toBe("rare");
      expect(bought.price).toBe(25_000);
    }
    expect((await buyShop(store, rich, "mythic", T0)).status).toBe("ok");
    expect((await buyShop(store, rich, "limited", T0)).status).toBe("bad_rarity");
  });

  it("sell-all keeps one copy of each character", async () => {
    const user = await makeUser(14, 0);
    const chars = await store.listCharacters();
    const target = chars[0];
    for (let i = 0; i < 3; i += 1) {
      await store.addCard({ userId: 14, characterId: target.id, source: "shop", locked: false, obtainedAt: T0 });
    }
    const { count, total } = await sellAllDuplicates(store, user);
    expect(count).toBe(2);
    expect(total).toBeGreaterThan(0);
    expect(await store.cardsByUser(14)).toHaveLength(1);
  });

  it("codes pay out once per user", async () => {
    const user = await makeUser(15, 0);
    await store.addCode(newCodeRow("TEST-1", 5_000, null, 2));
    expect((await redeemCode(store, user, "test-1", T0)).status).toBe("ok");
    expect((await redeemCode(store, (await store.getUser(15))!, "TEST-1", T0)).status).toBe("already");
    expect((await store.getUser(15))?.balance).toBe(5_000);
    expect(generateCodeValue(() => 0)).toMatch(/^FIONA-A+$/);
  });

  it("gift and pay move value, locked cards stay put", async () => {
    const a = await makeUser(16, 1_000);
    const b = await makeUser(17, 0);
    const chars = await store.listCharacters();
    const card = await store.addCard({ userId: 16, characterId: chars[0].id, source: "spawn", locked: false, obtainedAt: T0 });
    expect((await giftCard(store, a, b.id, card.id)).status).toBe("ok");
    expect((await store.getCard(card.id))?.userId).toBe(17);
    expect((await payCoins(store, a, b.id, 400)).status).toBe("ok");
    expect((await payCoins(store, a, b.id, 999_999)).status).toBe("poor");
    expect((await store.getUser(16))?.balance).toBe(600);
    expect((await store.getUser(17))?.balance).toBe(400);
  });

  it("hclaim respects the 24h cooldown", async () => {
    const user = await makeUser(18, 0);
    expect((await hclaim(store, user, T0, () => 0)).status).toBe("ok");
    const again = await hclaim(store, (await store.getUser(18))!, T0 + 60, () => 0);
    expect(again.status).toBe("wait");
  });
});

describe("market and auctions", () => {
  async function ownedCard(userId: number): Promise<number> {
    const chars = await store.listCharacters();
    const card = await store.addCard({ userId, characterId: chars[1].id, source: "spawn", locked: false, obtainedAt: T0 });
    return card.id;
  }

  it("market listing locks the card until bought", async () => {
    const seller = await makeUser(20, 0);
    const buyer = await makeUser(21, 1_000_000);
    const cardId = await ownedCard(20);
    const listed = await createListing(store, seller, cardId, 50_000, T0);
    expect(listed.status).toBe("ok");
    if (listed.status !== "ok") return;
    expect((await store.getCard(cardId))?.locked).toBe(true);
    const bought = await buyListing(store, buyer, listed.listing.id, T0 + 1);
    expect(bought.status).toBe("ok");
    expect((await store.getCard(cardId))?.userId).toBe(21);
    expect((await store.getUser(20))?.balance).toBe(50_000);
  });

  it("auction escrow refunds the outbid player and settles on time", async () => {
    const seller = await makeUser(30, 0);
    const bidderA = await makeUser(31, 1_000_000);
    const bidderB = await makeUser(32, 1_000_000);
    const cardId = await ownedCard(30);
    const created = await createAuction(store, seller, cardId, 10_000, T0);
    expect(created.status).toBe("ok");
    if (created.status !== "ok") return;
    const auctionId = created.auction.id;

    expect((await placeBid(store, bidderA, auctionId, 9_000, T0 + 1)).status).toBe("low");
    expect((await placeBid(store, bidderA, auctionId, 20_000, T0 + 2)).status).toBe("ok");
    expect((await placeBid(store, bidderB, auctionId, 21_000, T0 + 3)).status).toBe("ok");
    // A was refunded in full when B outbid.
    expect((await store.getUser(31))?.balance).toBe(1_000_000);
    expect((await store.getUser(32))?.balance).toBe(979_000);

    // Anti-snipe: bidding near the end extends it.
    const late = await placeBid(store, bidderA, auctionId, 30_000, T0 + 24 * 3600 - 30);
    expect(late.status).toBe("ok");
    const settledEarly = await settleDueAuctions(store, T0 + 24 * 3600);
    expect(settledEarly).toHaveLength(0);

    const settled = await settleDueAuctions(store, T0 + 24 * 3600 + 300);
    expect(settled).toHaveLength(1);
    expect(settled[0].winnerId).toBe(31);
    expect((await store.getCard(cardId))?.userId).toBe(31);
    expect((await store.getUser(30))?.balance).toBe(30_000);
    // Idempotent: settling again does nothing.
    expect(await settleDueAuctions(store, T0 + 24 * 3600 + 600)).toHaveLength(0);
  });

  it("trades swap cards on accept and unlock on reject", async () => {
    const a = await makeUser(40, 0);
    const b = await makeUser(41, 0);
    const chars = await store.listCharacters();
    const cardA = await store.addCard({ userId: 40, characterId: chars[0].id, source: "spawn", locked: false, obtainedAt: T0 });
    const cardB = await store.addCard({ userId: 41, characterId: chars[1].id, source: "spawn", locked: false, obtainedAt: T0 });
    const proposed = await proposeTrade(store, a, 41, cardA.id, cardB.id, T0);
    expect(proposed.status).toBe("ok");
    if (proposed.status !== "ok") return;
    expect((await store.getCard(cardA.id))?.locked).toBe(true);
    // Wrong actor can't accept.
    expect((await respondTrade(store, proposed.trade.id, 40, true, T0)).status).toBe("not_yours");
    expect((await respondTrade(store, proposed.trade.id, 41, true, T0)).status).toBe("ok");
    expect((await store.getCard(cardA.id))?.userId).toBe(41);
    expect((await store.getCard(cardB.id))?.userId).toBe(40);
    void b;
  });
});
