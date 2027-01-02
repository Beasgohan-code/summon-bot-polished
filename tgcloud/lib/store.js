// Telegram Serverless store adapter over tgcloud's built-in SQLite.
// Implements the same Store contract as the old D1 adapter, using raw SQL
// (sdk/db) so column names stay snake_case and values pass through untouched.
// Every call is awaited — tgcloud DB calls return Promises.
import db, { sql } from 'sdk/db';

const n = (v) => Number(v ?? 0) || 0;
const s = (v) => (v == null ? '' : String(v));
const b = (v) => v === 1 || v === true || v === '1';

async function all(query) { return db.all(query); }
async function first(query) { return db.get(query); }
async function run(query) { return db.run(query); }

// ---------------------------------------------------------------- mappers
function toUser(r) {
  return {
    id: n(r.id), username: r.username ?? null, firstName: s(r.first_name),
    balance: n(r.balance), premiumUntil: n(r.premium_until), premiumTier: s(r.premium_tier),
    streak: n(r.streak), bestStreak: n(r.best_streak), lastDaily: n(r.last_daily),
    lastSpin: n(r.last_spin), claims: n(r.claims),
    favCardId: r.fav_card_id == null ? null : n(r.fav_card_id),
    hmode: s(r.hmode) || 'all', banned: b(r.banned),
    createdAt: n(r.created_at), lastSeen: n(r.last_seen),
    questDay: s(r.quest_day), questCatch: n(r.quest_catch), questMsgs: n(r.quest_msgs),
    questCatchClaimed: b(r.quest_catch_claimed), questMsgsClaimed: b(r.quest_msgs_claimed),
    questDailyClaimed: b(r.quest_daily_claimed), lastHclaim: n(r.last_hclaim),
    marketDeals: n(r.market_deals),
  };
}
function toGroup(r) {
  return {
    chatId: n(r.chat_id), title: s(r.title), spawnEvery: n(r.spawn_every) || 100,
    msgCount: n(r.msg_count), enabled: b(r.enabled), welcome: s(r.welcome),
    warnLimit: n(r.warn_limit) || 3, spawnSeconds: n(r.spawn_seconds) || 120, locked: b(r.locked),
  };
}
function toCharacter(r) {
  return {
    id: n(r.id), name: s(r.name), nameKey: s(r.name_key), series: s(r.series),
    rarity: s(r.rarity), photo: r.photo ?? null, catchCount: n(r.catch_count),
    art: s(r.art) || '✨',
  };
}
function toCard(r) {
  return {
    id: n(r.id), userId: n(r.user_id), characterId: n(r.character_id),
    source: s(r.source), locked: b(r.locked), obtainedAt: n(r.obtained_at),
  };
}
function toAuction(r) {
  return {
    id: n(r.id), sellerId: n(r.seller_id), cardId: n(r.card_id),
    startPrice: n(r.start_price), currentBid: n(r.current_bid),
    bidderId: r.bidder_id == null ? null : n(r.bidder_id),
    endsAt: n(r.ends_at), status: s(r.status), createdAt: n(r.created_at),
  };
}
function toTrade(r) {
  return {
    id: n(r.id), fromUser: n(r.from_user), toUser: n(r.to_user),
    fromCard: n(r.from_card), toCard: n(r.to_card), status: s(r.status),
    createdAt: n(r.created_at), expiresAt: n(r.expires_at),
  };
}

