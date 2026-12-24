// D1 (Cloudflare SQLite) implementation of the Store contract.
// SQL mirrors migrations/0001_init.sql exactly.

import {
  Auction, Card, Character, Group, Listing, PaymentRow, QuizRow, RedeemCode,
  Spawn, StateRow, Store, SudoEntry, TradeRow, User, WarningRow,
} from "./types.js";

type Row = Record<string, unknown>;
const b = (v: unknown): boolean => Number(v ?? 0) === 1;
const n = (v: unknown): number => Number(v ?? 0);
const s = (v: unknown): string => (v === null || v === undefined ? "" : String(v));
const sn = (v: unknown): string | null => (v === null || v === undefined ? null : String(v));

function toUser(r: Row): User {
  return {
    id: n(r.id), username: sn(r.username), firstName: s(r.first_name),
    balance: n(r.balance), premiumUntil: n(r.premium_until), premiumTier: s(r.premium_tier),
    streak: n(r.streak), bestStreak: n(r.best_streak), lastDaily: n(r.last_daily),
    lastSpin: n(r.last_spin), claims: n(r.claims),
    favCardId: r.fav_card_id === null || r.fav_card_id === undefined ? null : n(r.fav_card_id),
    hmode: s(r.hmode), banned: b(r.banned), createdAt: n(r.created_at), lastSeen: n(r.last_seen),
    questDay: s(r.quest_day), questCatch: n(r.quest_catch), questMsgs: n(r.quest_msgs),
    questCatchClaimed: b(r.quest_catch_claimed), questMsgsClaimed: b(r.quest_msgs_claimed),
    questDailyClaimed: b(r.quest_daily_claimed), lastHclaim: n(r.last_hclaim),
    marketDeals: n(r.market_deals),
  };
}
function toGroup(r: Row): Group {
  return {
    chatId: n(r.chat_id), title: s(r.title), spawnEvery: n(r.spawn_every),
    msgCount: n(r.msg_count), enabled: b(r.enabled), welcome: s(r.welcome),
    warnLimit: n(r.warn_limit), spawnSeconds: n(r.spawn_seconds), locked: b(r.locked),
  };
}
function toCharacter(r: Row): Character {
  return {
    id: n(r.id), name: s(r.name), nameKey: s(r.name_key), series: s(r.series),
    rarity: s(r.rarity), photo: sn(r.photo), catchCount: n(r.catch_count), art: s(r.art) || "✨",
  };
}
function toCard(r: Row): Card {
  return {
    id: n(r.id), userId: n(r.user_id), characterId: n(r.character_id),
    source: s(r.source), locked: b(r.locked), obtainedAt: n(r.obtained_at),
  };
}
function toAuction(r: Row): Auction {
  return {
    id: n(r.id), sellerId: n(r.seller_id), cardId: n(r.card_id),
    startPrice: n(r.start_price), currentBid: n(r.current_bid),
    bidderId: r.bidder_id === null || r.bidder_id === undefined ? null : n(r.bidder_id),
    endsAt: n(r.ends_at), status: s(r.status), createdAt: n(r.created_at),
  };
}
function toListing(r: Row): Listing {
  return { id: n(r.id), sellerId: n(r.seller_id), cardId: n(r.card_id), price: n(r.price), createdAt: n(r.created_at) };
}

export class D1Store implements Store {
  constructor(private db: D1Database) {}

  private async first(sql: string, ...args: unknown[]): Promise<Row | null> {
    return (await this.db.prepare(sql).bind(...args).first<Row>()) ?? null;
  }
  private async all(sql: string, ...args: unknown[]): Promise<Row[]> {
    const res = await this.db.prepare(sql).bind(...args).all<Row>();
    return res.results ?? [];
  }
  private async run(sql: string, ...args: unknown[]) {
    return await this.db.prepare(sql).bind(...args).run();
  }

  async markUpdate(updateId: number): Promise<boolean> {
    const res = await this.run(
      "INSERT OR IGNORE INTO processed_updates (update_id, at) VALUES (?, ?)",
      updateId, Math.floor(Date.now() / 1000),
    );
    return Number(res.meta.changes ?? 0) === 1;
  }
  async metaGet(key: string): Promise<string | null> {
    const row = await this.first("SELECT value FROM meta WHERE key = ?", key);
    return row ? s(row.value) : null;
  }
  async metaSet(key: string, value: string): Promise<void> {
    await this.run("INSERT INTO meta (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value", key, value);
  }

