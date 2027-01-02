import { beforeEach, describe, expect, it } from "vitest";
import { MemoryStore } from "../src/store/memory.js";
import {
  addStars, bioBonusClaimed, bombTarget, buyHint, buyItem, buyListing, buyShop, claimBioBonus,
  claimDaily, claimQuest, claimSetBonus, claimWeekly, collectionValue, consumeItem,
  createAuction, createListing, ensureUser, exchangeStars, generateCodeValue, getClaimWeights,
  getInventory, getStars, giftCard, grantPremium, hclaim, jackpotPlaysLeft, newCodeRow,
  noteGroupMessage, ownedUses, payCoins, pickSpawnCharacter, pinCharacter, pinnedOf,
  placeBid, proposeTrade, recordReferral, redeemCode, referralCount, respondTrade, rollJackpot,
  sellAllDuplicates, sellCard, sellDuplicate, setClaimWeight, settleDueAuctions, setsProgress,
  stealCoins, syncAchievements, tryCatch, unpinCharacter, useSkipTicket,
  calendarClaim, calendarState, claimAchievementReward, claimLevelReward, creditGameCoins, grantItem,
  levelState, memoryDeal, memoryFlip, quizAnswer, quizDeal, reelPlay,
} from "../src/services.js";
import { collectorLevel, reelPayout, reelRoll } from "../src/game.js";
import type { Store, User } from "../src/store/types.js";

const T0 = 1_730_000_000;
let store: Store;

async function makeUser(id: number, balance = 100_000): Promise<User> {
  const user = await ensureUser(store, { id, username: `u${id}`, first_name: `User${id}` }, T0);
  await store.patchUser(id, { balance });
  return (await store.getUser(id)) ?? user;
}

// Test-only fixture characters. The bot ships with no characters of its own.
const FIXTURES = [
  ...["Ash", "Birch", "Cedar", "Dune", "Elm", "Fern"].map((n, i) => ({ name: `River ${n}`, series: "River Mile", rarity: i < 4 ? "common" : "rare" })),
  { name: "Lumen Mirror", series: "Glass Court", rarity: "rare" },
  { name: "Orbit Sable", series: "High Arc", rarity: "mythic" },
  { name: "Quill Ember", series: "Glass Court", rarity: "common" },
  { name: "Heart Lantern", series: "Valentine Ward", rarity: "valentine" },
];

beforeEach(async () => {
  store = new MemoryStore();
  for (const f of FIXTURES) {
    const key = f.name.toLowerCase();
    await store.addCharacter({ name: f.name, nameKey: key, series: f.series, rarity: f.rarity, photo: null, catchCount: 0, art: "🎴" });
  }
});

