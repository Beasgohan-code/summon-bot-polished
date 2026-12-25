// Game services: every economy/collection rule lives here, framework-free.
// Handlers (Telegram) and the Mini App API both call these functions, so a
// rule fixed once is fixed everywhere. All functions take `now` (unix sec)
// explicitly so tests are deterministic.

import {
  ACHIEVEMENTS, ANTI_SNIPE_SECONDS, AUCTION_DURATION, BIO_BONUS_COINS, BIO_BONUS_STARS,
  BOMB_COOLDOWN, CATCH_REWARD, DAILY_COOLDOWN, EXCHANGE_MIN_STARS, EXCHANGE_RATE,
  HIGH_RARITY_KEYS, HINT_PRICE, ITEM_TTL, JACKPOT_DAILY_LIMIT, JACKPOT_MIN_SCORE,
  JACKPOT_MULTIPLIER, JACKPOT_REWARD, MARKET_ITEM_BY_KEY, MIN_LISTING_PRICE, PIN_CAP,
  PREMIUM_SECONDS, QUESTS, QuestKey, RARITY_BY_KEY, RARITIES, SHOP_RARITIES,
  SPIN_COOLDOWN, STEAL_COOLDOWN, WEEKLY_REWARD, achievementKeys, dayKey, duplicateSellValue,
  hintText, minBid, nextStreak, normalizeName, pickRarity, pickSpinReward, premiumActive,
  betterTier, shopPrice, stealRange, tierClaims, tierCoinMultiplier, tierOddsBoost, tierOf,
  CATCH_MILESTONE_BONUS, CATCH_MILESTONE_EVERY, DUPLICATE_CATCH_BONUS, FREEZE_ITEM_TTL,
  PREMIUM_TIER_BY_KEY, ACHIEVEMENT_REWARDS, CALENDAR_REWARDS, GAME_DAILY_CAP,
  LEVEL_MILESTONES, QUIZ_BASE_REWARD, QUIZ_MAX_STREAK_BONUS, QUIZ_STREAK_BONUS,
  REEL_DAILY_PLAYS, dailyPayout, reelPayout, reelRoll, seasonalMultiplier,
  SET_BONUS_PER_CHARACTER, collectorLevel, levelScore, levelThreshold,
} from "./game.js";
import type {
  Auction, Card, Character, Group, Listing, RedeemCode, Store, TradeRow, User,
} from "./store/types.js";
import { newUser } from "./store/types.js";

export type Rng = () => number;

// ---------------------------------------------------------------- users/groups

export async function ensureUser(
  store: Store,
  tg: { id: number; username?: string; first_name?: string },
  now: number,
): Promise<User> {
  const existing = await store.getUser(tg.id);
  if (!existing) {
    return store.upsertUser(newUser({
      id: tg.id,
      username: tg.username ?? null,
      firstName: tg.first_name ?? "",
      balance: 500,
      createdAt: now,
      lastSeen: now,
    }, now));
  }
  const patch: Partial<User> = { lastSeen: now };
  if (tg.username !== undefined) patch.username = tg.username ?? null;
  if (tg.first_name) patch.firstName = tg.first_name;
  return (await store.patchUser(tg.id, patch)) ?? existing;
}

export async function ensureGroup(
  store: Store,
  chatId: number,
  title: string,
): Promise<Group> {
  const existing = await store.getGroup(chatId);
  if (existing) {
    if (title && title !== existing.title) {
      return (await store.patchGroup(chatId, { title })) ?? existing;
    }
    return existing;
  }
  const group: Group = {
    chatId, title, spawnEvery: 100, msgCount: 0, enabled: true,
    welcome: "", warnLimit: 3, spawnSeconds: 120, locked: false,
  };
  return store.upsertGroup(group);
}

export function rollQuestDay(user: User, now: number): User {
  const today = dayKey(now);
  if (user.questDay === today) return user;
  return {
    ...user, questDay: today, questCatch: 0, questMsgs: 0,
    questCatchClaimed: false, questMsgsClaimed: false, questDailyClaimed: false,
  };
}

async function saveRolled(store: Store, user: User, now: number): Promise<User> {
  const rolled = rollQuestDay(user, now);
  if (rolled.questDay !== user.questDay) {
    return (await store.patchUser(user.id, {
      questDay: rolled.questDay, questCatch: 0, questMsgs: 0,
      questCatchClaimed: false, questMsgsClaimed: false, questDailyClaimed: false,
    })) ?? rolled;
  }
  return user;
}

export async function syncAchievements(
  store: Store, userIn: User, now: number,
): Promise<{ user: User; fresh: string[] }> {
  const user = (await store.getUser(userIn.id)) ?? userIn;
  const cards = await store.cardsByUser(user.id);
  const chars = new Map<number, Character>();
  for (const card of cards) {
    if (!chars.has(card.characterId)) {
      const ch = await store.getCharacter(card.characterId);
      if (ch) chars.set(ch.id, ch);
    }
  }
  const keys = achievementKeys({
    claims: user.claims,
    bestStreak: user.bestStreak,
    balance: user.balance,
    ownedRarities: new Set([...chars.values()].map((c) => c.rarity)),
    uniqueOwned: chars.size,
    premium: premiumActive(user.premiumUntil, now),
    marketDeals: user.marketDeals,
  });
  const labels = new Map(ACHIEVEMENTS);
  const fresh: string[] = [];
  for (const key of keys) {
    if (await store.grantAchievement(user.id, key, now)) {
      fresh.push(labels.get(key) ?? key);
    }
  }
  return { user, fresh };
}

// ---------------------------------------------------------------- characters

export async function findCharacterByGuess(store: Store, raw: string): Promise<Character | null> {
  const key = normalizeName(raw);
  if (!key) return null;
  const direct = await store.getCharacterByKey(key);
  if (direct) return direct;
  const aliasId = await store.metaGet(`alias:${key}`);
  if (aliasId) {
    const byAlias = await store.getCharacter(Number(aliasId));
    if (byAlias) return byAlias;
  }
  return null;
}

export async function registerAlias(store: Store, alias: string, characterId: number): Promise<void> {
  const key = normalizeName(alias);
  if (key) await store.metaSet(`alias:${key}`, String(characterId));
}

export async function pickSpawnCharacter(
  store: Store, chatId: number, rng: Rng = Math.random, nowSec?: number,
): Promise<Character | null> {
  const all = await store.listCharacters();
  if (all.length === 0) return null;
  const stored = await store.getWeights(chatId);
  const at = new Date((nowSec ?? Math.floor(Date.now() / 1000)) * 1000);
  const weights: Record<string, number> = {};
  for (const r of RARITIES) {
    weights[r.key] = (stored[r.key] ?? r.weight) * seasonalMultiplier(r.key, at);
  }
  const rarity = pickRarity(weights, rng);
  const candidates = all.filter((c) => c.rarity === rarity.key);
  const pool = candidates.length > 0 ? candidates : all;
  return pool[Math.floor(rng() * pool.length)];
}

// ---------------------------------------------------------------- spawning

export type CatchResult =
  | { status: "caught"; character: Character; card: Card; isNew: boolean; catchPay: number; duplicateBonus: number; milestoneBonus: number }
  | { status: "no_spawn" }
  | { status: "expired" }
  | { status: "miss"; spawnCharacter: Character };

/** Owner event mode (/event): global coin multiplier from meta, 1 = off. */
export async function eventMultiplier(store: Store): Promise<number> {
  const raw = Number((await store.metaGet("event_mult").catch(() => null)) ?? "1");
  if (!Number.isFinite(raw)) return 1;
  return Math.min(10, Math.max(1, raw));
}

export async function tryCatch(
  store: Store, chatId: number, guesser: User, guessRaw: string, now: number,
): Promise<CatchResult> {
  const spawn = await store.getSpawn(chatId);
  if (!spawn) return { status: "no_spawn" };
  const character = await store.getCharacter(spawn.characterId);
  if (!character) {
    await store.deleteSpawn(chatId);
    return { status: "no_spawn" };
  }
  if (spawn.expiresAt <= now) {
    await store.deleteSpawn(chatId);
    return { status: "expired" };
  }
  const guessed = await findCharacterByGuess(store, guessRaw);
  if (!guessed || guessed.id !== character.id) {
    return { status: "miss", spawnCharacter: character };
  }
  const before = await store.cardsByUser(guesser.id);
  const isNew = !before.some((c) => c.characterId === character.id);
  const card = await store.addCard({
    userId: guesser.id, characterId: character.id, source: "spawn",
    locked: false, obtainedAt: now,
  });
  await store.deleteSpawn(chatId);
  await store.patchCharacter(character.id, { catchCount: character.catchCount + 1 });
  const rolled = await saveRolled(store, guesser, now);
  const catchPay = Math.round(CATCH_REWARD * (await eventMultiplier(store)));
  const duplicateBonus = isNew ? 0 : DUPLICATE_CATCH_BONUS;
  const newClaims = rolled.claims + 1;
  const milestoneBonus = newClaims % CATCH_MILESTONE_EVERY === 0 ? CATCH_MILESTONE_BONUS : 0;
  await store.patchUser(guesser.id, {
    claims: newClaims,
    questCatch: rolled.questCatch + 1,
    balance: rolled.balance + catchPay + duplicateBonus + milestoneBonus,
  });
  return { status: "caught", character, card, isNew, catchPay, duplicateBonus, milestoneBonus };
}

export type HintResult =
  | { status: "ok"; text: string; character: Character; price: number }
  | { status: "no_spawn" | "expired" | "used" | "poor" };