  async getUser(id: number): Promise<User | null> {
    const row = await this.first("SELECT * FROM users WHERE id = ?", id);
    return row ? toUser(row) : null;
  }
  async getUserByUsername(username: string): Promise<User | null> {
    const row = await this.first(
      "SELECT * FROM users WHERE lower(username) = lower(?) LIMIT 1",
      username.replace(/^@/, ""),
    );
    return row ? toUser(row) : null;
  }
  async upsertUser(u: User): Promise<User> {
    await this.run(
      `INSERT INTO users (id, username, first_name, balance, premium_until, premium_tier, streak,
        best_streak, last_daily, last_spin, claims, fav_card_id, hmode, banned, created_at, last_seen,
        quest_day, quest_catch, quest_msgs, quest_catch_claimed, quest_msgs_claimed, quest_daily_claimed,
        last_hclaim, market_deals)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(id) DO UPDATE SET username=excluded.username, first_name=excluded.first_name,
        balance=excluded.balance, premium_until=excluded.premium_until, premium_tier=excluded.premium_tier,
        streak=excluded.streak, best_streak=excluded.best_streak, last_daily=excluded.last_daily,
        last_spin=excluded.last_spin, claims=excluded.claims, fav_card_id=excluded.fav_card_id,
        hmode=excluded.hmode, banned=excluded.banned, created_at=excluded.created_at,
        last_seen=excluded.last_seen, quest_day=excluded.quest_day, quest_catch=excluded.quest_catch,
        quest_msgs=excluded.quest_msgs, quest_catch_claimed=excluded.quest_catch_claimed,
        quest_msgs_claimed=excluded.quest_msgs_claimed, quest_daily_claimed=excluded.quest_daily_claimed,
        last_hclaim=excluded.last_hclaim, market_deals=excluded.market_deals`,
      u.id, u.username, u.firstName, u.balance, u.premiumUntil, u.premiumTier, u.streak,
      u.bestStreak, u.lastDaily, u.lastSpin, u.claims, u.favCardId, u.hmode, u.banned ? 1 : 0,
      u.createdAt, u.lastSeen, u.questDay, u.questCatch, u.questMsgs,
      u.questCatchClaimed ? 1 : 0, u.questMsgsClaimed ? 1 : 0, u.questDailyClaimed ? 1 : 0,
      u.lastHclaim, u.marketDeals,
    );
    return u;
  }
  async patchUser(id: number, patch: Partial<User>): Promise<User | null> {
    const current = await this.getUser(id);
    if (!current) return null;
    return this.upsertUser({ ...current, ...patch });
  }
  async countUsers(): Promise<number> {
    const row = await this.first("SELECT COUNT(*) AS c FROM users");
    return row ? n(row.c) : 0;
  }
  async premiumCount(now: number): Promise<number> {
    const row = await this.first("SELECT COUNT(*) AS c FROM users WHERE premium_until > ?", now);
    return row ? n(row.c) : 0;
  }
  async topUsers(by: "balance" | "claims", limit: number): Promise<User[]> {
    const column = by === "balance" ? "balance" : "claims";
    const rows = await this.all(`SELECT * FROM users ORDER BY ${column} DESC, id ASC LIMIT ?`, limit);
    return rows.map(toUser);
  }

