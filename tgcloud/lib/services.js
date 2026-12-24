// Game services: every economy/collection rule lives here, framework-free.
// Handlers (Telegram) and the Mini App API both call these functions, so a
// rule fixed once is fixed everywhere. All functions take `now` (unix sec)
// explicitly so tests are deterministic.
import { ACHIEVEMENTS, ANTI_SNIPE_SECONDS, AUCTION_DURATION, DAILY_COOLDOWN, HCLAIM_COOLDOWN, HINT_PRICE, MIN_LISTING_PRICE, PREMIUM_SECONDS, QUESTS, RARITY_BY_KEY, SHOP_RARITIES, SPIN_COOLDOWN, achievementKeys, dayKey, hintText, minBid, nextStreak, normalizeName, pickRarity, premiumActive, sellValue, shopPrice, spinReward, PREMIUM_TIER_BY_KEY, dailyPayout, JACKPOT_ENTRY, SET_BONUS_PER_CHARACTER, } from "./game.js";
import { newUser } from "./types.js";
// ---------------------------------------------------------------- users/groups
export async function ensureUser(store, tg, now) {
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
    const patch = { lastSeen: now };
    if (tg.username !== undefined)
        patch.username = tg.username ?? null;
    if (tg.first_name)
        patch.firstName = tg.first_name;
    return (await store.patchUser(tg.id, patch)) ?? existing;
}
export async function ensureGroup(store, chatId, title) {
    const existing = await store.getGroup(chatId);
    if (existing) {
        if (title && title !== existing.title) {
            return (await store.patchGroup(chatId, { title })) ?? existing;
        }
        return existing;
    }
    const group = {
        chatId, title, spawnEvery: 100, msgCount: 0, enabled: true,
        welcome: "", warnLimit: 3, spawnSeconds: 120, locked: false,
    };
    return store.upsertGroup(group);
}
export function rollQuestDay(user, now) {
    const today = dayKey(now);
    if (user.questDay === today)
        return user;
    return {
        ...user, questDay: today, questCatch: 0, questMsgs: 0,
        questCatchClaimed: false, questMsgsClaimed: false, questDailyClaimed: false,
    };
}
async function saveRolled(store, user, now) {
    const rolled = rollQuestDay(user, now);
    if (rolled.questDay !== user.questDay) {
        return (await store.patchUser(user.id, {
            questDay: rolled.questDay, questCatch: 0, questMsgs: 0,
            questCatchClaimed: false, questMsgsClaimed: false, questDailyClaimed: false,
        })) ?? rolled;
    }
    return user;
}
export async function syncAchievements(store, userIn, now) {
    const user = (await store.getUser(userIn.id)) ?? userIn;
    const cards = await store.cardsByUser(user.id);
    const chars = new Map();
    for (const card of cards) {
        if (!chars.has(card.characterId)) {
            const ch = await store.getCharacter(card.characterId);
            if (ch)
                chars.set(ch.id, ch);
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
    const fresh = [];
    for (const key of keys) {
        if (await store.grantAchievement(user.id, key, now)) {
            fresh.push(labels.get(key) ?? key);
        }
    }
    return { user, fresh };
}
// ---------------------------------------------------------------- characters
export async function findCharacterByGuess(store, raw) {
    const key = normalizeName(raw);
    if (!key)
        return null;
    const direct = await store.getCharacterByKey(key);
    if (direct)
        return direct;
    const aliasId = await store.metaGet(`alias:${key}`);
    if (aliasId) {
        const byAlias = await store.getCharacter(Number(aliasId));
        if (byAlias)
            return byAlias;
    }
    return null;
}
export async function registerAlias(store, alias, characterId) {
    const key = normalizeName(alias);
    if (key)
        await store.metaSet(`alias:${key}`, String(characterId));
}
export async function pickSpawnCharacter(store, chatId, rng = Math.random) {
    const all = await store.listCharacters();
    if (all.length === 0)
        return null;
    const weights = await store.getWeights(chatId);
    const rarity = pickRarity(weights, rng);
    const candidates = all.filter((c) => c.rarity === rarity.key);
    const pool = candidates.length > 0 ? candidates : all;
    return pool[Math.floor(rng() * pool.length)];
}
export async function tryCatch(store, chatId, guesser, guessRaw, now) {
    const spawn = await store.getSpawn(chatId);
    if (!spawn)
        return { status: "no_spawn" };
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
    await store.patchUser(guesser.id, {
        claims: rolled.claims + 1,
        questCatch: rolled.questCatch + 1,
    });
    return { status: "caught", character, card, isNew };
}
export async function buyHint(store, chatId, user, now) {
    const spawn = await store.getSpawn(chatId);
    if (!spawn)
        return { status: "no_spawn" };
    if (spawn.expiresAt <= now) {
        await store.deleteSpawn(chatId);
        return { status: "expired" };
    }
    if (spawn.hintUsed)
        return { status: "used" };
    if (user.balance < HINT_PRICE)
        return { status: "poor" };
    const character = await store.getCharacter(spawn.characterId);
    if (!character)
        return { status: "no_spawn" };
    await store.patchUser(user.id, { balance: user.balance - HINT_PRICE });
    await patchSpawnHint(store, chatId, true);
    return { status: "ok", text: hintText(character.name, character.series), character, price: HINT_PRICE };
}
// putSpawn with only hintUsed flipped (Spawn rows are whole-value in D1).
async function patchSpawnHint(store, chatId, hintUsed) {
    const spawn = await store.getSpawn(chatId);
    if (spawn)
        await store.putSpawn({ ...spawn, hintUsed });
}
export async function claimDaily(store, userIn, now) {
    const user = (await store.getUser(userIn.id)) ?? userIn;
    if (user.lastDaily > 0 && now - user.lastDaily < DAILY_COOLDOWN) {
        return { status: "wait", waitSeconds: user.lastDaily + DAILY_COOLDOWN - now };
    }
    const streak = nextStreak(user.lastDaily, user.streak, now);
    const payout = dailyPayout(streak);
    const balance = user.balance + payout;
    const updated = await store.patchUser(user.id, {
        lastDaily: now, streak, bestStreak: Math.max(user.bestStreak, streak), balance,
    });
    void updated;
    return { status: "ok", payout, streak, balance };
}
export async function markSpin(store, userIn, diceValue, now) {
    const user = (await store.getUser(userIn.id)) ?? userIn;
    if (user.lastSpin > 0 && now - user.lastSpin < SPIN_COOLDOWN) {
        return { status: "wait", waitSeconds: user.lastSpin + SPIN_COOLDOWN - now };
    }
    const { reward, lucky } = spinReward(diceValue);
    const balance = user.balance + reward;
    await store.patchUser(user.id, { lastSpin: now, balance });
    return { status: "ok", reward, lucky, balance };
}
export async function claimQuest(store, userIn, key, now) {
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
    if (claimedFlag)
        return { status: "used" };
    if (progress < quest.goal)
        return { status: "unfinished", progress, goal: quest.goal };
    const balance = user.balance + quest.reward;
    const patch = { balance };
    if (key === "catch")
        patch.questCatchClaimed = true;
    if (key === "msgs")
        patch.questMsgsClaimed = true;
    if (key === "daily")
        patch.questDailyClaimed = true;
    await store.patchUser(user.id, patch);
    user = (await store.getUser(user.id)) ?? user;
    return { status: "ok", reward: quest.reward, balance: user.balance };
}
export async function noteGroupMessage(store, group, userId, now) {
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
export async function buyShop(store, userIn, rarityKey, now, rng = Math.random) {
    const rarity = RARITY_BY_KEY[rarityKey];
    if (!rarity || !SHOP_RARITIES.some((r) => r.key === rarityKey))
        return { status: "bad_rarity" };
    const user = (await store.getUser(userIn.id)) ?? userIn;
    const price = shopPrice(rarityKey, premiumActive(user.premiumUntil, now));
    if (user.balance < price)
        return { status: "poor", price };
    const all = await store.listCharacters();
    const pool = all.filter((c) => c.rarity === rarityKey);
    if (pool.length === 0)
        return { status: "empty" };
    const character = pool[Math.floor(rng() * pool.length)];
    await store.patchUser(user.id, { balance: user.balance - price });
    const card = await store.addCard({
        userId: user.id, characterId: character.id, source: "shop",
        locked: false, obtainedAt: now,
    });
    return { status: "ok", character, card, price };
}
export async function sellCard(store, user, cardId) {
    const card = await store.getCard(cardId);
    if (!card)
        return { status: "not_found" };
    if (card.userId !== user.id)
        return { status: "not_owned" };
    if (card.locked)
        return { status: "locked" };
    const character = await store.getCharacter(card.characterId);
    const amount = character ? sellValue(character.rarity) : 0;
    await store.deleteCard(cardId);
    const patch = { balance: user.balance + amount };
    if (user.favCardId === cardId)
        patch.favCardId = null;
    await store.patchUser(user.id, patch);
    return { status: "ok", amount, characterName: character?.name ?? "?" };
}
export async function sellAllDuplicates(store, userIn) {
    const user = (await store.getUser(userIn.id)) ?? userIn;
    const cards = await store.cardsByUser(user.id);
    const byCharacter = new Map();
    for (const card of cards) {
        if (card.locked)
            continue;
        const list = byCharacter.get(card.characterId) ?? [];
        list.push(card);
        byCharacter.set(card.characterId, list);
    }
    let count = 0;
    let total = 0;
    let favCleared = false;
    for (const [characterId, list] of byCharacter) {
        if (list.length < 2)
            continue;
        const character = await store.getCharacter(characterId);
        const value = character ? sellValue(character.rarity) : 0;
        for (const extra of list.slice(1)) {
            await store.deleteCard(extra.id);
            count += 1;
            total += value;
            if (user.favCardId === extra.id)
                favCleared = true;
        }
    }
    if (count > 0) {
        const patch = { balance: user.balance + total };
        if (favCleared)
            patch.favCardId = null;
        await store.patchUser(user.id, patch);
    }
    return { count, total };
}
// ---------------------------------------------------------------- market
async function cardBlocked(store, cardId) {
    if (await store.getListingByCard(cardId))
        return true;
    const open = await store.listOpenAuctions(500);
    return open.some((a) => a.cardId === cardId);
}
export async function createListing(store, seller, cardId, price, now) {
    if (!Number.isFinite(price) || price < MIN_LISTING_PRICE)
        return { status: "bad_price" };
    const card = await store.getCard(cardId);
    if (!card)
        return { status: "not_found" };
    if (card.userId !== seller.id)
        return { status: "not_owned" };
    if (card.locked)
        return { status: "locked" };
    if (await cardBlocked(store, cardId))
        return { status: "blocked" };
    await store.patchCard(cardId, { locked: true });
    const listing = await store.addListing({ sellerId: seller.id, cardId, price, createdAt: now });
    return { status: "ok", listing };
}
export async function buyListing(store, buyerIn, listingId, now) {
    const listing = await store.getListing(listingId);
    if (!listing)
        return { status: "not_found" };
    if (listing.sellerId === buyerIn.id)
        return { status: "own" };
    const buyer = (await store.getUser(buyerIn.id)) ?? buyerIn;
    if (buyer.balance < listing.price)
        return { status: "poor" };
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
        if (seller.favCardId === card.id)
            await store.patchUser(seller.id, { favCardId: null });
    }
    await store.patchCard(card.id, { userId: buyer.id, locked: false, source: "market" });
    await store.deleteListing(listingId);
    const freshBuyer = await store.getUser(buyer.id);
    return {
        status: "ok", characterName: character?.name ?? "?", price: listing.price,
        sellerId: listing.sellerId, buyer: freshBuyer ?? buyer,
    };
}
export async function cancelListing(store, sellerId, listingId) {
    const listing = await store.getListing(listingId);
    if (!listing)
        return "not_found";
    if (listing.sellerId !== sellerId)
        return "not_owned";
    await store.patchCard(listing.cardId, { locked: false });
    await store.deleteListing(listingId);
    return "ok";
}
export async function createAuction(store, seller, cardId, startPrice, now) {
    if (!Number.isFinite(startPrice) || startPrice < MIN_LISTING_PRICE)
        return { status: "bad_price" };
    const card = await store.getCard(cardId);
    if (!card)
        return { status: "not_found" };
    if (card.userId !== seller.id)
        return { status: "not_owned" };
    if (card.locked)
        return { status: "locked" };
    if (await cardBlocked(store, cardId))
        return { status: "blocked" };
    await store.patchCard(cardId, { locked: true });
    const auction = await store.addAuction({
        sellerId: seller.id, cardId, startPrice, currentBid: 0, bidderId: null,
        endsAt: now + AUCTION_DURATION, status: "open", createdAt: now,
    });
    return { status: "ok", auction };
}
export async function placeBid(store, bidderIn, auctionId, amount, now) {
    const auction = await store.getAuction(auctionId);
    if (!auction)
        return { status: "not_found" };
    if (auction.status !== "open")
        return { status: "closed" };
    if (auction.endsAt <= now)
        return { status: "ended" };
    if (auction.sellerId === bidderIn.id)
        return { status: "own" };
    const needed = minBid(auction.currentBid, auction.startPrice);
    if (!Number.isFinite(amount) || amount < needed)
        return { status: "low", minNext: needed };
    const bidder = (await store.getUser(bidderIn.id)) ?? bidderIn;
    if (bidder.balance < amount)
        return { status: "poor" };
    // Escrow: take the new bid now, refund the previous bidder in full.
    await store.patchUser(bidder.id, { balance: bidder.balance - amount });
    if (auction.bidderId && auction.currentBid > 0 && auction.bidderId !== bidder.id) {
        const prev = await store.getUser(auction.bidderId);
        if (prev)
            await store.patchUser(prev.id, { balance: prev.balance + auction.currentBid });
    }
    else if (auction.bidderId === bidder.id && auction.currentBid > 0) {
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
export async function cancelAuction(store, sellerId, auctionId) {
    const auction = await store.getAuction(auctionId);
    if (!auction)
        return "not_found";
    if (auction.sellerId !== sellerId)
        return "not_owned";
    if (auction.status !== "open")
        return "closed";
    if (auction.bidderId !== null)
        return "has_bids";
    await store.patchCard(auction.cardId, { locked: false });
    await store.patchAuction(auctionId, { status: "cancelled" });
    return "ok";
}
export async function settleDueAuctions(store, now) {
    const due = await store.dueAuctions(now);
    const out = [];
    for (const auction of due) {
        const current = await store.getAuction(auction.id);
        if (!current || current.status !== "open")
            continue;
        const character = await store.getCharacter(current.cardId ? (await store.getCard(current.cardId))?.characterId ?? 0 : 0);
        if (current.bidderId && current.currentBid > 0) {
            const seller = await store.getUser(current.sellerId);
            if (seller) {
                await store.patchUser(seller.id, {
                    balance: seller.balance + current.currentBid, marketDeals: seller.marketDeals + 1,
                });
                if (seller.favCardId === current.cardId)
                    await store.patchUser(seller.id, { favCardId: null });
            }
            const winner = await store.getUser(current.bidderId);
            if (winner)
                await store.patchUser(winner.id, { marketDeals: winner.marketDeals + 1 });
            await store.patchCard(current.cardId, {
                userId: current.bidderId, locked: false, source: "auction",
            });
            await store.patchAuction(current.id, { status: "settled" });
            out.push({
                auctionId: current.id, characterName: character?.name ?? "?",
                sellerId: current.sellerId, winnerId: current.bidderId, price: current.currentBid,
            });
        }
        else {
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
export async function giftCard(store, from, toId, cardId) {
    const target = await store.getUser(toId);
    if (!target)
        return { status: "no_target" };
    const card = await store.getCard(cardId);
    if (!card)
        return { status: "not_found" };
    if (card.userId !== from.id)
        return { status: "not_owned" };
    if (card.locked)
        return { status: "locked" };
    await store.patchCard(cardId, { userId: toId, source: "gift" });
    if (from.favCardId === cardId)
        await store.patchUser(from.id, { favCardId: null });
    return { status: "ok" };
}
export async function payCoins(store, fromIn, toId, amount) {
    if (!Number.isFinite(amount) || amount <= 0 || !Number.isInteger(amount))
        return { status: "bad_amount" };
    if (toId === fromIn.id)
        return { status: "self" };
    const target = await store.getUser(toId);
    if (!target)
        return { status: "no_target" };
    const from = (await store.getUser(fromIn.id)) ?? fromIn;
    if (from.balance < amount)
        return { status: "poor" };
    await store.patchUser(from.id, { balance: from.balance - amount });
    await store.patchUser(toId, { balance: target.balance + amount });
    return { status: "ok" };
}
export async function proposeTrade(store, from, toId, fromCardId, toCardId, now) {
    if (toId === from.id)
        return { status: "bad_target" };
    const target = await store.getUser(toId);
    if (!target)
        return { status: "bad_target" };
    const mine = await store.getCard(fromCardId);
    const theirs = await store.getCard(toCardId);
    if (!mine || !theirs)
        return { status: "not_found" };
    if (mine.userId !== from.id || theirs.userId !== toId)
        return { status: "not_owned" };
    if (mine.locked || theirs.locked)
        return { status: "locked" };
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
async function unlockTradeCards(store, trade) {
    await store.patchCard(trade.fromCard, { locked: false });
    await store.patchCard(trade.toCard, { locked: false });
}
export async function respondTrade(store, tradeId, actorId, accept, now) {
    const trade = await store.getTrade(tradeId);
    if (!trade)
        return { status: "not_found" };
    if (trade.status !== "pending")
        return { status: "closed" };
    if (trade.toUser !== actorId)
        return { status: "not_yours" };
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
export async function cancelTrade(store, tradeId, actorId) {
    const trade = await store.getTrade(tradeId);
    if (!trade)
        return { status: "not_found" };
    if (trade.status !== "pending")
        return { status: "closed" };
    if (trade.fromUser !== actorId && trade.toUser !== actorId)
        return { status: "not_yours" };
    await store.patchTrade(tradeId, { status: "cancelled" });
    await unlockTradeCards(store, trade);
    return { status: "ok" };
}
export async function redeemCode(store, userIn, rawCode, now) {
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
            if (row) {
                code = candidate;
                break;
            }
        }
    }
    if (!row)
        return { status: "invalid" };
    if (row.usesLeft <= 0)
        return { status: "used_up" };
    const consumed = await store.tryUseCode(code, userIn.id);
    if (!consumed)
        return { status: "already" };
    const user = (await store.getUser(userIn.id)) ?? userIn;
    if (row.coins > 0)
        await store.patchUser(user.id, { balance: user.balance + row.coins });
    let character = null;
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
export function generateCodeValue(rng = Math.random) {
    let tail = "";
    for (let i = 0; i < 6; i += 1)
        tail += CODE_ALPHABET[Math.floor(rng() * CODE_ALPHABET.length)];
    return `SUMMON-${tail}`;
}
export async function grantPremium(store, userId, tierKey, now) {
    const tier = PREMIUM_TIER_BY_KEY[tierKey];
    const user = await store.getUser(userId);
    if (!tier || !user)
        return null;
    const base = Math.max(now, user.premiumUntil);
    void PREMIUM_SECONDS;
    return store.patchUser(userId, {
        premiumUntil: base + tier.days * 24 * 60 * 60,
        premiumTier: tier.key,
    });
}
export async function hclaim(store, userIn, now, rng = Math.random) {
    const user = (await store.getUser(userIn.id)) ?? userIn;
    if (user.lastHclaim > 0 && now - user.lastHclaim < HCLAIM_COOLDOWN) {
        return { status: "wait", waitSeconds: user.lastHclaim + HCLAIM_COOLDOWN - now };
    }
    const character = await pickSpawnCharacter(store, 0, rng);
    if (!character)
        return { status: "empty" };
    const card = await store.addCard({
        userId: user.id, characterId: character.id, source: "hclaim",
        locked: false, obtainedAt: now,
    });
    await store.patchUser(user.id, { lastHclaim: now, claims: user.claims + 1 });
    return { status: "ok", character, card };
}
export async function claimQuiz(store, pollId, userId, chosenIndex, now) {
    const quiz = await store.getQuiz(pollId);
    if (!quiz)
        return { status: "unknown" };
    if (quiz.claimed)
        return { status: "used" };
    if (chosenIndex !== quiz.correctIndex)
        return { status: "wrong" };
    await store.patchQuiz(pollId, { claimed: true });
    const user = await store.getUser(userId);
    if (user)
        await store.patchUser(userId, { balance: user.balance + quiz.reward });
    void now;
    return { status: "ok", reward: quiz.reward };
}
export async function setFavorite(store, user, cardId) {
    if (cardId !== null) {
        const card = await store.getCard(cardId);
        if (!card || card.userId !== user.id)
            return { status: "not_owned" };
    }
    await store.patchUser(user.id, { favCardId: cardId });
    return { status: "ok" };
}
export async function collectionView(store, userId) {
    const cards = await store.cardsByUser(userId);
    const grouped = new Map();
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
    return [...grouped.values()].sort((a, b) => a.character.series.localeCompare(b.character.series) || a.character.name.localeCompare(b.character.name));
}
export async function searchCharacters(store, query, limit) {
    const q = normalizeName(query);
    const all = await store.listCharacters();
    if (!q)
        return all.slice(0, limit);
    const starts = [];
    const contains = [];
    for (const c of all) {
        if (c.nameKey.startsWith(q) || normalizeName(c.series).startsWith(q))
            starts.push(c);
        else if (c.nameKey.includes(q) || normalizeName(c.series).includes(q))
            contains.push(c);
    }
    return [...starts, ...contains].slice(0, limit);
}
export async function setsProgress(store, userId) {
    const [entries, catalogue] = await Promise.all([
        collectionView(store, userId),
        store.listCharacters(),
    ]);
    const totals = new Map();
    for (const c of catalogue)
        totals.set(c.series, (totals.get(c.series) ?? 0) + 1);
    const owned = new Map();
    for (const e of entries)
        owned.set(e.character.series, (owned.get(e.character.series) ?? 0) + 1);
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
export async function claimSetBonus(store, userIn, seriesRaw, now) {
    const wanted = normalizeName(seriesRaw);
    const progress = (await setsProgress(store, userIn.id)).find((s) => normalizeName(s.series) === wanted);
    if (!progress)
        return { status: "unknown_series" };
    if (!progress.complete) {
        return { status: "incomplete", owned: progress.owned, total: progress.total };
    }
    const key = `setbonus:${userIn.id}:${wanted}`;
    if (await store.metaGet(key))
        return { status: "used" };
    await store.metaSet(key, String(now));
    const user = (await store.getUser(userIn.id)) ?? userIn;
    await store.patchUser(user.id, { balance: user.balance + progress.bonus });
    void now;
    return { status: "ok", bonus: progress.bonus };
}
export async function collectionValue(store, userId) {
    const cards = await store.cardsByUser(userId);
    let total = 0;
    const cache = new Map();
    for (const card of cards) {
        let character = cache.get(card.characterId);
        if (!character) {
            character = (await store.getCharacter(card.characterId)) ?? undefined;
            if (character)
                cache.set(character.id, character);
        }
        if (character)
            total += sellValue(character.rarity);
    }
    return total;
}
export async function getJackpot(store) {
    const raw = await store.metaGet("jackpot");
    if (raw) {
        try {
            const parsed = JSON.parse(raw);
            if (Array.isArray(parsed.entries))
                return parsed;
        }
        catch { /* corrupted state resets below */ }
    }
    return { round: 1, pot: 0, entries: [] };
}
async function saveJackpot(store, state) {
    await store.metaSet("jackpot", JSON.stringify(state));
}
export async function joinJackpot(store, userIn) {
    const state = await getJackpot(store);
    if (state.entries.includes(userIn.id))
        return { status: "already" };
    const user = (await store.getUser(userIn.id)) ?? userIn;
    if (user.balance < JACKPOT_ENTRY)
        return { status: "poor" };
    await store.patchUser(user.id, { balance: user.balance - JACKPOT_ENTRY });
    const next = {
        round: state.round,
        pot: state.pot + JACKPOT_ENTRY,
        entries: [...state.entries, user.id],
    };
    await saveJackpot(store, next);
    return { status: "ok", state: next };
}
export async function drawJackpot(store, rng = Math.random) {
    const state = await getJackpot(store);
    if (state.entries.length < 2)
        return { status: "too_few", entries: state.entries.length };
    const winnerId = state.entries[Math.floor(rng() * state.entries.length)];
    const winner = await store.getUser(winnerId);
    if (winner)
        await store.patchUser(winnerId, { balance: winner.balance + state.pot });
    const settled = { status: "ok", winnerId, pot: state.pot, round: state.round };
    await saveJackpot(store, { round: state.round + 1, pot: 0, entries: [] });
    return settled;
}
/** Credits a referral exactly once per referee. Returns true when credited. */
export async function recordReferral(store, referrerId, refereeId) {
    if (referrerId === refereeId)
        return false;
    if (await store.metaGet(`ref:${refereeId}`))
        return false;
    await store.metaSet(`ref:${refereeId}`, String(referrerId));
    const current = Number((await store.metaGet(`refcount:${referrerId}`)) ?? "0") || 0;
    await store.metaSet(`refcount:${referrerId}`, String(current + 1));
    return true;
}
export async function referralCount(store, userId) {
    return Number((await store.metaGet(`refcount:${userId}`)) ?? "0") || 0;
}
export function newCodeRow(code, coins, characterId, uses) {
    return { code: code.toUpperCase(), coins, characterId, usesLeft: uses };
}