export async function buyHint(store: Store, chatId: number, user: User, now: number): Promise<HintResult> {
  const spawn = await store.getSpawn(chatId);
  if (!spawn) return { status: "no_spawn" };
  if (spawn.expiresAt <= now) {
    await store.deleteSpawn(chatId);
    return { status: "expired" };
  }
  if (spawn.hintUsed) return { status: "used" };
  const fresh = (await store.getUser(user.id)) ?? user;
  if (fresh.balance < HINT_PRICE) return { status: "poor" };
  const character = await store.getCharacter(spawn.characterId);
  if (!character) return { status: "no_spawn" };
  await store.patchUser(user.id, { balance: fresh.balance - HINT_PRICE });
  await patchSpawnHint(store, chatId, true);
  return { status: "ok", text: hintText(character.name, character.series), character, price: HINT_PRICE };
}

// putSpawn with only hintUsed flipped (Spawn rows are whole-value in D1).
async function patchSpawnHint(store: Store, chatId: number, hintUsed: boolean): Promise<void> {
  const spawn = await store.getSpawn(chatId);
  if (spawn) await store.putSpawn({ ...spawn, hintUsed });
}
// ---------------------------------------------------------------- economy

export type DailyResult =
  | { status: "ok"; payout: number; streak: number; balance: number; freezeUsed: boolean }
  | { status: "wait"; waitSeconds: number };

export async function claimDaily(store: Store, userIn: User, now: number): Promise<DailyResult> {
  const user = (await store.getUser(userIn.id)) ?? userIn;
  if (user.lastDaily > 0 && now - user.lastDaily < DAILY_COOLDOWN) {
    return { status: "wait", waitSeconds: user.lastDaily + DAILY_COOLDOWN - now };
  }
  let streak = nextStreak(user.lastDaily, user.streak, now);
  // ❄️ Streak freeze: a missed day would reset the streak — spend one
  // freeze item (if held) to keep it alive instead.
  let freezeUsed = false;
  if (streak === 1 && user.lastDaily > 0 && user.streak > 1
    && (await ownedUses(store, user.id, "freeze", now)) > 0) {
    if ((await consumeItem(store, user.id, "freeze", now)) > 0) {
      streak = user.streak + 1;
      freezeUsed = true;
    }
  }
  const payout = Math.floor(dailyPayout(streak) * (await eventMultiplier(store)));
  const balance = user.balance + payout;
  const updated = await store.patchUser(user.id, {
    lastDaily: now, streak, bestStreak: Math.max(user.bestStreak, streak), balance,
  });
  void updated;
  return { status: "ok", payout, streak, balance, freezeUsed };
}

export type SpinResult =
  | { status: "ok"; reward: number; baseReward: number; balance: number }
  | { status: "wait"; waitSeconds: number };

/** Fiona daily spin: weighted reward table × premium coin multiplier. */
export async function markSpin(
  store: Store, userIn: User, now: number, rng: Rng = Math.random,
): Promise<SpinResult> {
  const user = (await store.getUser(userIn.id)) ?? userIn;
  if (user.lastSpin > 0 && now - user.lastSpin < SPIN_COOLDOWN) {
    return { status: "wait", waitSeconds: user.lastSpin + SPIN_COOLDOWN - now };
  }
  const baseReward = pickSpinReward(rng);
  const tier = tierOf(user.premiumTier, user.premiumUntil, now);
  const reward = Math.floor(baseReward * tierCoinMultiplier(tier) * (await eventMultiplier(store)));
  const balance = user.balance + reward;
  await store.patchUser(user.id, { lastSpin: now, balance });
  return { status: "ok", reward, baseReward, balance };
}

export type QuestResult =
  | { status: "ok"; reward: number; balance: number }
  | { status: "used" }
  | { status: "unfinished"; progress: number; goal: number };

export async function claimQuest(store: Store, userIn: User, key: QuestKey, now: number): Promise<QuestResult> {
  const base = (await store.getUser(userIn.id)) ?? userIn;
  let user = await saveRolled(store, base, now);
  const quest = QUESTS[key];
  const progress = key === "catch"
    ? user.questCatch
    : key === "msgs"
      ? user.questMsgs
      : dayKey(user.lastDaily) === dayKey(now) && user.lastDaily > 0 ? 1 : 0;
  const claimedFlag = key === "catch"
    ? user.questCatchClaimed
    : key === "msgs" ? user.questMsgsClaimed : user.questDailyClaimed;
  if (claimedFlag) return { status: "used" };
  if (progress < quest.goal) return { status: "unfinished", progress, goal: quest.goal };
  const balance = user.balance + quest.reward;
  const patch: Partial<User> = { balance };
  if (key === "catch") patch.questCatchClaimed = true;
  if (key === "msgs") patch.questMsgsClaimed = true;
  if (key === "daily") patch.questDailyClaimed = true;
  await store.patchUser(user.id, patch);
  user = (await store.getUser(user.id)) ?? user;
  return { status: "ok", reward: quest.reward, balance: user.balance };
}

export async function noteGroupMessage(
  store: Store, group: Group, userId: number, now: number,
): Promise<{ group: Group; spawnReady: boolean }> {
  const user = await store.getUser(userId);
  if (user) {
    const rolled = await saveRolled(store, user, now);
    await store.patchUser(userId, { questMsgs: rolled.questMsgs + 1 });
  }
  const msgCount = group.msgCount + 1;
  const spawnReady = msgCount >= Math.max(1, group.spawnEvery);
  const updated = await store.patchGroup(group.chatId, {
    msgCount: spawnReady ? 0 : msgCount,
  });
  return { group: updated ?? { ...group, msgCount: spawnReady ? 0 : msgCount }, spawnReady };
}

// ---------------------------------------------------------------- shop / sell

export type BuyResult =
  | { status: "ok"; character: Character; card: Card; price: number }
  | { status: "poor"; price: number }
  | { status: "bad_rarity" }
  | { status: "empty" };

export async function buyShop(
  store: Store, userIn: User, rarityKey: string, now: number, rng: Rng = Math.random,
): Promise<BuyResult> {
  const rarity = RARITY_BY_KEY[rarityKey];
  if (!rarity || !SHOP_RARITIES.some((r) => r.key === rarityKey)) return { status: "bad_rarity" };
  const user = (await store.getUser(userIn.id)) ?? userIn;
  const price = shopPrice(rarityKey, premiumActive(user.premiumUntil, now));
  if (user.balance < price) return { status: "poor", price };
  const all = await store.listCharacters();
  const pool = all.filter((c) => c.rarity === rarityKey);
  if (pool.length === 0) return { status: "empty" };
  const character = pool[Math.floor(rng() * pool.length)];
  await store.patchUser(user.id, { balance: user.balance - price });
  const card = await store.addCard({
    userId: user.id, characterId: character.id, source: "shop",
    locked: false, obtainedAt: now,
  });
  return { status: "ok", character, card, price };
}

export type SellResult =
  | { status: "ok"; amount: number; characterName: string; copiesLeft: number }
  | { status: "not_found" | "not_owned" | "locked" | "last_copy" };

/**
 * Sell one specific card — the SAME rule as Fiona /sell everywhere
 * (bot, buttons, Mini App): spare copies only, at 10% of rarity price.
 * Your last copy of a character can never be sold this way; use
 * /marketlist or /auction to trade a unique card to another player.
 */
export async function sellCard(store: Store, userIn: User, cardId: number): Promise<SellResult> {
  const user = (await store.getUser(userIn.id)) ?? userIn;
  const card = await store.getCard(cardId);
  if (!card) return { status: "not_found" };
  if (card.userId !== user.id) return { status: "not_owned" };
  if (card.locked) return { status: "locked" };
  const mine = await store.cardsByUser(user.id);
  const copies = mine.filter((c) => c.characterId === card.characterId);
  const unlocked = copies.filter((c) => !c.locked);
  if (copies.length < 2 || unlocked.length < 2) return { status: "last_copy" };
  const character = await store.getCharacter(card.characterId);
  const amount = character ? duplicateSellValue(character.rarity) : 0;
  await store.deleteCard(cardId);
  const patch: Partial<User> = { balance: user.balance + amount };
  if (user.favCardId === cardId) patch.favCardId = null;
  await store.patchUser(user.id, patch);
  return { status: "ok", amount, characterName: character?.name ?? "?", copiesLeft: copies.length - 1 };
}

export async function sellAllDuplicates(
  store: Store, userIn: User,
): Promise<{ count: number; total: number }> {
  const user = (await store.getUser(userIn.id)) ?? userIn;
  const cards = await store.cardsByUser(user.id);
  const byCharacter = new Map<number, Card[]>();
  for (const card of cards) {
    if (card.locked) continue;
    const list = byCharacter.get(card.characterId) ?? [];
    list.push(card);
    byCharacter.set(card.characterId, list);
  }
  let count = 0;
  let total = 0;
  let favCleared = false;
  for (const [characterId, list] of byCharacter) {
    if (list.length < 2) continue;
    const character = await store.getCharacter(characterId);
    const value = character ? duplicateSellValue(character.rarity) : 0;
    for (const extra of list.slice(1)) {
      await store.deleteCard(extra.id);
      count += 1;
      total += value;
      if (user.favCardId === extra.id) favCleared = true;
    }
  }
  if (count > 0) {
    const patch: Partial<User> = { balance: user.balance + total };
    if (favCleared) patch.favCardId = null;
    await store.patchUser(user.id, patch);
  }
  return { count, total };
}

export type SellDuplicateResult =
  | { status: "ok"; amount: number; characterName: string; copiesLeft: number }
  | { status: "not_found" | "not_owned" | "last_copy" };

/** Fiona `/sell <character>`: sells ONE spare copy at 10% of rarity price.
 *  The collector's last copy of a character can never be sold this way. */