  async listUsers(limit: number): Promise<User[]> {
    return (await this.all("SELECT * FROM users ORDER BY id LIMIT ?", limit)).map(toUser);
  }
  async getGroup(chatId: number): Promise<Group | null> {
    const row = await this.first("SELECT * FROM groups WHERE chat_id = ?", chatId);
    return row ? toGroup(row) : null;
  }
  async upsertGroup(g: Group): Promise<Group> {
    await this.run(
      `INSERT INTO groups (chat_id, title, spawn_every, msg_count, enabled, welcome, warn_limit, spawn_seconds, locked)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(chat_id) DO UPDATE SET title=excluded.title, spawn_every=excluded.spawn_every,
        msg_count=excluded.msg_count, enabled=excluded.enabled, welcome=excluded.welcome,
        warn_limit=excluded.warn_limit, spawn_seconds=excluded.spawn_seconds, locked=excluded.locked`,
      g.chatId, g.title, g.spawnEvery, g.msgCount, g.enabled ? 1 : 0, g.welcome,
      g.warnLimit, g.spawnSeconds, g.locked ? 1 : 0,
    );
    return g;
  }
  async patchGroup(chatId: number, patch: Partial<Group>): Promise<Group | null> {
    const current = await this.getGroup(chatId);
    if (!current) return null;
    return this.upsertGroup({ ...current, ...patch });
  }
  async listGroups(): Promise<Group[]> {
    return (await this.all("SELECT * FROM groups ORDER BY chat_id")).map(toGroup);
  }
  async trackMember(chatId: number, userId: number, username: string | null, firstName: string, now: number): Promise<void> {
    await this.run(
      `INSERT INTO group_members (chat_id, user_id, username, first_name, last_seen) VALUES (?, ?, ?, ?, ?)
       ON CONFLICT(chat_id, user_id) DO UPDATE SET username=excluded.username,
        first_name=excluded.first_name, last_seen=excluded.last_seen`,
      chatId, userId, username, firstName, now,
    );
  }
  async memberCount(chatId: number): Promise<number> {
    const row = await this.first("SELECT COUNT(*) AS c FROM group_members WHERE chat_id = ?", chatId);
    return row ? n(row.c) : 0;
  }
  async listMembers(chatId: number, limit: number): Promise<{ userId: number; firstName: string }[]> {
    const rows = await this.all(
      "SELECT user_id, first_name FROM group_members WHERE chat_id = ? ORDER BY last_seen DESC LIMIT ?",
      chatId, limit,
    );
    return rows.map((r) => ({ userId: n(r.user_id), firstName: s(r.first_name) }));
  }

  async addCharacter(c: Omit<Character, "id">): Promise<Character> {
    const res = await this.run(
      "INSERT INTO characters (name, name_key, series, rarity, photo, catch_count, art) VALUES (?, ?, ?, ?, ?, ?, ?)",
      c.name, c.nameKey, c.series, c.rarity, c.photo, c.catchCount, c.art,
    );
    return { ...c, id: Number(res.meta.last_row_id) };
  }
  async getCharacter(id: number): Promise<Character | null> {
    const row = await this.first("SELECT * FROM characters WHERE id = ?", id);
    return row ? toCharacter(row) : null;
  }
  async getCharacterByKey(nameKey: string): Promise<Character | null> {
    const row = await this.first("SELECT * FROM characters WHERE name_key = ?", nameKey);
    return row ? toCharacter(row) : null;
  }
  async listCharacters(): Promise<Character[]> {
    return (await this.all("SELECT * FROM characters ORDER BY id")).map(toCharacter);
  }
  async patchCharacter(id: number, patch: Partial<Character>): Promise<Character | null> {
    const current = await this.getCharacter(id);
    if (!current) return null;
    const next = { ...current, ...patch };
    await this.run(
      "UPDATE characters SET name=?, name_key=?, series=?, rarity=?, photo=?, catch_count=?, art=? WHERE id=?",
      next.name, next.nameKey, next.series, next.rarity, next.photo, next.catchCount, next.art, id,
    );
    return next;
  }
  async deleteCharacter(id: number): Promise<void> {
    await this.run("DELETE FROM characters WHERE id = ?", id);
  }
  async countCharacters(): Promise<number> {
    const row = await this.first("SELECT COUNT(*) AS c FROM characters");
    return row ? n(row.c) : 0;
  }