describe("seeding + users", () => {
  it("starts with only the characters the owner adds", async () => {
    expect(await store.countCharacters()).toBe(FIXTURES.length);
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
    expect(generateCodeValue(() => 0)).toMatch(/^SUMMON-A+$/);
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

  it("hclaim enforces the daily quota (Fiona)", async () => {
    const user = await makeUser(18, 0);
    const first = await hclaim(store, user, T0, () => 0);
    expect(first.status).toBe("ok");
    const again = await hclaim(store, (await store.getUser(18))!, T0 + 60, () => 0);
    expect(again.status).toBe("quota");
    // Next UTC day resets the quota.
    const nextDay = await hclaim(store, (await store.getUser(18))!, T0 + 24 * 3600, () => 0);
    expect(nextDay.status).toBe("ok");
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

describe("sets, value, jackpot, referrals", () => {
  it("tracks series progress and pays a one-time set bonus", async () => {
    const user = await makeUser(77, 0);
    const progress = await setsProgress(store, user.id);
    const river = progress.find((s) => s.series === "River Mile")!;
    expect(river.total).toBe(6);
    expect(river.complete).toBe(false);
    const early = await claimSetBonus(store, user, "River Mile", T0);
    expect(early.status).toBe("incomplete");
    // Give the user every River Mile character.
    const catalogue = await store.listCharacters();
    for (const c of catalogue.filter((x) => x.series === "River Mile")) {
      await store.addCard({ userId: user.id, characterId: c.id, source: "test", locked: false, obtainedAt: T0 });
    }
    const claimed = await claimSetBonus(store, user, "river mile", T0);
    expect(claimed.status).toBe("ok");
    if (claimed.status === "ok") expect(claimed.bonus).toBe(6 * 2_500);
    expect((await store.getUser(user.id))?.balance).toBe(15_000);
    expect((await claimSetBonus(store, user, "River Mile", T0)).status).toBe("used");
    expect((await claimSetBonus(store, user, "Nope", T0)).status).toBe("unknown_series");
  });

  it("values only spare copies at the unified 10% duplicate rate", async () => {
    const user = await makeUser(78, 0);
    expect(await collectionValue(store, user.id)).toBe(0);
    const common = (await store.listCharacters()).find((c) => c.rarity === "common")!;
    await store.addCard({ userId: user.id, characterId: common.id, source: "test", locked: false, obtainedAt: T0 });
    // A lone copy is worth 0 to /sellall — last copies can't be sold.
    expect(await collectionValue(store, user.id)).toBe(0);
    await store.addCard({ userId: user.id, characterId: common.id, source: "test", locked: false, obtainedAt: T0 });
    await store.addCard({ userId: user.id, characterId: common.id, source: "test", locked: false, obtainedAt: T0 });
    // 2 spares × 10% of 15,000 = 3,000
    expect(await collectionValue(store, user.id)).toBe(3_000);
  });

  it("Fiona dice jackpot: 16+ wins 2000, else 5x score, max 2/day", async () => {
    const user = await makeUser(81, 0);
    expect(await jackpotPlaysLeft(store, 81, T0)).toBe(2);
    const small = await rollJackpot(store, user, [2, 3, 4], T0);
    expect(small.status).toBe("ok");
    if (small.status === "ok") {
      expect(small.score).toBe(9);
      expect(small.payout).toBe(45);
      expect(small.jackpot).toBe(false);
      expect(small.playsLeft).toBe(1);
    }
    const big = await rollJackpot(store, (await store.getUser(81))!, [6, 6, 5], T0);
    expect(big.status).toBe("ok");
    if (big.status === "ok") {
      expect(big.payout).toBe(2_000);
      expect(big.jackpot).toBe(true);
      expect(big.playsLeft).toBe(0);
    }
    expect((await rollJackpot(store, (await store.getUser(81))!, [6, 6, 6], T0)).status).toBe("limit");
    expect((await store.getUser(81))?.balance).toBe(2_045);
  });

  it("credits a referral exactly once per referee", async () => {
    await makeUser(91, 0);
    await makeUser(92, 0);
    expect(await recordReferral(store, 91, 92)).toBe(true);
    expect(await recordReferral(store, 91, 92)).toBe(false);
    expect(await recordReferral(store, 92, 92)).toBe(false);
    expect(await referralCount(store, 91)).toBe(1);
    expect(await referralCount(store, 92)).toBe(0);
  });

  it("redeems legacy FIONA- codes under the SUMMON- rename", async () => {
    const user = await makeUser(95, 0);
    await store.addCode(newCodeRow("FIONA-LEGACY", 777, null, 1));
    const result = await redeemCode(store, user, "SUMMON-LEGACY", T0);
    expect(result.status).toBe("ok");
    expect((await store.getUser(95))?.balance).toBe(777);
  });
});

describe("Fiona economy systems", () => {
  it("weekly pays once per week with premium multiplier", async () => {
    const user = await makeUser(201, 0);
    const first = await claimWeekly(store, user, T0);
    expect(first.status).toBe("ok");
    if (first.status === "ok") expect(first.amount).toBe(2_000);
    expect((await claimWeekly(store, (await store.getUser(201))!, T0 + 3600)).status).toBe("wait");
    const premium = await makeUser(202, 0);
    await grantPremium(store, 202, "diamond", T0);
    const boosted = await claimWeekly(store, (await store.getUser(202))!, T0);
    if (boosted.status === "ok") expect(boosted.amount).toBe(3_000);
  });

  it("premium renewals extend the term and never demote a higher tier", async () => {
    const user = await makeUser(220, 0);
    await grantPremium(store, 220, "diamond", T0);
    const diamond = await store.getUser(220);
    expect(diamond?.premiumTier).toBe("diamond");
    expect(diamond?.premiumUntil).toBe(T0 + 30 * 86_400);

    // Renewing on Silver keeps Diamond and stacks the 30 days onto the term.
    await grantPremium(store, 220, "silver", T0 + 1000);
    const renewed = await store.getUser(220);
    expect(renewed?.premiumTier).toBe("diamond");
    expect(renewed?.premiumUntil).toBe(T0 + 60 * 86_400);

    // An expired membership takes the tier that was bought.
    const other = await makeUser(221, 0);
    await grantPremium(store, 221, "silver", T0);
    await grantPremium(store, 221, "gold", T0 + 40 * 86_400);
    expect((await store.getUser(221))?.premiumTier).toBe("gold");
  });

  it("stars wallet: bio bonus pays once, exchange converts at 1000/min 100", async () => {
    const user = await makeUser(203, 0);
    expect(await bioBonusClaimed(store, 203)).toBe(false);
    const claimed = await claimBioBonus(store, user, T0);
    expect(claimed.status).toBe("claimed");
    expect(await getStars(store, 203)).toBe(8);
    expect((await store.getUser(203))?.balance).toBe(20_000);
    expect((await claimBioBonus(store, (await store.getUser(203))!, T0)).status).toBe("already");
    expect((await exchangeStars(store, (await store.getUser(203))!, 50)).status).toBe("min");
    expect((await exchangeStars(store, (await store.getUser(203))!, 100)).status).toBe("poor");
    await addStars(store, 203, 200);
    const swapped = await exchangeStars(store, (await store.getUser(203))!, 150);
    expect(swapped.status).toBe("ok");
    if (swapped.status === "ok") expect(swapped.coins).toBe(150_000);
    expect(await getStars(store, 203)).toBe(58);
  });

  it("market items: buy caps, premium free, consume, expiry", async () => {
    const user = await makeUser(204, 50_000);
    const bought = await buyItem(store, user, "magnet", T0);
    expect(bought.status).toBe("ok");
    if (bought.status === "ok") expect(bought.cost).toBe(10_000);
    expect(await ownedUses(store, 204, "magnet", T0)).toBe(5);
    expect((await buyItem(store, (await store.getUser(204))!, "magnet", T0)).status).toBe("cap");
    expect(await consumeItem(store, 204, "magnet", T0)).toBe(1);
    expect(await ownedUses(store, 204, "magnet", T0)).toBe(4);
    expect(await ownedUses(store, 204, "magnet", T0 + 25 * 3600)).toBe(0);
    const vip = await makeUser(205, 0);
    await grantPremium(store, 205, "silver", T0);
    const free = await buyItem(store, (await store.getUser(205))!, "xp", T0);
    expect(free.status).toBe("ok");
    if (free.status === "ok") expect(free.cost).toBe(0);
  });

  it("bomb steals a card, shield blocks both, cooldown applies", async () => {
    const attacker = await makeUser(206, 500_000);
    const victim = await makeUser(207, 0);
    const chars = await store.listCharacters();
    await store.addCard({ userId: 207, characterId: chars[0].id, source: "spawn", locked: false, obtainedAt: T0 });
    await buyItem(store, attacker, "bomb", T0);
    const hit = await bombTarget(store, attacker, 207, T0, () => 0);
    expect(hit.status).toBe("ok");
    expect(await store.cardsByUser(206)).toHaveLength(1);
    expect(await store.cardsByUser(207)).toHaveLength(0);
    expect((await bombTarget(store, attacker, 207, T0 + 60, () => 0)).status).toBe("cooldown");
    await store.patchUser(207, { balance: 50_000 });
    const attacker2 = await makeUser(208, 500_000);
    await store.addCard({ userId: 207, characterId: chars[1].id, source: "spawn", locked: false, obtainedAt: T0 });
    await buyItem(store, (await store.getUser(208))!, "bomb", T0);
    await buyItem(store, (await store.getUser(207))!, "bshield", T0);
    expect((await bombTarget(store, (await store.getUser(208))!, 207, T0 + 100, () => 0)).status).toBe("blocked_shield");
    expect(await store.cardsByUser(207)).toHaveLength(1);
  });

  it("steal moves tiered coins and respects shields + cooldown", async () => {
    const thief = await makeUser(209, 0);
    const victim = await makeUser(210, 100_000);
    const hit = await stealCoins(store, thief, 210, T0, () => 0.5);
    expect(hit.status).toBe("ok");
    if (hit.status === "ok") expect(hit.amount).toBeGreaterThan(0);
    expect((await stealCoins(store, thief, 210, T0 + 60, () => 0.5)).status).toBe("cooldown");
    await buyItem(store, (await store.getUser(210))!, "sshield", T0);
    const thief2 = await makeUser(211, 0);
    expect((await stealCoins(store, thief2, 210, T0 + 120, () => 0.5)).status).toBe("blocked_shield");
  });

  it("skip ticket resets daily and loads shields", async () => {
    const user = await makeUser(212, 100_000);
    await store.patchUser(212, { lastDaily: T0 });
    await buyItem(store, user, "skip", T0);
    expect((await useSkipTicket(store, (await store.getUser(212))!, 1, T0)).status).toBe("ok");
    expect((await store.getUser(212))?.lastDaily).toBe(0);
    expect((await useSkipTicket(store, (await store.getUser(212))!, 2, T0)).status).toBe("ok");
    expect(await ownedUses(store, 212, "bshield", T0)).toBeGreaterThan(0);
    expect((await useSkipTicket(store, (await store.getUser(212))!, 9, T0)).status).toBe("bad_mode");
  });

  it("pins are capped and owner-scoped", async () => {
    const user = await makeUser(213, 0);
    const chars = await store.listCharacters();
    await store.addCard({ userId: 213, characterId: chars[0].id, source: "spawn", locked: false, obtainedAt: T0 });
    expect((await pinCharacter(store, user, chars[0].id)).status).toBe("ok");
    expect((await pinCharacter(store, user, chars[0].id)).status).toBe("already");
    expect((await pinCharacter(store, user, chars[1].id)).status).toBe("not_owned");
    expect(await pinnedOf(store, 213)).toEqual([chars[0].id]);
    expect(await unpinCharacter(store, 213, chars[0].id)).toEqual([]);
  });

  it("sell duplicate protects the last copy (Fiona)", async () => {
    const user = await makeUser(214, 0);
    const chars = await store.listCharacters();
    const common = chars.find((c) => c.rarity === "common")!;
    await store.addCard({ userId: 214, characterId: common.id, source: "spawn", locked: false, obtainedAt: T0 });
    expect((await sellDuplicate(store, user, common.name)).status).toBe("last_copy");
    await store.addCard({ userId: 214, characterId: common.id, source: "spawn", locked: false, obtainedAt: T0 });
    const sold = await sellDuplicate(store, (await store.getUser(214))!, common.name);
    expect(sold.status).toBe("ok");
    if (sold.status === "ok") expect(sold.amount).toBe(1_500); // 10% of 15k
    expect(await store.cardsByUser(214)).toHaveLength(1);
  });

  it("claim weights are owner-tunable and premium raises quota", async () => {
    expect(await setClaimWeight(store, "common", 0)).toBe(true);
    expect((await getClaimWeights(store)).common).toBe(0);
    expect(await setClaimWeight(store, "common", 500)).toBe(false);
    const user = await makeUser(215, 0);
    await grantPremium(store, 215, "gold", T0);
    const first = await hclaim(store, (await store.getUser(215))!, T0, () => 0);
    expect(first.status).toBe("ok");
    if (first.status === "ok") {
      expect(first.quota).toBe(3);
      expect(first.premium).toBe(true);
      expect(["legendary", "mythic", "celestial", "luxury", "limited", "special"]).toContain(first.character.rarity);
    }
    const second = await hclaim(store, (await store.getUser(215))!, T0, () => 0);
    expect(second.status).toBe("ok");
  });

  it("catching pays the 40-coin Fiona reward", async () => {
    const user = await makeUser(216, 0);
    const ch = (await pickSpawnCharacter(store, -55, () => 0))!;
    await store.putSpawn({ chatId: -55, characterId: ch.id, messageId: 1, expiresAt: T0 + 120, hintUsed: false });
    const result = await tryCatch(store, -55, user, ch.name, T0);
    expect(result.status).toBe("caught");
    expect((await store.getUser(216))?.balance).toBe(40);
  });
});

describe("store full-user wipe (Fiona /kill f + /removeall)", () => {
  it("deleteUserFull removes cards, meta state and the user row", async () => {
    const user = await makeUser(301, 0);
    const chars = await store.listCharacters();
    await store.addCard({ userId: 301, characterId: chars[0].id, source: "spawn", locked: false, obtainedAt: T0 });
    await store.metaSet("stars:301", "50");
    await store.metaSet("claimday:301:2026-12-24", "2");
    await store.metaSet("stars:3010", "99");
    await store.deleteUserFull(301);
    expect(await store.getUser(301)).toBeNull();
    expect(await store.cardsByUser(301)).toHaveLength(0);
    expect(await store.metaGet("stars:301")).toBeNull();
    expect(await store.metaGet("claimday:301:2026-12-24")).toBeNull();
    // Neighbouring ids must survive the prefix cleanup.
    expect(await store.metaGet("stars:3010")).toBe("99");
    const listed = await store.metaList("stars:301");
    expect(listed.map((r) => r.key)).toEqual(["stars:3010"]);
  });
});

describe("round 4: seasonal spawns + event mode", () => {
  const FEB = Date.UTC(2026, 1, 10) / 1000; // 2026-02-10 UTC
  const JUL = Date.UTC(2026, 6, 10) / 1000; // 2026-07-10 UTC

  it("valentine floods chat in February but not July", async () => {
    const { RARITIES } = await import("../src/game.js");
    for (const r of RARITIES) await store.setWeight(0, r.key, 0);
    await store.setWeight(0, "common", 10);
    await store.setWeight(0, "valentine", 1);
    const winter = await pickSpawnCharacter(store, 0, () => 0.8, FEB);
    expect(winter?.rarity).toBe("valentine");
    const summer = await pickSpawnCharacter(store, 0, () => 0.8, JUL);
    expect(summer?.rarity).toBe("common");
    // restore defaults for other tests sharing this store
    for (const r of RARITIES) await store.setWeight(0, r.key, r.weight);
  });

  it("event multiplier scales catch, daily and spin payouts", async () => {
    await store.metaSet("event_mult", "2");
    try {
      const user = await makeUser(401, 0);
      const daily = await claimDaily(store, user, T0);
      expect(daily.status).toBe("ok");
      if (daily.status === "ok") expect(daily.payout).toBe(10_000);
      const ch = (await pickSpawnCharacter(store, -66, () => 0))!;
      await store.putSpawn({ chatId: -66, characterId: ch.id, messageId: 1, expiresAt: T0 + 120, hintUsed: false });
      expect((await tryCatch(store, -66, (await store.getUser(401))!, ch.name, T0)).status).toBe("caught");
      expect((await store.getUser(401))?.balance).toBe(10_000 + 80);
    } finally {
      await store.metaSet("event_mult", "");
    }
  });
});

describe("round 5: mini-app games + rewards", () => {
  it("quiz pays base then streak bonus, wrong answer resets", async () => {
    const user = await makeUser(501, 0);
    const deal = (await quizDeal(store, 501, T0, () => 0.3))!;
    expect(deal.options).toHaveLength(4);
    expect(deal.options).toContain(deal.character.name);
    const right = deal.options.indexOf(deal.character.name);
    const a1 = await quizAnswer(store, user, deal.questionId, right, T0);
    expect(a1.status).toBe("ok");
    if (a1.status === "ok") { expect(a1.payout).toBe(150); expect(a1.streak).toBe(1); }
    const deal2 = (await quizDeal(store, 501, T0 + 10, () => 0.7))!;
    const a2 = await quizAnswer(store, (await store.getUser(501))!, deal2.questionId, deal2.options.indexOf(deal2.character.name), T0 + 10);
    if (a2.status === "ok") { expect(a2.payout).toBe(175); expect(a2.streak).toBe(2); }
    const deal3 = (await quizDeal(store, 501, T0 + 20, () => 0.1))!;
    const wrongIdx = (deal3.options.indexOf(deal3.character.name) + 1) % 4;
    const a3 = await quizAnswer(store, (await store.getUser(501))!, deal3.questionId, wrongIdx, T0 + 20);
    expect(a3.status).toBe("wrong");
    if (a3.status === "wrong") expect(a3.streak).toBe(0);
    expect((await quizAnswer(store, (await store.getUser(501))!, "nope", 0, T0 + 30)).status).toBe("expired");
    expect((await store.getUser(501))?.balance).toBe(325);
  });

  it("memory match verifies pairs server-side and pays perfect bonus", async () => {
    const user = await makeUser(502, 0);
    const deal = (await memoryDeal(store, 502, T0, () => 0.42))!;
    expect(deal.tiles).toBe(12);
    // Peek at the dealt state (test-only) to play perfectly.
    const st = JSON.parse((await store.metaGet("memgame:502"))!) as { faces: number[] };
    const byFace = new Map<number, number[]>();
    st.faces.forEach((face, pos) => { byFace.set(face, [...(byFace.get(face) ?? []), pos]); });
    let last: unknown = null;
    for (const positions of byFace.values()) {
      await memoryFlip(store, user, deal.gameId, positions[0], T0 + 1);
      last = await memoryFlip(store, (await store.getUser(502))!, deal.gameId, positions[1], T0 + 2);
    }
    expect((last as { complete?: boolean }).complete).toBe(true);
    expect((last as { payout?: number }).payout).toBe(250 + 6 * 50 + 300);
    expect((await store.getUser(502))?.balance).toBe(850);
    expect((await memoryFlip(store, user, deal.gameId, 0, T0 + 3)).status).toBe("expired");
  });

  it("reel pays triples/pairs under the 15-play daily limit", async () => {
    expect(reelPayout(reelRoll(() => 0))).toBe(300); // ⚪⚪⚪
    const jackpotSymbols = reelRoll(() => 0.999);
    expect(reelPayout(jackpotSymbols)).toBe(7_777); // 🔮🔮🔮
    const user = await makeUser(503, 0);
    for (let i = 0; i < 15; i += 1) {
      const r = await reelPlay(store, user, T0, () => 0);
      expect(r.status).toBe("ok");
    }
    expect((await reelPlay(store, (await store.getUser(503))!, T0, () => 0)).status).toBe("limit");
    expect((await store.getUser(503))?.balance).toBe(15 * 300);
  });

  it("daily game cap clamps payouts at 12,000", async () => {
    const user = await makeUser(504, 0);
    const first = await creditGameCoins(store, user, 8_000, T0);
    expect(first.credited).toBe(8_000);
    const second = await creditGameCoins(store, (await store.getUser(504))!, 9_000, T0);
    expect(second.credited).toBe(4_000);
    expect(second.capped).toBe(true);
    const third = await creditGameCoins(store, (await store.getUser(504))!, 100, T0);
    expect(third.credited).toBe(0);
  });

  it("calendar ladder advances daily and resets after a gap", async () => {
    const user = await makeUser(505, 0);
    const c1 = await calendarClaim(store, user, T0);
    expect(c1.status).toBe("ok");
    if (c1.status === "ok") { expect(c1.amount).toBe(1_000); expect(c1.dayIndex).toBe(0); }
    expect((await calendarClaim(store, (await store.getUser(505))!, T0 + 3600)).status).toBe("already");
    const c2 = await calendarClaim(store, (await store.getUser(505))!, T0 + 86_400);
    if (c2.status === "ok") { expect(c2.amount).toBe(1_500); expect(c2.dayIndex).toBe(1); }
    const c3 = await calendarClaim(store, (await store.getUser(505))!, T0 + 86_400 * 4);
    if (c3.status === "ok") { expect(c3.amount).toBe(1_000); expect(c3.dayIndex).toBe(0); }
    const st = await calendarState(store, 505, T0 + 86_400 * 4);
    expect(st.claimedToday).toBe(true);
    expect(st.nextReward).toBe(1_500);
  });

  it("achievement rewards pay once, after unlock", async () => {
    const user = await makeUser(506, 0);
    expect((await claimAchievementReward(store, user, "first_catch", T0)).status).toBe("locked");
    await store.grantAchievement(506, "first_catch", T0);
    const claimed = await claimAchievementReward(store, user, "first_catch", T0);
    expect(claimed.status).toBe("ok");
    if (claimed.status === "ok") expect(claimed.reward).toBe(500);
    expect((await claimAchievementReward(store, (await store.getUser(506))!, "first_catch", T0)).status).toBe("claimed");
    expect((await claimAchievementReward(store, (await store.getUser(506))!, "nope", T0)).status).toBe("unknown");
  });

  it("collector levels pay milestones in order", async () => {
    expect(collectorLevel({ claims: 0, unique: 0, cards: 0 })).toBe(1);
    expect(collectorLevel({ claims: 200, unique: 0, cards: 0 })).toBe(6);
    const user = await makeUser(507, 0);
    await store.patchUser(507, { claims: 200 });
    const st = await levelState(store, 507);
    expect(st.level).toBe(6);
    const c1 = await claimLevelReward(store, (await store.getUser(507))!);
    expect(c1.status).toBe("ok");
    if (c1.status === "ok") { expect(c1.level).toBe(3); expect(c1.coins).toBe(2_000); }
    const c2 = await claimLevelReward(store, (await store.getUser(507))!);
    if (c2.status === "ok") { expect(c2.level).toBe(5); expect(c2.stars).toBe(25); }
    expect((await claimLevelReward(store, (await store.getUser(507))!)).status).toBe("none");
    expect(await getStars(store, 507)).toBe(25);
  });

  it("grantItem drops a usable item row", async () => {
    const user = await makeUser(508, 0);
    expect(await grantItem(store, 508, "magnet", T0)).toBe(true);
    expect(await ownedUses(store, 508, "magnet", T0)).toBe(5);
    expect(await grantItem(store, 508, "nope", T0)).toBe(false);
    void user;
  });
});

describe("round 6: unified selling, streak freeze, catch bonuses", () => {
  it("sellCard refuses the last copy and pays 10% for a spare (fresh balance)", async () => {
    const user = await makeUser(601, 1_000);
    const ch = (await store.listCharacters()).find((c) => c.rarity === "rare")!;
    const only = await store.addCard({ userId: 601, characterId: ch.id, source: "test", locked: false, obtainedAt: T0 });
    expect((await sellCard(store, user, only.id)).status).toBe("last_copy");
    const spare = await store.addCard({ userId: 601, characterId: ch.id, source: "test", locked: false, obtainedAt: T0 });
    // Stale snapshot: DB balance moved after `user` was read — must not clobber it.
    await store.patchUser(601, { balance: 5_000 });
    const res = await sellCard(store, user, spare.id);
    expect(res.status).toBe("ok");
    if (res.status === "ok") {
      expect(res.amount).toBe(2_500); // 10% of rare 25,000
      expect(res.copiesLeft).toBe(1);
    }
    expect((await store.getUser(601))?.balance).toBe(7_500);
    // Locked spare can't be sold either.
    const locked = await store.addCard({ userId: 601, characterId: ch.id, source: "test", locked: true, obtainedAt: T0 });
    expect((await sellCard(store, (await store.getUser(601))!, locked.id)).status).toBe("locked");
  });

  it("streak freeze saves a broken streak exactly once", async () => {
    const user = await makeUser(602, 100_000);
    await store.patchUser(602, { lastDaily: T0, streak: 6, bestStreak: 6 });
    const bought = await buyItem(store, (await store.getUser(602))!, "freeze", T0);
    expect(bought.status).toBe("ok");
    // 3 days later: grace (48h) has passed — freeze should keep the streak.
    const saved = await claimDaily(store, (await store.getUser(602))!, T0 + 3 * 86_400);
    expect(saved.status).toBe("ok");
    if (saved.status === "ok") {
      expect(saved.freezeUsed).toBe(true);
      expect(saved.streak).toBe(7);
    }
    expect(await ownedUses(store, 602, "freeze", T0 + 3 * 86_400)).toBe(0);
    // Without a freeze the next gap resets to 1.
    const again = await claimDaily(store, (await store.getUser(602))!, T0 + 6 * 86_400);
    expect(again.status).toBe("ok");
    if (again.status === "ok") {
      expect(again.freezeUsed).toBe(false);
      expect(again.streak).toBe(1);
    }
    void user;
  });

  it("duplicate catches pay a consolation and every 10th catch a milestone bonus", async () => {
    const user = await makeUser(603, 0);
    const ch = (await pickSpawnCharacter(store, -77, () => 0))!;
    await store.addCard({ userId: 603, characterId: ch.id, source: "test", locked: false, obtainedAt: T0 });
    await store.putSpawn({ chatId: -77, characterId: ch.id, messageId: 1, expiresAt: T0 + 120, hintUsed: false });
    const dup = await tryCatch(store, -77, user, ch.name, T0);
    expect(dup.status).toBe("caught");
    if (dup.status === "caught") {
      expect(dup.isNew).toBe(false);
      expect(dup.duplicateBonus).toBe(25);
      expect(dup.milestoneBonus).toBe(0);
      expect(dup.catchPay).toBe(40);
    }
    expect((await store.getUser(603))?.balance).toBe(65);
    // 9 lifetime catches → this one is #10: +500 milestone.
    await store.patchUser(603, { claims: 9 });
    const ch2 = (await pickSpawnCharacter(store, -78, () => 0.5))!;
    await store.putSpawn({ chatId: -78, characterId: ch2.id, messageId: 1, expiresAt: T0 + 120, hintUsed: false });
    const tenth = await tryCatch(store, -78, (await store.getUser(603))!, ch2.name, T0 + 10);
    expect(tenth.status).toBe("caught");
    if (tenth.status === "caught") expect(tenth.milestoneBonus).toBe(500);
    expect((await store.getUser(603))?.balance).toBe(65 + 40 + (tenth.status === "caught" && !tenth.isNew ? 25 : 0) + 500);
  });

  it("buyHint charges the fresh balance, not a stale snapshot", async () => {
    const user = await makeUser(604, 1_000);
    const ch = (await pickSpawnCharacter(store, -79, () => 0))!;
    await store.putSpawn({ chatId: -79, characterId: ch.id, messageId: 1, expiresAt: T0 + 120, hintUsed: false });
    await store.patchUser(604, { balance: 2_000 }); // snapshot `user` still says 1,000
    const res = await buyHint(store, -79, user, T0);
    expect(res.status).toBe("ok");
    expect((await store.getUser(604))?.balance).toBe(1_950);
  });
});