export async function sellDuplicate(
  store: Store, userIn: User, ref: string,
): Promise<SellDuplicateResult> {
  const user = (await store.getUser(userIn.id)) ?? userIn;
  const mine = await store.cardsByUser(user.id);
  if (mine.length === 0) return { status: "not_owned" };
  let character: Character | null = null;
  // Numeric refs: a card id first (spare of that character), then a catalog id.
  const asNumber = /^\d+$/.test(ref.trim()) ? Number(ref.trim()) : null;
  if (asNumber !== null) {
    const card = mine.find((c) => c.id === asNumber);
    if (card) character = await store.getCharacter(card.characterId);
    if (!character && mine.some((c) => c.characterId === asNumber)) {
      character = await store.getCharacter(asNumber);
    }
  }
  character ??= await findCharacterByGuess(store, ref);
  if (!character) return { status: "not_found" };
  const copies = mine.filter((c) => c.characterId === character.id);
  if (copies.length === 0) return { status: "not_owned" };
  if (copies.length < 2) return { status: "last_copy" };
  const unlocked = copies.filter((c) => !c.locked);
  if (unlocked.length < 2) return { status: "last_copy" };
  // Spare = newest unlocked copy that is not the favourite.
  const spare = [...unlocked].reverse().find((c) => c.id !== user.favCardId) ?? unlocked[unlocked.length - 1];
  const amount = duplicateSellValue(character.rarity);
  await store.deleteCard(spare.id);
  const patch: Partial<User> = { balance: user.balance + amount };
  if (user.favCardId === spare.id) patch.favCardId = null;
  await store.patchUser(user.id, patch);
  return { status: "ok", amount, characterName: character.name, copiesLeft: copies.length - 1 };
}

/** Preview for /sellall: how many duplicates and what they pay (Fiona). */
export async function sellAllPreview(
  store: Store, userId: number,
): Promise<{ count: number; total: number }> {
  const cards = await store.cardsByUser(userId);
  const byCharacter = new Map<number, number>();
  for (const card of cards) {
    if (card.locked) continue;
    byCharacter.set(card.characterId, (byCharacter.get(card.characterId) ?? 0) + 1);
  }
  let count = 0;
  let total = 0;
  for (const [characterId, n] of byCharacter) {
    if (n < 2) continue;
    const character = await store.getCharacter(characterId);
    count += n - 1;
    total += (character ? duplicateSellValue(character.rarity) : 0) * (n - 1);
  }
  return { count, total };
}

// ---------------------------------------------------------------- market

async function cardBlocked(store: Store, cardId: number): Promise<boolean> {
  if (await store.getListingByCard(cardId)) return true;
  const open = await store.listOpenAuctions(500);
  return open.some((a) => a.cardId === cardId);
}

export type ListResult =
  | { status: "ok"; listing: Listing }
  | { status: "not_found" | "not_owned" | "locked" | "blocked" | "bad_price" };

export async function createListing(
  store: Store, seller: User, cardId: number, price: number, now: number,
): Promise<ListResult> {
  if (!Number.isFinite(price) || price < MIN_LISTING_PRICE) return { status: "bad_price" };
  const card = await store.getCard(cardId);
  if (!card) return { status: "not_found" };
  if (card.userId !== seller.id) return { status: "not_owned" };
  if (card.locked) return { status: "locked" };
  if (await cardBlocked(store, cardId)) return { status: "blocked" };
  await store.patchCard(cardId, { locked: true });
  const listing = await store.addListing({ sellerId: seller.id, cardId, price, createdAt: now });
  return { status: "ok", listing };
}

export type BuyListingResult =
  | { status: "ok"; characterName: string; price: number; sellerId: number }
  | { status: "not_found" | "own" | "poor" };

export async function buyListing(
  store: Store, buyerIn: User, listingId: number, now: number,
): Promise<BuyListingResult & { buyer?: User }> {
  const listing = await store.getListing(listingId);
  if (!listing) return { status: "not_found" };
  if (listing.sellerId === buyerIn.id) return { status: "own" };
  const buyer = (await store.getUser(buyerIn.id)) ?? buyerIn;
  if (buyer.balance < listing.price) return { status: "poor" };
  const card = await store.getCard(listing.cardId);
  if (!card) {
    await store.deleteListing(listingId);
    return { status: "not_found" };
  }
  const character = await store.getCharacter(card.characterId);
  await store.patchUser(buyer.id, {
    balance: buyer.balance - listing.price, marketDeals: buyer.marketDeals + 1,
  });
  const seller = await store.getUser(listing.sellerId);
  if (seller) {
    await store.patchUser(seller.id, {
      balance: seller.balance + listing.price, marketDeals: seller.marketDeals + 1,
    });
    if (seller.favCardId === card.id) await store.patchUser(seller.id, { favCardId: null });
  }
  await store.patchCard(card.id, { userId: buyer.id, locked: false, source: "market" });
  await store.deleteListing(listingId);
  const freshBuyer = await store.getUser(buyer.id);
  return {
    status: "ok", characterName: character?.name ?? "?", price: listing.price,
    sellerId: listing.sellerId, buyer: freshBuyer ?? buyer,
  };
}

export async function cancelListing(
  store: Store, sellerId: number, listingId: number,
): Promise<"ok" | "not_found" | "not_owned"> {
  const listing = await store.getListing(listingId);
  if (!listing) return "not_found";
  if (listing.sellerId !== sellerId) return "not_owned";
  await store.patchCard(listing.cardId, { locked: false });
  await store.deleteListing(listingId);
  return "ok";
}

// ---------------------------------------------------------------- auctions

export type AuctionCreateResult =
  | { status: "ok"; auction: Auction }
  | { status: "not_found" | "not_owned" | "locked" | "blocked" | "bad_price" };

export async function createAuction(
  store: Store, seller: User, cardId: number, startPrice: number, now: number,
): Promise<AuctionCreateResult> {
  if (!Number.isFinite(startPrice) || startPrice < MIN_LISTING_PRICE) return { status: "bad_price" };
  const card = await store.getCard(cardId);
  if (!card) return { status: "not_found" };
  if (card.userId !== seller.id) return { status: "not_owned" };
  if (card.locked) return { status: "locked" };
  if (await cardBlocked(store, cardId)) return { status: "blocked" };
  await store.patchCard(cardId, { locked: true });
  const auction = await store.addAuction({
    sellerId: seller.id, cardId, startPrice, currentBid: 0, bidderId: null,
    endsAt: now + AUCTION_DURATION, status: "open", createdAt: now,
  });
  return { status: "ok", auction };
}

export type BidResult =
  | { status: "ok"; auction: Auction }
  | { status: "not_found" | "closed" | "ended" | "own" | "low" | "poor"; minNext?: number };

export async function placeBid(
  store: Store, bidderIn: User, auctionId: number, amount: number, now: number,
): Promise<BidResult> {
  const auction = await store.getAuction(auctionId);
  if (!auction) return { status: "not_found" };
  if (auction.status !== "open") return { status: "closed" };
  if (auction.endsAt <= now) return { status: "ended" };
  if (auction.sellerId === bidderIn.id) return { status: "own" };
  const needed = minBid(auction.currentBid, auction.startPrice);
  if (!Number.isFinite(amount) || amount < needed) return { status: "low", minNext: needed };
  const bidder = (await store.getUser(bidderIn.id)) ?? bidderIn;
  if (bidder.balance < amount) return { status: "poor" };

  // Escrow: take the new bid now, refund the previous bidder in full.
  await store.patchUser(bidder.id, { balance: bidder.balance - amount });
  if (auction.bidderId && auction.currentBid > 0 && auction.bidderId !== bidder.id) {
    const prev = await store.getUser(auction.bidderId);
    if (prev) await store.patchUser(prev.id, { balance: prev.balance + auction.currentBid });
  } else if (auction.bidderId === bidder.id && auction.currentBid > 0) {
    // Raising your own bid: only the difference leaves the wallet net-net,
    // but we already deducted the full amount — refund the old bid.
    await store.patchUser(bidder.id, { balance: bidder.balance - amount + auction.currentBid });
  }
  const endsAt = auction.endsAt - now < ANTI_SNIPE_SECONDS
    ? now + ANTI_SNIPE_SECONDS
    : auction.endsAt;
  const updated = await store.patchAuction(auctionId, {
    currentBid: amount, bidderId: bidder.id, endsAt,
  });
  return { status: "ok", auction: updated ?? { ...auction, currentBid: amount, bidderId: bidder.id, endsAt } };
}

export async function cancelAuction(
  store: Store, sellerId: number, auctionId: number,
): Promise<"ok" | "not_found" | "not_owned" | "has_bids" | "closed"> {
  const auction = await store.getAuction(auctionId);
  if (!auction) return "not_found";
  if (auction.sellerId !== sellerId) return "not_owned";
  if (auction.status !== "open") return "closed";
  if (auction.bidderId !== null) return "has_bids";
  await store.patchCard(auction.cardId, { locked: false });
  await store.patchAuction(auctionId, { status: "cancelled" });
  return "ok";
}

export interface Settlement {
  auctionId: number;
  characterName: string;
  sellerId: number;
  winnerId: number | null;
  price: number;
}