  async addCard(c: Omit<Card, "id">): Promise<Card> {
    const res = await this.run(
      "INSERT INTO cards (user_id, character_id, source, locked, obtained_at) VALUES (?, ?, ?, ?, ?)",
      c.userId, c.characterId, c.source, c.locked ? 1 : 0, c.obtainedAt,
    );
    return { ...c, id: Number(res.meta.last_row_id) };
  }
  async getCard(id: number): Promise<Card | null> {
    const row = await this.first("SELECT * FROM cards WHERE id = ?", id);
    return row ? toCard(row) : null;
  }
  async patchCard(id: number, patch: Partial<Card>): Promise<Card | null> {
    const current = await this.getCard(id);
    if (!current) return null;
    const next = { ...current, ...patch };
    await this.run(
      "UPDATE cards SET user_id=?, character_id=?, source=?, locked=?, obtained_at=? WHERE id=?",
      next.userId, next.characterId, next.source, next.locked ? 1 : 0, next.obtainedAt, id,
    );
    return next;
  }
  async deleteCard(id: number): Promise<void> {
    await this.run("DELETE FROM cards WHERE id = ?", id);
  }
  async cardsByUser(userId: number): Promise<Card[]> {
    return (await this.all("SELECT * FROM cards WHERE user_id = ? ORDER BY id", userId)).map(toCard);
  }
  async countCards(): Promise<number> {
    const row = await this.first("SELECT COUNT(*) AS c FROM cards");
    return row ? n(row.c) : 0;
  }

  async getSpawn(chatId: number): Promise<Spawn | null> {
    const row = await this.first("SELECT * FROM spawns WHERE chat_id = ?", chatId);
    if (!row) return null;
    return { chatId, characterId: n(row.character_id), messageId: n(row.message_id), expiresAt: n(row.expires_at), hintUsed: b(row.hint_used) };
  }
  async putSpawn(spawn: Spawn): Promise<void> {
    await this.run(
      `INSERT INTO spawns (chat_id, character_id, message_id, expires_at, hint_used) VALUES (?, ?, ?, ?, ?)
       ON CONFLICT(chat_id) DO UPDATE SET character_id=excluded.character_id, message_id=excluded.message_id,
        expires_at=excluded.expires_at, hint_used=excluded.hint_used`,
      spawn.chatId, spawn.characterId, spawn.messageId, spawn.expiresAt, spawn.hintUsed ? 1 : 0,
    );
  }
  async deleteSpawn(chatId: number): Promise<void> {
    await this.run("DELETE FROM spawns WHERE chat_id = ?", chatId);
  }

  async getWeights(chatId: number): Promise<Record<string, number>> {
    const rows = await this.all(
      "SELECT chat_id, rarity, weight FROM rarity_weights WHERE chat_id = 0 OR chat_id = ? ORDER BY chat_id",
      chatId,
    );
    const out: Record<string, number> = {};
    for (const r of rows) out[s(r.rarity)] = n(r.weight);
    return out;
  }
  async setWeight(chatId: number, rarity: string, weight: number): Promise<void> {
    await this.run(
      "INSERT INTO rarity_weights (chat_id, rarity, weight) VALUES (?, ?, ?) ON CONFLICT(chat_id, rarity) DO UPDATE SET weight=excluded.weight",
      chatId, rarity, weight,
    );
  }

  async addListing(l: Omit<Listing, "id">): Promise<Listing> {
    const res = await this.run(
      "INSERT INTO listings (seller_id, card_id, price, created_at) VALUES (?, ?, ?, ?)",
      l.sellerId, l.cardId, l.price, l.createdAt,
    );
    return { ...l, id: Number(res.meta.last_row_id) };
  }
  async getListing(id: number): Promise<Listing | null> {
    const row = await this.first("SELECT * FROM listings WHERE id = ?", id);
    return row ? toListing(row) : null;
  }
  async getListingByCard(cardId: number): Promise<Listing | null> {
    const row = await this.first("SELECT * FROM listings WHERE card_id = ?", cardId);
    return row ? toListing(row) : null;
  }
  async deleteListing(id: number): Promise<void> {
    await this.run("DELETE FROM listings WHERE id = ?", id);
  }
  async listListings(limit: number): Promise<Listing[]> {
    return (await this.all("SELECT * FROM listings ORDER BY id LIMIT ?", limit)).map(toListing);
  }