// camelCase domain field -> snake_case column, for PATCH-style partial updates.
const USER_COLS = {
  username: 'username', firstName: 'first_name', balance: 'balance',
  premiumUntil: 'premium_until', premiumTier: 'premium_tier', streak: 'streak',
  bestStreak: 'best_streak', lastDaily: 'last_daily', lastSpin: 'last_spin',
  claims: 'claims', favCardId: 'fav_card_id', hmode: 'hmode', banned: 'banned',
  createdAt: 'created_at', lastSeen: 'last_seen', questDay: 'quest_day',
  questCatch: 'quest_catch', questMsgs: 'quest_msgs',
  questCatchClaimed: 'quest_catch_claimed', questMsgsClaimed: 'quest_msgs_claimed',
  questDailyClaimed: 'quest_daily_claimed', lastHclaim: 'last_hclaim',
  marketDeals: 'market_deals',
};
const GROUP_COLS = {
  title: 'title', spawnEvery: 'spawn_every', msgCount: 'msg_count',
  enabled: 'enabled', welcome: 'welcome', warnLimit: 'warn_limit',
  spawnSeconds: 'spawn_seconds', locked: 'locked',
};
const CHAR_COLS = {
  name: 'name', nameKey: 'name_key', series: 'series', rarity: 'rarity',
  photo: 'photo', catchCount: 'catch_count', art: 'art',
};
const CARD_COLS = {
  userId: 'user_id', characterId: 'character_id', source: 'source',
  locked: 'locked', obtainedAt: 'obtained_at',
};
const AUCTION_COLS = {
  sellerId: 'seller_id', cardId: 'card_id', startPrice: 'start_price',
  currentBid: 'current_bid', bidderId: 'bidder_id', endsAt: 'ends_at',
  status: 'status', createdAt: 'created_at',
};

// NOTE: sdk/db raw SQL accepts `sql` templates or (string, {':name': v}) pairs.
// Positional "?" placeholders are NOT the documented form, so patch updates
// are executed through named parameters built safely from the colMap above
// (column names come only from our own constant maps — never from input).
async function applyPatch(table, idColumn, idValue, patch, colMap) {
  const assignments = [];
  const params = {};
  let i = 0;
  for (const [key, col] of Object.entries(colMap)) {
    if (!(key in patch)) continue;
    let v = patch[key];
    if (typeof v === 'boolean') v = v ? 1 : 0;
    const name = `:p${i}`;
    i += 1;
    assignments.push(`${col} = ${name}`);
    params[name] = v;
  }
  if (assignments.length === 0) return;
  params[':id'] = idValue;
  await db.run(
    `UPDATE ${table} SET ${assignments.join(', ')} WHERE ${idColumn} = :id`,
    params,
  );
}