export async function settleDueAuctions(store: Store, now: number): Promise<Settlement[]> {
  const due = await store.dueAuctions(now);
  const out: Settlement[] = [];
  for (const auction of due) {
    const current = await store.getAuction(auction.id);
    if (!current || current.status !== "open") continue;
    const character = await store.getCharacter(current.cardId ? (await store.getCard(current.cardId))?.characterId ?? 0 : 0);
    if (current.bidderId && current.currentBid > 0) {
      const seller = await store.getUser(current.sellerId);
      if (seller) {
        await store.patchUser(seller.id, {
          balance: seller.balance + current.currentBid, marketDeals: seller.marketDeals + 1,
        });
        if (seller.favCardId === current.cardId) await store.patchUser(seller.id, { favCardId: null });
      }
      const winner = await store.getUser(current.bidderId);
      if (winner) await store.patchUser(winner.id, { marketDeals: winner.marketDeals + 1 });
      await store.patchCard(current.cardId, {
        userId: current.bidderId, locked: false, source: "auction",
      });
      await store.patchAuction(current.id, { status: "settled" });
      out.push({
        auctionId: current.id, characterName: character?.name ?? "?",
        sellerId: current.sellerId, winnerId: current.bidderId, price: current.currentBid,
      });
    } else {
      await store.patchCard(current.cardId, { locked: false });
      await store.patchAuction(current.id, { status: "expired" });
      out.push({
        auctionId: current.id, characterName: character?.name ?? "?",
        sellerId: current.sellerId, winnerId: null, price: 0,
      });
    }
  }
  return out;
}

// ---------------------------------------------------------------- transfers

export type TransferResult =
  | { status: "ok" }
  | { status: "not_found" | "not_owned" | "locked" | "no_target" };

export async function giftCard(
  store: Store, from: User, toId: number, cardId: number,
): Promise<TransferResult> {
  const target = await store.getUser(toId);
  if (!target) return { status: "no_target" };
  const card = await store.getCard(cardId);
  if (!card) return { status: "not_found" };
  if (card.userId !== from.id) return { status: "not_owned" };
  if (card.locked) return { status: "locked" };
  await store.patchCard(cardId, { userId: toId, source: "gift" });
  const freshFrom = (await store.getUser(from.id)) ?? from;
  if (freshFrom.favCardId === cardId) await store.patchUser(from.id, { favCardId: null });
  return { status: "ok" };
}

export async function payCoins(
  store: Store, fromIn: User, toId: number, amount: number,
): Promise<{ status: "ok" } | { status: "bad_amount" | "no_target" | "poor" | "self" }> {
  if (!Number.isFinite(amount) || amount <= 0 || !Number.isInteger(amount)) return { status: "bad_amount" };
  if (toId === fromIn.id) return { status: "self" };
  const target = await store.getUser(toId);
  if (!target) return { status: "no_target" };
  const from = (await store.getUser(fromIn.id)) ?? fromIn;
  if (from.balance < amount) return { status: "poor" };
  await store.patchUser(from.id, { balance: from.balance - amount });
  const freshTarget = (await store.getUser(toId)) ?? target;
  await store.patchUser(toId, { balance: freshTarget.balance + amount });
  return { status: "ok" };
}

// ---------------------------------------------------------------- trades

export type TradeResult =
  | { status: "ok"; trade: TradeRow }
  | { status: "not_found" | "not_owned" | "locked" | "bad_target" | "blocked" };

export async function proposeTrade(
  store: Store, from: User, toId: number, fromCardId: number, toCardId: number, now: number,
): Promise<TradeResult> {
  if (toId === from.id) return { status: "bad_target" };
  const target = await store.getUser(toId);
  if (!target) return { status: "bad_target" };
  const mine = await store.getCard(fromCardId);
  const theirs = await store.getCard(toCardId);
  if (!mine || !theirs) return { status: "not_found" };
  if (mine.userId !== from.id || theirs.userId !== toId) return { status: "not_owned" };
  if (mine.locked || theirs.locked) return { status: "locked" };
  if ((await cardBlocked(store, fromCardId)) || (await cardBlocked(store, toCardId))) {
    return { status: "blocked" };
  }
  await store.patchCard(fromCardId, { locked: true });
  await store.patchCard(toCardId, { locked: true });
  const trade = await store.addTrade({
    fromUser: from.id, toUser: toId, fromCard: fromCardId, toCard: toCardId,
    status: "pending", createdAt: now, expiresAt: now + 24 * 60 * 60,
  });
  return { status: "ok", trade };
}

async function unlockTradeCards(store: Store, trade: TradeRow): Promise<void> {
  await store.patchCard(trade.fromCard, { locked: false });
  await store.patchCard(trade.toCard, { locked: false });
}

export async function respondTrade(
  store: Store, tradeId: number, actorId: number, accept: boolean, now: number,
): Promise<{ status: "ok" } | { status: "not_found" | "not_yours" | "closed" | "expired" }> {
  const trade = await store.getTrade(tradeId);
  if (!trade) return { status: "not_found" };
  if (trade.status !== "pending") return { status: "closed" };
  if (trade.toUser !== actorId) return { status: "not_yours" };
  if (trade.expiresAt <= now) {
    await store.patchTrade(tradeId, { status: "expired" });
    await unlockTradeCards(store, trade);
    return { status: "expired" };
  }
  if (!accept) {
    await store.patchTrade(tradeId, { status: "rejected" });
    await unlockTradeCards(store, trade);
    return { status: "ok" };
  }
  await store.patchCard(trade.fromCard, { userId: trade.toUser, locked: false, source: "trade" });
  await store.patchCard(trade.toCard, { userId: trade.fromUser, locked: false, source: "trade" });
  for (const uid of [trade.fromUser, trade.toUser]) {
    const u = await store.getUser(uid);
    if (u && (u.favCardId === trade.fromCard || u.favCardId === trade.toCard)) {
      await store.patchUser(uid, { favCardId: null });
    }
  }
  await store.patchTrade(tradeId, { status: "accepted" });
  return { status: "ok" };
}

export async function cancelTrade(
  store: Store, tradeId: number, actorId: number,
): Promise<{ status: "ok" } | { status: "not_found" | "not_yours" | "closed" }> {
  const trade = await store.getTrade(tradeId);
  if (!trade) return { status: "not_found" };
  if (trade.status !== "pending") return { status: "closed" };
  if (trade.fromUser !== actorId && trade.toUser !== actorId) return { status: "not_yours" };
  await store.patchTrade(tradeId, { status: "cancelled" });
  await unlockTradeCards(store, trade);
  return { status: "ok" };
}

// ---------------------------------------------------------------- codes / premium / misc

export type RedeemResult =
  | { status: "ok"; coins: number; character: Character | null }
  | { status: "invalid" | "used_up" | "already" };

export async function redeemCode(
  store: Store, userIn: User, rawCode: string, now: number,
): Promise<RedeemResult> {
  const typed = rawCode.trim().toUpperCase().replace(/\s+/g, "");
  const candidates = [
    typed,
    typed.replace(/^FIONA-/, "SUMMON-"),
    typed.replace(/^SUMMON-/, "FIONA-"),
  ];
  let code = typed;
  let row = await store.getCode(code);
  if (!row) {
    for (const candidate of candidates) {
      row = await store.getCode(candidate);
      if (row) { code = candidate; break; }
    }
  }
  if (!row) return { status: "invalid" };
  if (row.usesLeft <= 0) return { status: "used_up" };
  const consumed = await store.tryUseCode(code, userIn.id);
  if (!consumed) return { status: "already" };
  const user = (await store.getUser(userIn.id)) ?? userIn;
  if (row.coins > 0) await store.patchUser(user.id, { balance: user.balance + row.coins });
  let character: Character | null = null;
  if (row.characterId) {
    character = await store.getCharacter(row.characterId);
    if (character) {
      await store.addCard({
        userId: user.id, characterId: character.id, source: "code",
        locked: false, obtainedAt: now,
      });
    }
  }
  return { status: "ok", coins: row.coins, character };
}

const CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
export function generateCodeValue(rng: Rng = Math.random): string {
  let tail = "";
  for (let i = 0; i < 6; i += 1) tail += CODE_ALPHABET[Math.floor(rng() * CODE_ALPHABET.length)];
  return `SUMMON-${tail}`;
}

export async function grantPremium(
  store: Store, userId: number, tierKey: string, now: number,
): Promise<User | null> {
  const tier = PREMIUM_TIER_BY_KEY[tierKey];
  const user = await store.getUser(userId);
  if (!tier || !user) return null;
  const base = Math.max(now, user.premiumUntil);
  void PREMIUM_SECONDS;
  // A purchase extends the term and never demotes an existing member:
  // a Diamond member who renews on Silver stays Diamond.
  const keep = user.premiumUntil > now ? betterTier(user.premiumTier, tier.key) : tier.key;
  return store.patchUser(userId, {
    premiumUntil: base + tier.days * 24 * 60 * 60,
    premiumTier: keep,
  });
}

// -------------------------------------------------------------- daily claims (Fiona)
// /hclaim draws by per-rarity percentage weights (owner-tunable via
// /setclaim). Free users get 1 claim/day; premium tiers raise the quota
// (Silver 2, Gold 3, Diamond 4) and draw ONLY from high rarities with an
// odds boost inside that pool (unowned characters first).
export const DEFAULT_CLAIM_WEIGHTS: Record<string, number> = {
  common: 20, rare: 15, special: 12, legendary: 10, mythic: 8, valentine: 4,
  summer: 4, rainy: 6, halloween: 3, christmas: 3, winter: 4, newyear: 3,
  festival: 2, amv: 2, ecchi: 2, celestial: 1, luxury: 1, limited: 0.5,
};

export async function getClaimWeights(store: Store): Promise<Record<string, number>> {
  const out: Record<string, number> = { ...DEFAULT_CLAIM_WEIGHTS };
  for (const rarity of RARITIES) {
    const raw = await store.metaGet(`claimw:${rarity.key}`);
    if (raw !== null) {
      const value = Number(raw);
      if (Number.isFinite(value) && value >= 0) out[rarity.key] = Math.min(100, value);
    }
  }
  return out;
}