  async addAuction(a: Omit<Auction, "id">): Promise<Auction> {
    const res = await this.run(
      "INSERT INTO auctions (seller_id, card_id, start_price, current_bid, bidder_id, ends_at, status, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
      a.sellerId, a.cardId, a.startPrice, a.currentBid, a.bidderId, a.endsAt, a.status, a.createdAt,
    );
    return { ...a, id: Number(res.meta.last_row_id) };
  }
  async getAuction(id: number): Promise<Auction | null> {
    const row = await this.first("SELECT * FROM auctions WHERE id = ?", id);
    return row ? toAuction(row) : null;
  }
  async patchAuction(id: number, patch: Partial<Auction>): Promise<Auction | null> {
    const current = await this.getAuction(id);
    if (!current) return null;
    const next = { ...current, ...patch };
    await this.run(
      "UPDATE auctions SET seller_id=?, card_id=?, start_price=?, current_bid=?, bidder_id=?, ends_at=?, status=?, created_at=? WHERE id=?",
      next.sellerId, next.cardId, next.startPrice, next.currentBid, next.bidderId,
      next.endsAt, next.status, next.createdAt, id,
    );
    return next;
  }
  async listOpenAuctions(limit: number): Promise<Auction[]> {
    return (await this.all("SELECT * FROM auctions WHERE status='open' ORDER BY ends_at LIMIT ?", limit)).map(toAuction);
  }
  async auctionsBySeller(userId: number): Promise<Auction[]> {
    return (await this.all("SELECT * FROM auctions WHERE seller_id = ? ORDER BY id DESC", userId)).map(toAuction);
  }
  async auctionsByBidder(userId: number): Promise<Auction[]> {
    return (await this.all("SELECT * FROM auctions WHERE bidder_id = ? ORDER BY id DESC", userId)).map(toAuction);
  }
  async dueAuctions(now: number): Promise<Auction[]> {
    return (await this.all("SELECT * FROM auctions WHERE status='open' AND ends_at <= ?", now)).map(toAuction);
  }

  async addCode(code: RedeemCode): Promise<void> {
    await this.run(
      "INSERT INTO codes (code, coins, character_id, uses_left) VALUES (?, ?, ?, ?) ON CONFLICT(code) DO UPDATE SET coins=excluded.coins, character_id=excluded.character_id, uses_left=excluded.uses_left",
      code.code, code.coins, code.characterId, code.usesLeft,
    );
  }
  async getCode(code: string): Promise<RedeemCode | null> {
    const row = await this.first("SELECT * FROM codes WHERE code = ?", code);
    if (!row) return null;
    return {
      code: s(row.code), coins: n(row.coins),
      characterId: row.character_id === null || row.character_id === undefined ? null : n(row.character_id),
      usesLeft: n(row.uses_left),
    };
  }
  async tryUseCode(code: string, userId: number): Promise<boolean> {
    const row = await this.getCode(code);
    if (!row || row.usesLeft <= 0) return false;
    const taken = await this.run("INSERT OR IGNORE INTO code_uses (code, user_id) VALUES (?, ?)", code, userId);
    if (Number(taken.meta.changes ?? 0) !== 1) return false;
    const dec = await this.run("UPDATE codes SET uses_left = uses_left - 1 WHERE code = ? AND uses_left > 0", code);
    if (Number(dec.meta.changes ?? 0) !== 1) {
      await this.run("DELETE FROM code_uses WHERE code = ? AND user_id = ?", code, userId);
      return false;
    }
    return true;
  }

  async listSudos(): Promise<SudoEntry[]> {
    const rows = await this.all("SELECT * FROM sudos ORDER BY user_id");
    return rows.map((r) => ({
      userId: n(r.user_id), moderate: b(r.moderate), spawn: b(r.spawn_flag),
      chars: b(r.chars), economy: b(r.economy),
    }));
  }
  async getSudo(userId: number): Promise<SudoEntry | null> {
    const row = await this.first("SELECT * FROM sudos WHERE user_id = ?", userId);
    if (!row) return null;
    return { userId, moderate: b(row.moderate), spawn: b(row.spawn_flag), chars: b(row.chars), economy: b(row.economy) };
  }
  async putSudo(sudo: SudoEntry): Promise<void> {
    await this.run(
      `INSERT INTO sudos (user_id, moderate, spawn_flag, chars, economy) VALUES (?, ?, ?, ?, ?)
       ON CONFLICT(user_id) DO UPDATE SET moderate=excluded.moderate, spawn_flag=excluded.spawn_flag,
        chars=excluded.chars, economy=excluded.economy`,
      sudo.userId, sudo.moderate ? 1 : 0, sudo.spawn ? 1 : 0, sudo.chars ? 1 : 0, sudo.economy ? 1 : 0,
    );
  }
  async deleteSudo(userId: number): Promise<void> {
    await this.run("DELETE FROM sudos WHERE user_id = ?", userId);
  }