export const store = {
  // ---------------------------------------------------------- idempotency
  async markUpdate(updateId) {
    const res = await run(sql`INSERT OR IGNORE INTO processed_updates (update_id, at) VALUES (${updateId}, ${Math.floor(Date.now() / 1000)})`);
    return n(res.rowsAffected) === 1;
  },
  async metaGet(key) {
    const row = await first(sql`SELECT value FROM meta WHERE key = ${key}`);
    return row ? s(row.value) : null;
  },
  async metaSet(key, value) {
    await run(sql`INSERT INTO meta (key, value) VALUES (${key}, ${value}) ON CONFLICT(key) DO UPDATE SET value = excluded.value`);
  },
  async metaList(prefix) {
    const rows = await all(sql`SELECT key, value FROM meta WHERE key LIKE ${String(prefix) + '%'} ORDER BY key`);
    return rows.map((r) => ({ key: s(r.key), value: s(r.value) }));
  },

  // ---------------------------------------------------------- users
  async getUser(id) {
    const row = await first(sql`SELECT * FROM users WHERE id = ${id}`);
    return row ? toUser(row) : null;
  },
  async getUserByUsername(username) {
    const row = await first(sql`SELECT * FROM users WHERE lower(username) = lower(${String(username).replace(/^@/, '')}) LIMIT 1`);
    return row ? toUser(row) : null;
  },
  async upsertUser(user) {
    await run(sql`
      INSERT INTO users (id, username, first_name, balance, premium_until, premium_tier,
        streak, best_streak, last_daily, last_spin, claims, fav_card_id, hmode, banned,
        created_at, last_seen, quest_day, quest_catch, quest_msgs, quest_catch_claimed,
        quest_msgs_claimed, quest_daily_claimed, last_hclaim, market_deals)
      VALUES (${user.id}, ${user.username}, ${user.firstName}, ${user.balance},
        ${user.premiumUntil}, ${user.premiumTier}, ${user.streak}, ${user.bestStreak},
        ${user.lastDaily}, ${user.lastSpin}, ${user.claims}, ${user.favCardId},
        ${user.hmode}, ${user.banned ? 1 : 0}, ${user.createdAt}, ${user.lastSeen},
        ${user.questDay}, ${user.questCatch}, ${user.questMsgs},
        ${user.questCatchClaimed ? 1 : 0}, ${user.questMsgsClaimed ? 1 : 0},
        ${user.questDailyClaimed ? 1 : 0}, ${user.lastHclaim}, ${user.marketDeals})
      ON CONFLICT(id) DO UPDATE SET
        username = excluded.username, first_name = excluded.first_name,
        last_seen = excluded.last_seen`);
    return (await this.getUser(user.id)) ?? user;
  },
  async patchUser(id, patch) {
    await applyPatch('users', 'id', id, patch, USER_COLS);
    return this.getUser(id);
  },
  async countUsers() {
    const row = await first(sql`SELECT COUNT(*) AS c FROM users`);
    return n(row?.c);
  },
  async premiumCount(now) {
    const row = await first(sql`SELECT COUNT(*) AS c FROM users WHERE premium_until > ${now}`);
    return n(row?.c);
  },
  async topUsers(by, limit) {
    const rows = by === 'claims'
      ? await all(sql`SELECT * FROM users ORDER BY claims DESC LIMIT ${limit}`)
      : await all(sql`SELECT * FROM users ORDER BY balance DESC LIMIT ${limit}`);
    return rows.map(toUser);
  },
  async listUsers(limit) {
    const rows = await all(sql`SELECT * FROM users ORDER BY id LIMIT ${limit}`);
    return rows.map(toUser);
  },

  // ---------------------------------------------------------- groups
  async getGroup(chatId) {
    const row = await first(sql`SELECT * FROM groups WHERE chat_id = ${chatId}`);
    return row ? toGroup(row) : null;
  },
  async upsertGroup(group) {
    await run(sql`
      INSERT INTO groups (chat_id, title, spawn_every, msg_count, enabled, welcome, warn_limit, spawn_seconds, locked)
      VALUES (${group.chatId}, ${group.title}, ${group.spawnEvery}, ${group.msgCount},
        ${group.enabled ? 1 : 0}, ${group.welcome}, ${group.warnLimit}, ${group.spawnSeconds},
        ${group.locked ? 1 : 0})
      ON CONFLICT(chat_id) DO UPDATE SET title = excluded.title`);
    return (await this.getGroup(group.chatId)) ?? group;
  },
  async patchGroup(chatId, patch) {
    await applyPatch('groups', 'chat_id', chatId, patch, GROUP_COLS);
    return this.getGroup(chatId);
  },
  async listGroups() {
    const rows = await all(sql`SELECT * FROM groups ORDER BY chat_id`);
    return rows.map(toGroup);
  },
  async trackMember(chatId, userId, username, firstName, now) {
    await run(sql`
      INSERT INTO group_members (chat_id, user_id, username, first_name, last_seen)
      VALUES (${chatId}, ${userId}, ${username}, ${firstName}, ${now})
      ON CONFLICT(chat_id, user_id) DO UPDATE SET
        username = excluded.username, first_name = excluded.first_name, last_seen = excluded.last_seen`);
  },
  async memberCount(chatId) {
    const row = await first(sql`SELECT COUNT(*) AS c FROM group_members WHERE chat_id = ${chatId}`);
    return n(row?.c);
  },
  async listMembers(chatId, limit) {
    const rows = await all(sql`SELECT user_id, first_name FROM group_members WHERE chat_id = ${chatId} ORDER BY last_seen DESC LIMIT ${limit}`);
    return rows.map((r) => ({ userId: n(r.user_id), firstName: s(r.first_name) }));
  },

  // ---------------------------------------------------------- characters
  async addCharacter(c) {
    const res = await run(sql`
      INSERT INTO characters (name, name_key, series, rarity, photo, catch_count, art)
      VALUES (${c.name}, ${c.nameKey}, ${c.series}, ${c.rarity}, ${c.photo}, ${c.catchCount}, ${c.art})`);
    return this.getCharacter(n(res.lastInsertRowid));
  },
  async getCharacter(id) {
    const row = await first(sql`SELECT * FROM characters WHERE id = ${id}`);
    return row ? toCharacter(row) : null;
  },
  async getCharacterByKey(nameKey) {
    const row = await first(sql`SELECT * FROM characters WHERE name_key = ${nameKey}`);
    return row ? toCharacter(row) : null;
  },
  async listCharacters() {
    const rows = await all(sql`SELECT * FROM characters ORDER BY id`);
    return rows.map(toCharacter);
  },
  async patchCharacter(id, patch) {
    await applyPatch('characters', 'id', id, patch, CHAR_COLS);
    return this.getCharacter(id);
  },
  async deleteCharacter(id) {
    await run(sql`DELETE FROM cards WHERE character_id = ${id}`);
    await run(sql`DELETE FROM characters WHERE id = ${id}`);
  },
  async deleteUserFull(userId) {
    const myCards = await all(sql`SELECT id FROM cards WHERE user_id = ${userId}`);
    await run(sql`DELETE FROM listings WHERE seller_id = ${userId}`);
    await run(sql`DELETE FROM auctions WHERE seller_id = ${userId} OR bidder_id = ${userId}`);
    await run(sql`DELETE FROM trades WHERE from_user = ${userId} OR to_user = ${userId}`);
    for (const row of myCards) {
      const cid = n(row.id);
      await run(sql`DELETE FROM listings WHERE card_id = ${cid}`);
      await run(sql`DELETE FROM auctions WHERE card_id = ${cid}`);
    }
    await run(sql`DELETE FROM cards WHERE user_id = ${userId}`);
    await run(sql`DELETE FROM wishlist WHERE user_id = ${userId}`);
    await run(sql`DELETE FROM achievements WHERE user_id = ${userId}`);
    await run(sql`DELETE FROM warnings WHERE user_id = ${userId}`);
    await run(sql`DELETE FROM user_states WHERE user_id = ${userId}`);
    await run(sql`DELETE FROM group_members WHERE user_id = ${userId}`);
    await run(sql`DELETE FROM code_uses WHERE user_id = ${userId}`);
    await run(sql`DELETE FROM quizzes WHERE user_id = ${userId}`);
    await run(sql`DELETE FROM sudos WHERE user_id = ${userId}`);
    await run(sql`DELETE FROM users WHERE id = ${userId}`);
    const exact = [
      `stars:${userId}`, `biobonus:${userId}`, `inv:${userId}`, `pinned:${userId}`,
      `lang:${userId}`, `weekly:${userId}`, `claimtotal:${userId}`, `ref:${userId}`,
      `refcount:${userId}`, `cdbomb:${userId}`, `cdsteal:${userId}`,
      `ai:memory:${userId}`,
    ];
    for (const key of exact) {
      await run(sql`DELETE FROM meta WHERE key = ${key}`);
    }
    await run(sql`DELETE FROM meta WHERE key LIKE ${`claimday:${userId}:%`}`);
    await run(sql`DELETE FROM meta WHERE key LIKE ${`jpot:${userId}:%`}`);
  },
  /** /removeall: clear the collector's cards and anything listed or auctioned from them. Coins, stars, profile and history stay. */
  async clearCollection(userId) {
    const myCards = await all(sql`SELECT id FROM cards WHERE user_id = ${userId}`);
    for (const row of myCards) {
      const cid = n(row.id);
      await run(sql`DELETE FROM listings WHERE card_id = ${cid}`);
      await run(sql`DELETE FROM auctions WHERE card_id = ${cid}`);
    }
    await run(sql`DELETE FROM cards WHERE user_id = ${userId}`);
    await this.patchUser(userId, { favCardId: null });
    await run(sql`DELETE FROM meta WHERE key = ${`pinned:${userId}`}`);
    return myCards.length;
  },
  async countCharacters() {
    const row = await first(sql`SELECT COUNT(*) AS c FROM characters`);
    return n(row?.c);
  },

  // ---------------------------------------------------------- cards
  async addCard(c) {
    const res = await run(sql`
      INSERT INTO cards (user_id, character_id, source, locked, obtained_at)
      VALUES (${c.userId}, ${c.characterId}, ${c.source}, ${c.locked ? 1 : 0}, ${c.obtainedAt})`);
    return this.getCard(n(res.lastInsertRowid));
  },
  async getCard(id) {
    const row = await first(sql`SELECT * FROM cards WHERE id = ${id}`);
    return row ? toCard(row) : null;
  },
  async patchCard(id, patch) {
    await applyPatch('cards', 'id', id, patch, CARD_COLS);
    return this.getCard(id);
  },
  async deleteCard(id) {
    await run(sql`DELETE FROM cards WHERE id = ${id}`);
  },
  async cardsByUser(userId) {
    const rows = await all(sql`SELECT * FROM cards WHERE user_id = ${userId} ORDER BY id`);
    return rows.map(toCard);
  },
  async countCards() {
    const row = await first(sql`SELECT COUNT(*) AS c FROM cards`);
    return n(row?.c);
  },
  /** Owners of a character (Fiona's "find collectors"), most copies first. */
  async cardOwners(characterId, limit = 10) {
    const lim = Math.max(1, Math.min(25, Math.floor(Number(limit) || 10)));
    const rows = await all(sql`
      SELECT c.user_id AS user_id, COUNT(*) AS copies, u.first_name AS first_name, u.username AS username
      FROM cards c LEFT JOIN users u ON u.id = c.user_id
      WHERE c.character_id = ${characterId}
      GROUP BY c.user_id ORDER BY copies DESC, c.user_id ASC LIMIT ${lim}`);
    return rows.map((r) => ({
      userId: n(r.user_id), copies: n(r.copies), firstName: s(r.first_name) || 'Collector', username: s(r.username),
    }));
  },

  // ---------------------------------------------------------- spawns / weights
  async getSpawn(chatId) {
    const row = await first(sql`SELECT * FROM spawns WHERE chat_id = ${chatId}`);
    if (!row) return null;
    return {
      chatId: n(row.chat_id), characterId: n(row.character_id), messageId: n(row.message_id),
      expiresAt: n(row.expires_at), hintUsed: b(row.hint_used),
    };
  },
  async putSpawn(spawn) {
    await run(sql`
      INSERT INTO spawns (chat_id, character_id, message_id, expires_at, hint_used)
      VALUES (${spawn.chatId}, ${spawn.characterId}, ${spawn.messageId}, ${spawn.expiresAt}, ${spawn.hintUsed ? 1 : 0})
      ON CONFLICT(chat_id) DO UPDATE SET
        character_id = excluded.character_id, message_id = excluded.message_id,
        expires_at = excluded.expires_at, hint_used = excluded.hint_used`);
  },
  async deleteSpawn(chatId) {
    await run(sql`DELETE FROM spawns WHERE chat_id = ${chatId}`);
  },
  async getWeights(chatId) {
    const rows = await all(sql`SELECT chat_id, rarity, weight FROM rarity_weights WHERE chat_id IN (0, ${chatId})`);
    const out = {};
    // Global (0) first, per-chat overrides second — order-independent.
    for (const wanted of [0, chatId]) {
      for (const r of rows) {
        if (n(r.chat_id) === wanted) out[s(r.rarity)] = n(r.weight);
      }
    }
    return out;
  },
  async setWeight(chatId, rarity, weight) {
    await run(sql`
      INSERT INTO rarity_weights (chat_id, rarity, weight) VALUES (${chatId}, ${rarity}, ${weight})
      ON CONFLICT(chat_id, rarity) DO UPDATE SET weight = excluded.weight`);
  },

  // ---------------------------------------------------------- listings
  async addListing(l) {
    const res = await run(sql`
      INSERT INTO listings (seller_id, card_id, price, created_at)
      VALUES (${l.sellerId}, ${l.cardId}, ${l.price}, ${l.createdAt})`);
    return this.getListing(n(res.lastInsertRowid));
  },
  async getListing(id) {
    const row = await first(sql`SELECT * FROM listings WHERE id = ${id}`);
    if (!row) return null;
    return { id: n(row.id), sellerId: n(row.seller_id), cardId: n(row.card_id), price: n(row.price), createdAt: n(row.created_at) };
  },
  async getListingByCard(cardId) {
    const row = await first(sql`SELECT * FROM listings WHERE card_id = ${cardId}`);
    if (!row) return null;
    return { id: n(row.id), sellerId: n(row.seller_id), cardId: n(row.card_id), price: n(row.price), createdAt: n(row.created_at) };
  },
  async deleteListing(id) {
    await run(sql`DELETE FROM listings WHERE id = ${id}`);
  },
  async listListings(limit) {
    const rows = await all(sql`SELECT * FROM listings ORDER BY created_at DESC LIMIT ${limit}`);
    return rows.map((r) => ({ id: n(r.id), sellerId: n(r.seller_id), cardId: n(r.card_id), price: n(r.price), createdAt: n(r.created_at) }));
  },

  // ---------------------------------------------------------- auctions
  async addAuction(a) {
    const res = await run(sql`
      INSERT INTO auctions (seller_id, card_id, start_price, current_bid, bidder_id, ends_at, status, created_at)
      VALUES (${a.sellerId}, ${a.cardId}, ${a.startPrice}, ${a.currentBid}, ${a.bidderId},
        ${a.endsAt}, ${a.status}, ${a.createdAt})`);
    return this.getAuction(n(res.lastInsertRowid));
  },
  async getAuction(id) {
    const row = await first(sql`SELECT * FROM auctions WHERE id = ${id}`);
    return row ? toAuction(row) : null;
  },
  async patchAuction(id, patch) {
    await applyPatch('auctions', 'id', id, patch, AUCTION_COLS);
    return this.getAuction(id);
  },
  async listOpenAuctions(limit) {
    const rows = await all(sql`SELECT * FROM auctions WHERE status = 'open' ORDER BY ends_at ASC LIMIT ${limit}`);
    return rows.map(toAuction);
  },
  async auctionsBySeller(userId) {
    const rows = await all(sql`SELECT * FROM auctions WHERE seller_id = ${userId} ORDER BY id DESC`);
    return rows.map(toAuction);
  },
  async auctionsByBidder(userId) {
    const rows = await all(sql`SELECT * FROM auctions WHERE bidder_id = ${userId} ORDER BY id DESC`);
    return rows.map(toAuction);
  },
  async dueAuctions(now) {
    const rows = await all(sql`SELECT * FROM auctions WHERE status = 'open' AND ends_at <= ${now} ORDER BY ends_at ASC LIMIT 100`);
    return rows.map(toAuction);
  },

  // ---------------------------------------------------------- codes
  async addCode(code) {
    await run(sql`
      INSERT INTO codes (code, coins, character_id, uses_left)
      VALUES (${code.code}, ${code.coins}, ${code.characterId}, ${code.usesLeft})
      ON CONFLICT(code) DO UPDATE SET coins = excluded.coins,
        character_id = excluded.character_id, uses_left = excluded.uses_left`);
  },
  async getCode(code) {
    const row = await first(sql`SELECT * FROM codes WHERE code = ${code}`);
    if (!row) return null;
    return {
      code: s(row.code), coins: n(row.coins),
      characterId: row.character_id == null ? null : n(row.character_id),
      usesLeft: n(row.uses_left),
    };
  },
  async tryUseCode(code, userId) {
    const row = await this.getCode(code);
    if (!row || row.usesLeft <= 0) return false;
    const taken = await run(sql`INSERT OR IGNORE INTO code_uses (code, user_id) VALUES (${code}, ${userId})`);
    if (n(taken.rowsAffected) !== 1) return false;
    const dec = await run(sql`UPDATE codes SET uses_left = uses_left - 1 WHERE code = ${code} AND uses_left > 0`);
    if (n(dec.rowsAffected) !== 1) {
      await run(sql`DELETE FROM code_uses WHERE code = ${code} AND user_id = ${userId}`);
      return false;
    }
    return true;
  },

  // ---------------------------------------------------------- sudos / warnings
  async listSudos() {
    const rows = await all(sql`SELECT * FROM sudos ORDER BY user_id`);
    return rows.map((r) => ({
      userId: n(r.user_id), moderate: b(r.moderate), spawn: b(r.spawn_flag),
      chars: b(r.chars), economy: b(r.economy),
    }));
  },
  async getSudo(userId) {
    const row = await first(sql`SELECT * FROM sudos WHERE user_id = ${userId}`);
    if (!row) return null;
    return {
      userId: n(row.user_id), moderate: b(row.moderate), spawn: b(row.spawn_flag),
      chars: b(row.chars), economy: b(row.economy),
    };
  },
  async putSudo(sudo) {
    await run(sql`
      INSERT INTO sudos (user_id, moderate, spawn_flag, chars, economy)
      VALUES (${sudo.userId}, ${sudo.moderate ? 1 : 0}, ${sudo.spawn ? 1 : 0},
        ${sudo.chars ? 1 : 0}, ${sudo.economy ? 1 : 0})
      ON CONFLICT(user_id) DO UPDATE SET moderate = excluded.moderate,
        spawn_flag = excluded.spawn_flag, chars = excluded.chars, economy = excluded.economy`);
  },
  async deleteSudo(userId) {
    await run(sql`DELETE FROM sudos WHERE user_id = ${userId}`);
  },
  async addWarning(w) {
    const res = await run(sql`
      INSERT INTO warnings (chat_id, user_id, reason, at)
      VALUES (${w.chatId}, ${w.userId}, ${w.reason}, ${w.at})`);
    const row = await first(sql`SELECT * FROM warnings WHERE id = ${n(res.lastInsertRowid)}`);
    return {
      id: n(row?.id), chatId: n(row?.chat_id), userId: n(row?.user_id),
      reason: s(row?.reason), at: n(row?.at),
    };
  },
  async warningsFor(chatId, userId) {
    const rows = await all(sql`SELECT * FROM warnings WHERE chat_id = ${chatId} AND user_id = ${userId} ORDER BY at`);
    return rows.map((r) => ({ id: n(r.id), chatId: n(r.chat_id), userId: n(r.user_id), reason: s(r.reason), at: n(r.at) }));
  },
  async clearWarnings(chatId, userId) {
    await run(sql`DELETE FROM warnings WHERE chat_id = ${chatId} AND user_id = ${userId}`);
  },

  // ---------------------------------------------------------- achievements
  async grantAchievement(userId, key, at) {
    const res = await run(sql`INSERT OR IGNORE INTO achievements (user_id, key, at) VALUES (${userId}, ${key}, ${at})`);
    return n(res.rowsAffected) === 1;
  },
  async achievementsOf(userId) {
    const rows = await all(sql`SELECT key FROM achievements WHERE user_id = ${userId} ORDER BY at`);
    return rows.map((r) => s(r.key));
  },

  // ---------------------------------------------------------- quizzes / payments
  async addQuiz(q) {
    await run(sql`
      INSERT OR REPLACE INTO quizzes (poll_id, user_id, correct_index, reward, claimed)
      VALUES (${q.pollId}, ${q.userId}, ${q.correctIndex}, ${q.reward}, ${q.claimed ? 1 : 0})`);
  },
  async getQuiz(pollId) {
    const row = await first(sql`SELECT * FROM quizzes WHERE poll_id = ${pollId}`);
    if (!row) return null;
    return { pollId, userId: n(row.user_id), correctIndex: n(row.correct_index), reward: n(row.reward), claimed: b(row.claimed) };
  },
  async patchQuiz(pollId, patch) {
    const current = await this.getQuiz(pollId);
    if (!current) return;
    const next = { ...current, ...patch };
    await run(sql`
      UPDATE quizzes SET user_id = ${next.userId}, correct_index = ${next.correctIndex},
        reward = ${next.reward}, claimed = ${next.claimed ? 1 : 0} WHERE poll_id = ${pollId}`);
  },
  async addPayment(p) {
    const res = await run(sql`
      INSERT OR IGNORE INTO payments (charge_id, user_id, payload, amount, at, refunded)
      VALUES (${p.chargeId}, ${p.userId}, ${p.payload}, ${p.amount}, ${p.at}, ${p.refunded ? 1 : 0})`);
    return n(res.rowsAffected) === 1;
  },
  async getPayment(chargeId) {
    const row = await first(sql`SELECT * FROM payments WHERE charge_id = ${chargeId}`);
    if (!row) return null;
    return {
      chargeId, userId: n(row.user_id), payload: s(row.payload), amount: n(row.amount),
      at: n(row.at), refunded: b(row.refunded),
    };
  },
  async patchPayment(chargeId, patch) {
    const current = await this.getPayment(chargeId);
    if (!current) return;
    const next = { ...current, ...patch };
    await run(sql`
      UPDATE payments SET user_id = ${next.userId}, payload = ${next.payload},
        amount = ${next.amount}, at = ${next.at}, refunded = ${next.refunded ? 1 : 0}
      WHERE charge_id = ${chargeId}`);
  },

  // ---------------------------------------------------------- wishlist
  async addWishlist(userId, characterId) {
    await run(sql`INSERT OR IGNORE INTO wishlist (user_id, character_id) VALUES (${userId}, ${characterId})`);
  },
  async removeWishlist(userId, characterId) {
    await run(sql`DELETE FROM wishlist WHERE user_id = ${userId} AND character_id = ${characterId}`);
  },
  async wishlistOf(userId) {
    const rows = await all(sql`SELECT character_id FROM wishlist WHERE user_id = ${userId}`);
    return rows.map((r) => n(r.character_id));
  },

  // ---------------------------------------------------------- trades
  async addTrade(t) {
    const res = await run(sql`
      INSERT INTO trades (from_user, to_user, from_card, to_card, status, created_at, expires_at)
      VALUES (${t.fromUser}, ${t.toUser}, ${t.fromCard}, ${t.toCard}, ${t.status}, ${t.createdAt}, ${t.expiresAt})`);
    return this.getTrade(n(res.lastInsertRowid));
  },
  async getTrade(id) {
    const row = await first(sql`SELECT * FROM trades WHERE id = ${id}`);
    return row ? toTrade(row) : null;
  },
  async patchTrade(id, patch) {
    const current = await this.getTrade(id);
    if (!current) return null;
    const next = { ...current, ...patch };
    await run(sql`
      UPDATE trades SET from_user = ${next.fromUser}, to_user = ${next.toUser},
        from_card = ${next.fromCard}, to_card = ${next.toCard}, status = ${next.status},
        created_at = ${next.createdAt}, expires_at = ${next.expiresAt} WHERE id = ${id}`);
    return this.getTrade(id);
  },

  // ---------------------------------------------------------- FSM states
  async getState(userId, chatId) {
    const row = await first(sql`SELECT * FROM user_states WHERE user_id = ${userId} AND chat_id = ${chatId}`);
    if (!row) return null;
    return {
      userId: n(row.user_id), chatId: n(row.chat_id), action: s(row.action),
      data: s(row.data), expiresAt: n(row.expires_at),
    };
  },
  async setState(state) {
    await run(sql`
      INSERT INTO user_states (user_id, chat_id, action, data, expires_at)
      VALUES (${state.userId}, ${state.chatId}, ${state.action}, ${state.data}, ${state.expiresAt})
      ON CONFLICT(user_id, chat_id) DO UPDATE SET action = excluded.action,
        data = excluded.data, expires_at = excluded.expires_at`);
  },
  async deleteState(userId, chatId) {
    await run(sql`DELETE FROM user_states WHERE user_id = ${userId} AND chat_id = ${chatId}`);
  },
  async purgeStaleStates(now) {
    await run(sql`DELETE FROM user_states WHERE expires_at <= ${now}`);
    await run(sql`DELETE FROM processed_updates WHERE at < ${now - 7 * 24 * 3600}`);
  },

  // ---------------------------------------------------------- owner export
  async exportAll() {
    const dump = async (q) => (await all(q)).map((r) => ({ ...r }));
    return {
      exportedAt: new Date().toISOString(),
      bot: 'Summon Bot (Telegram Serverless)',
      users: await dump(sql`SELECT * FROM users`),
      groups: await dump(sql`SELECT * FROM groups`),
      characters: await dump(sql`SELECT * FROM characters`),
      cards: await dump(sql`SELECT * FROM cards`),
      listings: await dump(sql`SELECT * FROM listings`),
      auctions: await dump(sql`SELECT * FROM auctions`),
      codes: await dump(sql`SELECT * FROM codes`),
      sudos: await dump(sql`SELECT * FROM sudos`),
      payments: await dump(sql`SELECT * FROM payments`),
      trades: await dump(sql`SELECT * FROM trades`),
    };
  },
};