export async function setClaimWeight(store: Store, rarityKey: string, weight: number): Promise<boolean> {
  if (!RARITY_BY_KEY[rarityKey]) return false;
  if (!Number.isFinite(weight) || weight < 0 || weight > 100) return false;
  if (weight > 0 && weight < 0.1) return false;
  await store.metaSet(`claimw:${rarityKey}`, String(weight));
  return true;
}

function claimDayKey(store: Store, userId: number, now: number): string {
  void store; void userId;
  return dayKey(now);
}

export async function hclaimUsedToday(store: Store, userId: number, now: number): Promise<number> {
  void claimDayKey;
  const raw = await store.metaGet(`claimday:${userId}:${dayKey(now)}`);
  return Number(raw ?? "0") || 0;
}

export async function hclaimLifetime(store: Store, userId: number): Promise<number> {
  return Number((await store.metaGet(`claimtotal:${userId}`)) ?? "0") || 0;
}

export type HclaimResult =
  | {
    status: "ok"; character: Character; card: Card;
    usedToday: number; quota: number; lifetime: number; premium: boolean;
  }
  | { status: "quota"; usedToday: number; quota: number; waitSeconds: number; premium: boolean }
  | { status: "empty" };

export async function hclaim(
  store: Store, userIn: User, now: number, rng: Rng = Math.random,
): Promise<HclaimResult> {
  const user = (await store.getUser(userIn.id)) ?? userIn;
  const tier = tierOf(user.premiumTier, user.premiumUntil, now);
  const quota = tierClaims(tier);
  const usedToday = await hclaimUsedToday(store, user.id, now);
  if (usedToday >= quota) {
    const midnight = new Date(now * 1000);
    midnight.setUTCHours(24, 0, 0, 0);
    return {
      status: "quota", usedToday, quota,
      waitSeconds: Math.max(0, Math.floor(midnight.getTime() / 1000) - now),
      premium: tier !== null,
    };
  }
  const catalogue = await store.listCharacters();
  if (catalogue.length === 0) return { status: "empty" };
  const weights = await getClaimWeights(store);
  const available = new Set(catalogue.map((c) => c.rarity));
  const boost = tierOddsBoost(tier);
  const highOnly = tier !== null;
  const bag: [string, number][] = [];
  for (const rarity of RARITIES) {
    if (!available.has(rarity.key)) continue;
    let w = weights[rarity.key] ?? 0;
    if (highOnly && !HIGH_RARITY_KEYS.includes(rarity.key)) continue;
    if (highOnly) w *= boost;
    if (w > 0) bag.push([rarity.key, w]);
  }
  if (bag.length === 0) return { status: "empty" };
  let rarityKey = bag[bag.length - 1][0];
  {
    const total = bag.reduce((sum, [, w]) => sum + w, 0);
    let roll = rng() * total;
    for (const [key, w] of bag) {
      roll -= w;
      if (roll < 0) { rarityKey = key; break; }
    }
  }
  const pool = catalogue.filter((c) => c.rarity === rarityKey);
  // Premium high-rarity draws prefer characters the user does not own yet.
  let character = pool[Math.floor(rng() * pool.length)];
  if (highOnly && pool.length > 1) {
    const ownedIds = new Set((await store.cardsByUser(user.id)).map((c) => c.characterId));
    const unowned = pool.filter((c) => !ownedIds.has(c.id));
    if (unowned.length > 0) character = unowned[Math.floor(rng() * unowned.length)];
  }
  const card = await store.addCard({
    userId: user.id, characterId: character.id, source: "hclaim",
    locked: false, obtainedAt: now,
  });
  await store.metaSet(`claimday:${user.id}:${dayKey(now)}`, String(usedToday + 1));
  const lifetime = (await hclaimLifetime(store, user.id)) + 1;
  await store.metaSet(`claimtotal:${user.id}`, String(lifetime));
  await store.patchUser(user.id, { lastHclaim: now, claims: user.claims + 1 });
  return { status: "ok", character, card, usedToday: usedToday + 1, quota, lifetime, premium: highOnly };
}

export async function claimQuiz(
  store: Store, pollId: string, userId: number, chosenIndex: number, now: number,
): Promise<{ status: "ok"; reward: number } | { status: "wrong" | "used" | "unknown" }> {
  const quiz = await store.getQuiz(pollId);
  if (!quiz) return { status: "unknown" };
  if (quiz.claimed) return { status: "used" };
  if (chosenIndex !== quiz.correctIndex) return { status: "wrong" };
  await store.patchQuiz(pollId, { claimed: true });
  const user = await store.getUser(userId);
  if (user) await store.patchUser(userId, { balance: user.balance + quiz.reward });
  void now;
  return { status: "ok", reward: quiz.reward };
}

export async function setFavorite(
  store: Store, user: User, cardId: number | null,
): Promise<{ status: "ok" } | { status: "not_owned" }> {
  if (cardId !== null) {
    const card = await store.getCard(cardId);
    if (!card || card.userId !== user.id) return { status: "not_owned" };
  }
  await store.patchUser(user.id, { favCardId: cardId });
  return { status: "ok" };
}

export interface CollectionEntry {
  character: Character;
  copies: number;
  firstCardId: number;
}

export async function collectionView(store: Store, userId: number): Promise<CollectionEntry[]> {
  const cards = await store.cardsByUser(userId);
  const grouped = new Map<number, CollectionEntry>();
  for (const card of cards) {
    const existing = grouped.get(card.characterId);
    if (existing) {
      existing.copies += 1;
      continue;
    }
    const character = await store.getCharacter(card.characterId);
    if (character) {
      grouped.set(card.characterId, { character, copies: 1, firstCardId: card.id });
    }
  }
  return [...grouped.values()].sort(
    (a, b) => a.character.series.localeCompare(b.character.series) || a.character.name.localeCompare(b.character.name),
  );
}

export async function searchCharacters(store: Store, query: string, limit: number): Promise<Character[]> {
  const q = normalizeName(query);
  const all = await store.listCharacters();
  if (!q) return all.slice(0, limit);
  const starts: Character[] = [];
  const contains: Character[] = [];
  for (const c of all) {
    if (c.nameKey.startsWith(q) || normalizeName(c.series).startsWith(q)) starts.push(c);
    else if (c.nameKey.includes(q) || normalizeName(c.series).includes(q)) contains.push(c);
  }
  return [...starts, ...contains].slice(0, limit);
}

// ---------------------------------------------------------------- sets, value, jackpot, referrals

export interface SeriesProgress {
  series: string;
  owned: number;
  total: number;
  complete: boolean;
  bonus: number;
}

export async function setsProgress(store: Store, userId: number): Promise<SeriesProgress[]> {
  const [entries, catalogue] = await Promise.all([
    collectionView(store, userId),
    store.listCharacters(),
  ]);
  const totals = new Map<string, number>();
  for (const c of catalogue) totals.set(c.series, (totals.get(c.series) ?? 0) + 1);
  const owned = new Map<string, number>();
  for (const e of entries) owned.set(e.character.series, (owned.get(e.character.series) ?? 0) + 1);
  return [...totals.entries()]
    .map(([series, total]) => ({
      series,
      owned: owned.get(series) ?? 0,
      total,
      complete: (owned.get(series) ?? 0) >= total && total > 0,
      bonus: total * SET_BONUS_PER_CHARACTER,
    }))
    .sort((a, b) => a.series.localeCompare(b.series));
}

export type ClaimSetResult =
  | { status: "ok"; bonus: number }
  | { status: "incomplete"; owned: number; total: number }
  | { status: "used" }
  | { status: "unknown_series" };

export async function claimSetBonus(
  store: Store, userIn: User, seriesRaw: string, now: number,
): Promise<ClaimSetResult> {
  const wanted = normalizeName(seriesRaw);
  const progress = (await setsProgress(store, userIn.id)).find(
    (s) => normalizeName(s.series) === wanted,
  );
  if (!progress) return { status: "unknown_series" };
  if (!progress.complete) {
    return { status: "incomplete", owned: progress.owned, total: progress.total };
  }
  const key = `setbonus:${userIn.id}:${wanted}`;
  if (await store.metaGet(key)) return { status: "used" };
  await store.metaSet(key, String(now));
  const user = (await store.getUser(userIn.id)) ?? userIn;
  await store.patchUser(user.id, { balance: user.balance + progress.bonus });
  void now;
  return { status: "ok", bonus: progress.bonus };
}

/**
 * What /sellall would actually pay: spare copies only, at the 10%
 * duplicate rate. Your last copy of each character is worth 0 here —
 * unique cards trade player-to-player on the market/auctions instead.
 */
export async function collectionValue(store: Store, userId: number): Promise<number> {
  const cards = await store.cardsByUser(userId);
  const spares = new Map<number, number>();
  for (const card of cards) {
    if (card.locked) continue;
    spares.set(card.characterId, (spares.get(card.characterId) ?? 0) + 1);
  }
  let total = 0;
  for (const [characterId, n] of spares) {
    if (n < 2) continue;
    const character = await store.getCharacter(characterId);
    if (character) total += duplicateSellValue(character.rarity) * (n - 1);
  }
  return total;
}

// -------------------------------------------------------------- Fiona dice jackpot
// Roll 3 dice: score 16+ wins the 2,000-coin jackpot, otherwise 5× score.
// Max 2 plays per UTC day.

export type JackpotResult =
  | { status: "ok"; score: number; payout: number; jackpot: boolean; playsLeft: number; balance: number }
  | { status: "limit"; playsLeft: number; waitSeconds: number };