  async addWarning(w: Omit<WarningRow, "id">): Promise<WarningRow> {
    const res = await this.run(
      "INSERT INTO warnings (chat_id, user_id, reason, at) VALUES (?, ?, ?, ?)",
      w.chatId, w.userId, w.reason, w.at,
    );
    return { ...w, id: Number(res.meta.last_row_id) };
  }
  async warningsFor(chatId: number, userId: number): Promise<WarningRow[]> {
    const rows = await this.all("SELECT * FROM warnings WHERE chat_id=? AND user_id=? ORDER BY id", chatId, userId);
    return rows.map((r) => ({ id: n(r.id), chatId, userId, reason: s(r.reason), at: n(r.at) }));
  }
  async clearWarnings(chatId: number, userId: number): Promise<void> {
    await this.run("DELETE FROM warnings WHERE chat_id=? AND user_id=?", chatId, userId);
  }

  async grantAchievement(userId: number, key: string, at: number): Promise<boolean> {
    const res = await this.run(
      "INSERT OR IGNORE INTO achievements (user_id, key, at) VALUES (?, ?, ?)",
      userId, key, at,
    );
    return Number(res.meta.changes ?? 0) === 1;
  }
  async achievementsOf(userId: number): Promise<string[]> {
    const rows = await this.all("SELECT key FROM achievements WHERE user_id=? ORDER BY at", userId);
    return rows.map((r) => s(r.key));
  }

  async addQuiz(q: QuizRow): Promise<void> {
    await this.run(
      "INSERT OR REPLACE INTO quizzes (poll_id, user_id, correct_index, reward, claimed) VALUES (?, ?, ?, ?, ?)",
      q.pollId, q.userId, q.correctIndex, q.reward, q.claimed ? 1 : 0,
    );
  }
  async getQuiz(pollId: string): Promise<QuizRow | null> {
    const row = await this.first("SELECT * FROM quizzes WHERE poll_id = ?", pollId);
    if (!row) return null;
    return { pollId, userId: n(row.user_id), correctIndex: n(row.correct_index), reward: n(row.reward), claimed: b(row.claimed) };
  }
  async patchQuiz(pollId: string, patch: Partial<QuizRow>): Promise<void> {
    const current = await this.getQuiz(pollId);
    if (!current) return;
    const next = { ...current, ...patch };
    await this.run(
      "UPDATE quizzes SET user_id=?, correct_index=?, reward=?, claimed=? WHERE poll_id=?",
      next.userId, next.correctIndex, next.reward, next.claimed ? 1 : 0, pollId,
    );
  }

  async addPayment(p: PaymentRow): Promise<boolean> {
    const res = await this.run(
      "INSERT OR IGNORE INTO payments (charge_id, user_id, payload, amount, at, refunded) VALUES (?, ?, ?, ?, ?, ?)",
      p.chargeId, p.userId, p.payload, p.amount, p.at, p.refunded ? 1 : 0,
    );
    return Number(res.meta.changes ?? 0) === 1;
  }
  async getPayment(chargeId: string): Promise<PaymentRow | null> {
    const row = await this.first("SELECT * FROM payments WHERE charge_id = ?", chargeId);
    if (!row) return null;
    return {
      chargeId, userId: n(row.user_id), payload: s(row.payload), amount: n(row.amount),
      at: n(row.at), refunded: b(row.refunded),
    };
  }
  async patchPayment(chargeId: string, patch: Partial<PaymentRow>): Promise<void> {
    const current = await this.getPayment(chargeId);
    if (!current) return;
    const next = { ...current, ...patch };
    await this.run(
      "UPDATE payments SET user_id=?, payload=?, amount=?, at=?, refunded=? WHERE charge_id=?",
      next.userId, next.payload, next.amount, next.at, next.refunded ? 1 : 0, chargeId,
    );
  }