export async function rollJackpot(
  store: Store, userIn: User, dice: readonly number[], now: number,
): Promise<JackpotResult> {
  const user = (await store.getUser(userIn.id)) ?? userIn;
  const key = `jpot:${user.id}:${dayKey(now)}`;
  const used = Number((await store.metaGet(key)) ?? "0") || 0;
  if (used >= JACKPOT_DAILY_LIMIT) {
    const midnight = new Date(now * 1000);
    midnight.setUTCHours(24, 0, 0, 0);
    return {
      status: "limit", playsLeft: 0,
      waitSeconds: Math.max(0, Math.floor(midnight.getTime() / 1000) - now),
    };
  }
  const faces = dice.slice(0, 3).map((d) => Math.min(6, Math.max(1, Math.floor(d) || 1)));
  while (faces.length < 3) faces.push(1);
  const score = faces.reduce((a, b) => a + b, 0);
  const jackpot = score >= JACKPOT_MIN_SCORE;
  const payout = jackpot ? JACKPOT_REWARD : score * JACKPOT_MULTIPLIER;
  await store.metaSet(key, String(used + 1));
  const balance = user.balance + payout;
  await store.patchUser(user.id, { balance });
  return { status: "ok", score, payout, jackpot, playsLeft: JACKPOT_DAILY_LIMIT - used - 1, balance };
}

export async function jackpotPlaysLeft(store: Store, userId: number, now: number): Promise<number> {
  const used = Number((await store.metaGet(`jpot:${userId}:${dayKey(now)}`)) ?? "0") || 0;
  return Math.max(0, JACKPOT_DAILY_LIMIT - used);
}

// -------------------------------------------------------------- weekly reward
function weekKey(now: number): string {
  const d = new Date(now * 1000);
  const day = (d.getUTCDay() + 6) % 7; // Monday = 0
  d.setUTCDate(d.getUTCDate() - day);
  d.setUTCHours(0, 0, 0, 0);
  return d.toISOString().slice(0, 10);
}

export type WeeklyResult =
  | { status: "ok"; amount: number; balance: number }
  | { status: "wait" };

export async function claimWeekly(store: Store, userIn: User, now: number): Promise<WeeklyResult> {
  const user = (await store.getUser(userIn.id)) ?? userIn;
  const key = `weekly:${user.id}`;
  if ((await store.metaGet(key)) === weekKey(now)) return { status: "wait" };
  const tier = tierOf(user.premiumTier, user.premiumUntil, now);
  const amount = Math.floor(WEEKLY_REWARD * tierCoinMultiplier(tier));
  await store.metaSet(key, weekKey(now));
  const balance = user.balance + amount;
  await store.patchUser(user.id, { balance });
  return { status: "ok", amount, balance };
}

// -------------------------------------------------------------- stars wallet + exchange
export async function getStars(store: Store, userId: number): Promise<number> {
  return Number((await store.metaGet(`stars:${userId}`)) ?? "0") || 0;
}

async function setStars(store: Store, userId: number, value: number): Promise<void> {
  await store.metaSet(`stars:${userId}`, String(Math.max(0, Math.floor(value) || 0)));
}

export async function addStars(store: Store, userId: number, amount: number): Promise<number> {
  const next = (await getStars(store, userId)) + Math.floor(amount);
  await setStars(store, userId, next);
  return Math.max(0, next);
}

export type ExchangeResult =
  | { status: "ok"; coins: number; starsLeft: number; balance: number }
  | { status: "min" | "poor"; stars: number };

/** Fiona /exchange: 1 ⭐ = 1,000 coins, minimum 100 ⭐ per swap. */
export async function exchangeStars(
  store: Store, userIn: User, amountRaw: number,
): Promise<ExchangeResult> {
  const user = (await store.getUser(userIn.id)) ?? userIn;
  const stars = await getStars(store, user.id);
  const amount = Math.floor(amountRaw);
  if (!Number.isFinite(amount) || amount < EXCHANGE_MIN_STARS) return { status: "min", stars };
  if (stars < amount) return { status: "poor", stars };
  await setStars(store, user.id, stars - amount);
  const coins = amount * EXCHANGE_RATE;
  const balance = user.balance + coins;
  await store.patchUser(user.id, { balance });
  return { status: "ok", coins, starsLeft: stars - amount, balance };
}

// -------------------------------------------------------------- bio bonus
export async function bioBonusClaimed(store: Store, userId: number): Promise<boolean> {
  return (await store.metaGet(`biobonus:${userId}`)) !== null;
}

export type BioBonusResult =
  | { status: "claimed"; stars: number; balance: number }
  | { status: "already" };

/** One-time +8 ⭐ and +20,000 coins. Router verifies the bio mentions the bot. */
export async function claimBioBonus(store: Store, userIn: User, now: number): Promise<BioBonusResult> {
  if (await bioBonusClaimed(store, userIn.id)) return { status: "already" };
  await store.metaSet(`biobonus:${userIn.id}`, String(now));
  const user = (await store.getUser(userIn.id)) ?? userIn;
  const stars = (await getStars(store, user.id)) + BIO_BONUS_STARS;
  await setStars(store, user.id, stars);
  const balance = user.balance + BIO_BONUS_COINS;
  await store.patchUser(user.id, { balance });
  return { status: "claimed", stars, balance };
}

// -------------------------------------------------------------- inventory (Fiona market gear)
export interface InventoryRow {
  item: string;
  uses: number;
  expires: number; // unix sec
}

export async function getInventory(store: Store, userId: number, now: number): Promise<InventoryRow[]> {
  const raw = await store.metaGet(`inv:${userId}`);
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw) as InventoryRow[];
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((r) => r && r.uses > 0 && r.expires > now && MARKET_ITEM_BY_KEY[r.item]);
  } catch {
    return [];
  }
}

async function saveInventory(store: Store, userId: number, rows: InventoryRow[]): Promise<void> {
  await store.metaSet(`inv:${userId}`, JSON.stringify(rows));
}

export async function ownedUses(store: Store, userId: number, itemKey: string, now: number): Promise<number> {
  const rows = await getInventory(store, userId, now);
  return rows.filter((r) => r.item === itemKey).reduce((sum, r) => sum + r.uses, 0);
}

/** Consumes uses earliest-expiry first. Returns how many were consumed. */
export async function consumeItem(
  store: Store, userId: number, itemKey: string, now: number, qty = 1,
): Promise<number> {
  const rows = await getInventory(store, userId, now);
  let left = qty;
  const ordered = [...rows].sort((a, b) => a.expires - b.expires);
  for (const row of ordered) {
    if (left <= 0) break;
    if (row.item !== itemKey) continue;
    const take = Math.min(row.uses, left);
    row.uses -= take;
    left -= take;
  }
  const consumed = qty - left;
  if (consumed > 0) await saveInventory(store, userId, ordered.filter((r) => r.uses > 0));
  return consumed;
}

async function grantItemRow(store: Store, userId: number, itemKey: string, now: number): Promise<void> {
  const item = MARKET_ITEM_BY_KEY[itemKey];
  if (!item) return;
  const rows = await getInventory(store, userId, now);
  const ttl = itemKey === "freeze" ? FREEZE_ITEM_TTL : ITEM_TTL;
  rows.push({ item: itemKey, uses: item.uses, expires: now + ttl });
  await saveInventory(store, userId, rows);
}

export type BuyItemResult =
  | { status: "ok"; cost: number; balance: number; premiumFree: boolean }
  | { status: "unknown" | "cap" | "poor"; cost?: number };

export async function buyItem(
  store: Store, userIn: User, itemKey: string, now: number,
): Promise<BuyItemResult> {
  const item = MARKET_ITEM_BY_KEY[itemKey];
  if (!item) return { status: "unknown" };
  const user = (await store.getUser(userIn.id)) ?? userIn;
  const owned = await ownedUses(store, user.id, itemKey, now);
  if (owned >= item.max) return { status: "cap", cost: item.cost };
  const premiumFree = premiumActive(user.premiumUntil, now);
  const cost = premiumFree ? 0 : item.cost;
  if (user.balance < cost) return { status: "poor", cost };
  if (cost > 0) await store.patchUser(user.id, { balance: user.balance - cost });
  await grantItemRow(store, user.id, itemKey, now);
  const fresh = (await store.getUser(user.id)) ?? user;
  return { status: "ok", cost, balance: fresh.balance, premiumFree };
}

async function cooldownLeft(store: Store, key: string, seconds: number, now: number): Promise<number> {
  const last = Number((await store.metaGet(key)) ?? "0") || 0;
  if (last <= 0) return 0;
  const left = last + seconds - now;
  return left > 0 ? left : 0;
}

export type BombResult =
  | { status: "ok"; character: Character; card: Card }
  | { status: "blocked_shield" }
  | { status: "no_item" | "cooldown" | "self" | "no_target" | "empty"; waitSeconds?: number };

/** Fiona /bomb: hijack one random unlocked copy from the target's collection. */
export async function bombTarget(
  store: Store, attackerIn: User, targetId: number, now: number, rng: Rng = Math.random,
): Promise<BombResult> {
  if (targetId === attackerIn.id) return { status: "self" };
  const attacker = (await store.getUser(attackerIn.id)) ?? attackerIn;
  const target = await store.getUser(targetId);
  if (!target) return { status: "no_target" };
  const wait = await cooldownLeft(store, `cdbomb:${attacker.id}`, BOMB_COOLDOWN, now);
  if (wait > 0) return { status: "cooldown", waitSeconds: wait };
  if ((await ownedUses(store, attacker.id, "bomb", now)) < 1) return { status: "no_item" };
  await store.metaSet(`cdbomb:${attacker.id}`, String(now));
  await consumeItem(store, attacker.id, "bomb", now);
  if ((await ownedUses(store, target.id, "bshield", now)) >= 1) {
    await consumeItem(store, target.id, "bshield", now);
    return { status: "blocked_shield" };
  }
  const targetCards = (await store.cardsByUser(target.id)).filter((c) => !c.locked);
  if (targetCards.length === 0) return { status: "empty" };
  const stolen = targetCards[Math.floor(rng() * targetCards.length)];
  const character = await store.getCharacter(stolen.characterId);
  const moved = await store.patchCard(stolen.id, { userId: attacker.id, source: "bomb" });
  if (target.favCardId === stolen.id) await store.patchUser(target.id, { favCardId: null });
  void attacker;
  return { status: "ok", character: character as Character, card: moved as Card };
}

export type StealResult =
  | { status: "ok"; amount: number }
  | { status: "blocked_shield" }
  | { status: "cooldown"; waitSeconds: number }
  | { status: "self" | "no_target" | "broke" };

/** Fiona /steal: coin heist with balance-tiered ranges, 1h cooldown. */
export async function stealCoins(
  store: Store, attackerIn: User, targetId: number, now: number, rng: Rng = Math.random,
): Promise<StealResult> {
  if (targetId === attackerIn.id) return { status: "self" };
  const attacker = (await store.getUser(attackerIn.id)) ?? attackerIn;
  const target = await store.getUser(targetId);
  if (!target) return { status: "no_target" };
  if (target.balance <= 0) return { status: "broke" };
  const wait = await cooldownLeft(store, `cdsteal:${attacker.id}`, STEAL_COOLDOWN, now);
  if (wait > 0) return { status: "cooldown", waitSeconds: wait };
  await store.metaSet(`cdsteal:${attacker.id}`, String(now));
  if ((await ownedUses(store, target.id, "sshield", now)) >= 1) {
    await consumeItem(store, target.id, "sshield", now);
    return { status: "blocked_shield" };
  }
  const [min, max] = stealRange(target.balance);
  const amount = Math.min(
    target.balance,
    Math.max(1, min + Math.floor(rng() * Math.max(1, max - min + 1))),
  );
  await store.patchUser(attacker.id, { balance: attacker.balance + amount });
  await store.patchUser(target.id, { balance: target.balance - amount });
  return { status: "ok", amount };
}

export type SkipTicketResult =
  | { status: "ok"; mode: number }
  | { status: "no_item" | "bad_mode" };

/** Fiona /skipticket: 1 resets /daily, 2 loads Bomb Shield, 3 loads Steal Shield. */
export async function useSkipTicket(
  store: Store, userIn: User, mode: number, now: number,
): Promise<SkipTicketResult> {
  if (mode !== 1 && mode !== 2 && mode !== 3) return { status: "bad_mode" };
  const user = (await store.getUser(userIn.id)) ?? userIn;
  if ((await ownedUses(store, user.id, "skip", now)) < 1) return { status: "no_item" };
  await consumeItem(store, user.id, "skip", now);
  if (mode === 1) {
    await store.patchUser(user.id, { lastDaily: 0 });
  } else {
    await grantItemRow(store, user.id, mode === 2 ? "bshield" : "sshield", now);
  }
  return { status: "ok", mode };
}

// -------------------------------------------------------------- pinned characters
export async function pinnedOf(store: Store, userId: number): Promise<number[]> {
  const raw = await store.metaGet(`pinned:${userId}`);
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw) as unknown;
    return Array.isArray(parsed) ? parsed.map((x) => Number(x)).filter((x) => Number.isFinite(x)) : [];
  } catch {
    return [];
  }
}

export type PinResult =
  | { status: "ok"; pinned: number[] }
  | { status: "cap" | "not_owned" | "already" };

export async function pinCharacter(
  store: Store, userIn: User, characterId: number,
): Promise<PinResult> {
  const user = (await store.getUser(userIn.id)) ?? userIn;
  const mine = await store.cardsByUser(user.id);
  if (!mine.some((c) => c.characterId === characterId)) return { status: "not_owned" };
  const pinned = await pinnedOf(store, user.id);
  if (pinned.includes(characterId)) return { status: "already" };
  if (pinned.length >= PIN_CAP) return { status: "cap" };
  const next = [...pinned, characterId];
  await store.metaSet(`pinned:${user.id}`, JSON.stringify(next));
  void user;
  return { status: "ok", pinned: next };
}

export async function unpinCharacter(
  store: Store, userId: number, characterId: number,
): Promise<number[]> {
  const next = (await pinnedOf(store, userId)).filter((id) => id !== characterId);
  await store.metaSet(`pinned:${userId}`, JSON.stringify(next));
  return next;
}

/** Credits a referral exactly once per referee. Returns true when credited. */
export async function recordReferral(
  store: Store, referrerId: number, refereeId: number,
): Promise<boolean> {
  if (referrerId === refereeId) return false;
  if (await store.metaGet(`ref:${refereeId}`)) return false;
  await store.metaSet(`ref:${refereeId}`, String(referrerId));
  const current = Number((await store.metaGet(`refcount:${referrerId}`)) ?? "0") || 0;
  await store.metaSet(`refcount:${referrerId}`, String(current + 1));
  return true;
}

export async function referralCount(store: Store, userId: number): Promise<number> {
  return Number((await store.metaGet(`refcount:${userId}`)) ?? "0") || 0;
}

export function newCodeRow(code: string, coins: number, characterId: number | null, uses: number): RedeemCode {
  return { code: code.toUpperCase(), coins, characterId, usesLeft: uses };
}

// ------------------------------------------------------------------
// Round 5: Mini App games + reward systems. Every payout is decided
// server-side and funnelled through creditGameCoins (daily cap), so a
// modified client can never mint coins beyond the honest limits.
// ------------------------------------------------------------------