  async addWishlist(userId: number, characterId: number): Promise<void> {
    await this.run("INSERT OR IGNORE INTO wishlist (user_id, character_id) VALUES (?, ?)", userId, characterId);
  }
  async removeWishlist(userId: number, characterId: number): Promise<void> {
    await this.run("DELETE FROM wishlist WHERE user_id=? AND character_id=?", userId, characterId);
  }
  async wishlistOf(userId: number): Promise<number[]> {
    const rows = await this.all("SELECT character_id FROM wishlist WHERE user_id=? ORDER BY character_id", userId);
    return rows.map((r) => n(r.character_id));
  }

  async addTrade(t: Omit<TradeRow, "id">): Promise<TradeRow> {
    const res = await this.run(
      "INSERT INTO trades (from_user, to_user, from_card, to_card, status, created_at, expires_at) VALUES (?, ?, ?, ?, ?, ?, ?)",
      t.fromUser, t.toUser, t.fromCard, t.toCard, t.status, t.createdAt, t.expiresAt,
    );
    return { ...t, id: Number(res.meta.last_row_id) };
  }
  async getTrade(id: number): Promise<TradeRow | null> {
    const row = await this.first("SELECT * FROM trades WHERE id = ?", id);
    if (!row) return null;
    return {
      id, fromUser: n(row.from_user), toUser: n(row.to_user), fromCard: n(row.from_card),
      toCard: n(row.to_card), status: s(row.status), createdAt: n(row.created_at), expiresAt: n(row.expires_at),
    };
  }
  async patchTrade(id: number, patch: Partial<TradeRow>): Promise<TradeRow | null> {
    const current = await this.getTrade(id);
    if (!current) return null;
    const next = { ...current, ...patch };
    await this.run(
      "UPDATE trades SET from_user=?, to_user=?, from_card=?, to_card=?, status=?, created_at=?, expires_at=? WHERE id=?",
      next.fromUser, next.toUser, next.fromCard, next.toCard, next.status, next.createdAt, next.expiresAt, id,
    );
    return next;
  }

  async getState(userId: number, chatId: number): Promise<StateRow | null> {
    const row = await this.first("SELECT * FROM user_states WHERE user_id=? AND chat_id=?", userId, chatId);
    if (!row) return null;
    return { userId, chatId, action: s(row.action), data: s(row.data), expiresAt: n(row.expires_at) };
  }
  async setState(state: StateRow): Promise<void> {
    await this.run(
      `INSERT INTO user_states (user_id, chat_id, action, data, expires_at) VALUES (?, ?, ?, ?, ?)
       ON CONFLICT(user_id, chat_id) DO UPDATE SET action=excluded.action, data=excluded.data,
        expires_at=excluded.expires_at`,
      state.userId, state.chatId, state.action, state.data, state.expiresAt,
    );
  }
  async deleteState(userId: number, chatId: number): Promise<void> {
    await this.run("DELETE FROM user_states WHERE user_id=? AND chat_id=?", userId, chatId);
  }
  async purgeStaleStates(now: number): Promise<void> {
    await this.db.batch([
      this.db.prepare("DELETE FROM user_states WHERE expires_at <= ?").bind(now),
      this.db.prepare("DELETE FROM processed_updates WHERE at < ?").bind(now - 7 * 24 * 3600),
    ]);
  }

  async exportAll(): Promise<Record<string, unknown>> {
    const dump = async (sql: string) => (await this.all(sql)).map((r) => ({ ...r }));
    return {
      exportedAt: new Date().toISOString(),
      users: await dump("SELECT * FROM users"),
      groups: await dump("SELECT * FROM groups"),
      characters: await dump("SELECT * FROM characters"),
      cards: await dump("SELECT * FROM cards"),
      listings: await dump("SELECT * FROM listings"),
      auctions: await dump("SELECT * FROM auctions"),
      codes: await dump("SELECT * FROM codes"),
      sudos: await dump("SELECT * FROM sudos"),
      payments: await dump("SELECT * FROM payments"),
      trades: await dump("SELECT * FROM trades"),
    };
  }
}