function shuffleWith<T>(arr: readonly T[], rng: Rng): T[] {
  const out = [...arr];
  for (let i = out.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rng() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

export async function gameCoinsUsedToday(store: Store, userId: number, now: number): Promise<number> {
  const raw = Number((await store.metaGet(`gcoin:${userId}:${dayKey(now)}`)) ?? "0");
  return Number.isFinite(raw) ? Math.max(0, raw) : 0;
}

/** Credit game winnings under the shared daily cap (12,000 coins). */
export async function creditGameCoins(
  store: Store, userIn: User, amount: number, now: number,
): Promise<{ credited: number; balance: number; capped: boolean }> {
  const user = (await store.getUser(userIn.id)) ?? userIn;
  const used = await gameCoinsUsedToday(store, user.id, now);
  const room = Math.max(0, GAME_DAILY_CAP - used);
  const credited = Math.max(0, Math.min(Math.floor(amount) || 0, room));
  if (credited > 0) {
    await store.metaSet(`gcoin:${user.id}:${dayKey(now)}`, String(used + credited));
    await store.patchUser(user.id, { balance: user.balance + credited });
  }
  return { credited, balance: user.balance + credited, capped: credited < amount };
}

// ---------------------------------------------------------- Quiz Rush

export interface QuizDeal {
  questionId: string;
  character: Character;
  options: string[];
}

export async function quizDeal(
  store: Store, userId: number, now: number, rng: Rng = Math.random,
): Promise<QuizDeal | null> {
  const all = await store.listCharacters();
  if (all.length < 4) return null;
  const answer = all[Math.floor(rng() * all.length)];
  const distractors = shuffleWith(all.filter((c) => c.id !== answer.id), rng).slice(0, 3);
  const options = shuffleWith([answer.name, ...distractors.map((c) => c.name)], rng);
  const questionId = `${now.toString(36)}${Math.floor(rng() * 1_000_000).toString(36)}`;
  await store.metaSet(`quizq:${userId}`, JSON.stringify({
    id: questionId, charId: answer.id, correctIndex: options.indexOf(answer.name), expires: now + 120,
  }));
  return { questionId, character: answer, options };
}

export type QuizAnswerResult =
  | { status: "expired" }
  | { status: "wrong"; correctName: string; streak: number; balance: number }
  | { status: "ok"; correctName: string; streak: number; payout: number; balance: number; capped: boolean };

export async function quizAnswer(
  store: Store, userIn: User, questionId: string, optionIndex: number, now: number,
): Promise<QuizAnswerResult> {
  const user = (await store.getUser(userIn.id)) ?? userIn;
  const raw = await store.metaGet(`quizq:${user.id}`);
  if (!raw) return { status: "expired" };
  let q: { id: string; charId: number; correctIndex: number; expires: number };
  try { q = JSON.parse(raw); } catch { return { status: "expired" }; }
  await store.metaSet(`quizq:${user.id}`, "");
  if (q.id !== questionId || now > q.expires) return { status: "expired" };
  const character = await store.getCharacter(q.charId);
  const correctName = character?.name ?? "?";
  const streakKey = `quizstreak:${user.id}`;
  const prevStreak = Number((await store.metaGet(streakKey)) ?? "0") || 0;
  if (optionIndex !== q.correctIndex) {
    await store.metaSet(streakKey, "0");
    return { status: "wrong", correctName, streak: 0, balance: user.balance };
  }
  const streak = prevStreak + 1;
  await store.metaSet(streakKey, String(streak));
  const base = QUIZ_BASE_REWARD + Math.min(streak - 1, QUIZ_MAX_STREAK_BONUS) * QUIZ_STREAK_BONUS;
  const pay = await creditGameCoins(store, user, base, now);
  return { status: "ok", correctName, streak, payout: pay.credited, balance: pay.balance, capped: pay.capped };
}

// ---------------------------------------------------------- Memory Match

export interface MemoryDeal {
  gameId: string;
  pairs: number;
  tiles: number;
}

export async function memoryDeal(
  store: Store, userId: number, now: number, rng: Rng = Math.random, pairs = 6,
): Promise<MemoryDeal | null> {
  const all = await store.listCharacters();
  if (all.length < pairs) return null;
  const chosen = shuffleWith(all, rng).slice(0, pairs);
  const faces = shuffleWith([...chosen.map((c) => c.id), ...chosen.map((c) => c.id)], rng);
  const gameId = `${now.toString(36)}${Math.floor(rng() * 1_000_000).toString(36)}`;
  await store.metaSet(`memgame:${userId}`, JSON.stringify({
    id: gameId, faces, matched: [] as number[], open: null as number | null,
    moves: 0, startedAt: now, expires: now + 600,
  }));
  return { gameId, pairs, tiles: faces.length };
}

export type MemoryFlipResult =
  | { status: "expired" | "bad_pos" | "already" }
  | {
      status: "reveal"; pos: number; character: Character;
      first: boolean; matchedNow: boolean; moves: number;
      pairsLeft: number; complete: boolean;
      payout?: number; balance?: number; capped?: boolean;
    };

export async function memoryFlip(
  store: Store, userIn: User, gameId: string, pos: number, now: number,
): Promise<MemoryFlipResult> {
  const user = (await store.getUser(userIn.id)) ?? userIn;
  const raw = await store.metaGet(`memgame:${user.id}`);
  if (!raw) return { status: "expired" };
  let st: { id: string; faces: number[]; matched: number[]; open: number | null; moves: number; expires: number };
  try { st = JSON.parse(raw); } catch { return { status: "expired" }; }
  if (st.id !== gameId || now > st.expires) return { status: "expired" };
  if (!Number.isInteger(pos) || pos < 0 || pos >= st.faces.length) return { status: "bad_pos" };
  if (st.matched.includes(pos)) return { status: "already" };
  const character = await store.getCharacter(st.faces[pos]);
  if (!character) return { status: "expired" };
  const save = () => store.metaSet(`memgame:${user.id}`, JSON.stringify(st));
  if (st.open === null || st.open === pos) {
    st.open = pos;
    await save();
    return {
      status: "reveal", pos, character, first: true, matchedNow: false,
      moves: st.moves, pairsLeft: st.faces.length / 2 - st.matched.length / 2, complete: false,
    };
  }
  st.moves += 1;
  const matchedNow = st.faces[st.open] === st.faces[pos];
  if (matchedNow) st.matched.push(st.open, pos);
  st.open = null;
  const pairs = st.faces.length / 2;
  const pairsLeft = pairs - st.matched.length / 2;
  const complete = pairsLeft === 0;
  if (complete) {
    const perfectBonus = st.moves <= pairs + 2 ? 300 : 0;
    const base = 250 + pairs * 50 + perfectBonus;
    await store.metaSet(`memgame:${user.id}`, "");
    const pay = await creditGameCoins(store, user, base, now);
    return {
      status: "reveal", pos, character, first: false, matchedNow, moves: st.moves,
      pairsLeft: 0, complete: true, payout: pay.credited, balance: pay.balance, capped: pay.capped,
    };
  }
  await save();
  return {
    status: "reveal", pos, character, first: false, matchedNow, moves: st.moves,
    pairsLeft, complete: false,
  };
}

// ---------------------------------------------------------- Lucky Reel

export type ReelPlayResult =
  | { status: "limit"; playsLeft: 0 }
  | {
      status: "ok"; symbols: ReturnType<typeof reelRoll>;
      payout: number; rawPayout: number; playsLeft: number; balance: number; capped: boolean;
    };

export async function reelPlay(
  store: Store, userIn: User, now: number, rng: Rng = Math.random,
): Promise<ReelPlayResult> {
  const user = (await store.getUser(userIn.id)) ?? userIn;
  const key = `reeld:${user.id}:${dayKey(now)}`;
  const used = Number((await store.metaGet(key)) ?? "0") || 0;
  if (used >= REEL_DAILY_PLAYS) return { status: "limit", playsLeft: 0 };
  await store.metaSet(key, String(used + 1));
  const symbols = reelRoll(rng);
  const rawPayout = reelPayout(symbols);
  const pay = await creditGameCoins(store, user, rawPayout, now);
  return {
    status: "ok", symbols, payout: pay.credited, rawPayout,
    playsLeft: REEL_DAILY_PLAYS - used - 1, balance: pay.balance, capped: pay.capped,
  };
}

// ---------------------------------------------------------- Reward calendar

interface CalState { idx: number; last: string }

async function readCalendar(store: Store, userId: number): Promise<CalState> {
  const raw = await store.metaGet(`cal:${userId}`);
  if (!raw) return { idx: -1, last: "" };
  try {
    const parsed = JSON.parse(raw) as CalState;
    return { idx: Number(parsed.idx) ?? -1, last: String(parsed.last ?? "") };
  } catch { return { idx: -1, last: "" }; }
}

export async function calendarState(
  store: Store, userId: number, now: number,
): Promise<{ dayIndex: number; claimedToday: boolean; rewards: readonly number[]; nextReward: number }> {
  const cal = await readCalendar(store, userId);
  const today = dayKey(now);
  const claimedToday = cal.last === today;
  const nextIdx = claimedToday
    ? (cal.idx + 1) % CALENDAR_REWARDS.length
    : (cal.last === dayKey(now - 86_400) ? (cal.idx + 1) % CALENDAR_REWARDS.length : 0);
  return {
    dayIndex: cal.idx,
    claimedToday,
    rewards: CALENDAR_REWARDS,
    nextReward: CALENDAR_REWARDS[nextIdx],
  };
}

export async function calendarClaim(
  store: Store, userIn: User, now: number,
): Promise<{ status: "already"; dayIndex: number } | { status: "ok"; amount: number; dayIndex: number; balance: number }> {
  const user = (await store.getUser(userIn.id)) ?? userIn;
  const cal = await readCalendar(store, user.id);
  const today = dayKey(now);
  if (cal.last === today) return { status: "already", dayIndex: cal.idx };
  const idx = cal.last === dayKey(now - 86_400) ? (cal.idx + 1) % CALENDAR_REWARDS.length : 0;
  const amount = Math.floor(CALENDAR_REWARDS[idx] * (await eventMultiplier(store)));
  await store.metaSet(`cal:${user.id}`, JSON.stringify({ idx, last: today } satisfies CalState));
  const balance = user.balance + amount;
  await store.patchUser(user.id, { balance });
  return { status: "ok", amount, dayIndex: idx, balance };
}

// ---------------------------------------------------------- Achievement rewards

export async function claimAchievementReward(
  store: Store, userIn: User, key: string, now: number,
): Promise<{ status: "unknown" | "locked" | "claimed" } | { status: "ok"; reward: number; balance: number }> {
  void now;
  const reward = ACHIEVEMENT_REWARDS[key];
  if (!reward) return { status: "unknown" };
  const user = (await store.getUser(userIn.id)) ?? userIn;
  const have = await store.achievementsOf(user.id);
  if (!have.includes(key)) return { status: "locked" };
  const raw = await store.metaGet(`achclaim:${user.id}`);
  let claimed: string[] = [];
  try { claimed = raw ? (JSON.parse(raw) as string[]) : []; } catch { claimed = []; }
  if (claimed.includes(key)) return { status: "claimed" };
  claimed.push(key);
  await store.metaSet(`achclaim:${user.id}`, JSON.stringify(claimed));
  const balance = user.balance + reward;
  await store.patchUser(user.id, { balance });
  return { status: "ok", reward, balance };
}

// ---------------------------------------------------------- Collector levels

export interface LevelState {
  level: number;
  score: number;
  intoLevel: number;
  span: number;
  claimedLevel: number;
  milestones: { level: number; coins: number; stars: number; claimed: boolean; reachable: boolean }[];
}

export async function levelState(store: Store, userId: number): Promise<LevelState> {
  const user = await store.getUser(userId);
  const cards = user ? await store.cardsByUser(userId) : [];
  const unique = new Set(cards.map((c) => c.characterId)).size;
  const stats = { claims: user?.claims ?? 0, unique, cards: cards.length };
  const level = collectorLevel(stats);
  const score = levelScore(stats);
  const claimedLevel = Number((await store.metaGet(`lvlclaim:${userId}`)) ?? "0") || 0;
  return {
    level,
    score,
    intoLevel: score - levelThreshold(level),
    span: Math.max(1, levelThreshold(level + 1) - levelThreshold(level)),
    claimedLevel,
    milestones: LEVEL_MILESTONES.map((m) => ({
      ...m,
      claimed: m.level <= claimedLevel,
      reachable: m.level <= level,
    })),
  };
}

export async function claimLevelReward(
  store: Store, userIn: User,
): Promise<{ status: "none" } | { status: "ok"; level: number; coins: number; stars: number; balance: number }> {
  const user = (await store.getUser(userIn.id)) ?? userIn;
  const st = await levelState(store, user.id);
  const next = st.milestones.find((m) => !m.claimed && m.reachable);
  if (!next) return { status: "none" };
  const balance = user.balance + next.coins;
  await store.patchUser(user.id, { balance });
  if (next.stars > 0) await addStars(store, user.id, next.stars);
  await store.metaSet(`lvlclaim:${user.id}`, String(next.level));
  return { status: "ok", level: next.level, coins: next.coins, stars: next.stars, balance };
}

/** Grant a market item row directly (daily surprise drops, future events). */
export async function grantItem(
  store: Store, userId: number, itemKey: string, now: number,
): Promise<boolean> {
  if (!MARKET_ITEM_BY_KEY[itemKey]) return false;
  await grantItemRow(store, userId, itemKey, now);
  return true;
}
