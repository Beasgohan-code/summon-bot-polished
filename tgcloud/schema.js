// Summon Bot database schema (Telegram built-in SQLite).
// Deploy with `npx tgcloud push`, apply with `npx tgcloud migrate`.
// No foreign keys on Telegram Serverless — integrity is enforced in app code
// (tgcloud/lib/store.js + tgcloud/lib/services.js).
import { table, integer, text, primaryKey, index } from 'sdk/db';

export const processedUpdates = table('processed_updates', {
  updateId: integer('update_id').primaryKey(),
  at: integer('at').notNull(),
});

export const meta = table('meta', {
  key: text('key').primaryKey(),
  value: text('value').notNull(),
});

export const users = table('users', {
  id: integer('id').primaryKey(),
  username: text('username'),
  firstName: text('first_name').notNull().default(''),
  balance: integer('balance').notNull().default(0),
  premiumUntil: integer('premium_until').notNull().default(0),
  premiumTier: text('premium_tier').notNull().default(''),
  streak: integer('streak').notNull().default(0),
  bestStreak: integer('best_streak').notNull().default(0),
  lastDaily: integer('last_daily').notNull().default(0),
  lastSpin: integer('last_spin').notNull().default(0),
  claims: integer('claims').notNull().default(0),
  favCardId: integer('fav_card_id'),
  hmode: text('hmode').notNull().default('all'),
  banned: integer('banned').notNull().default(0),
  createdAt: integer('created_at').notNull().default(0),
  lastSeen: integer('last_seen').notNull().default(0),
  questDay: text('quest_day').notNull().default(''),
  questCatch: integer('quest_catch').notNull().default(0),
  questMsgs: integer('quest_msgs').notNull().default(0),
  questCatchClaimed: integer('quest_catch_claimed').notNull().default(0),
  questMsgsClaimed: integer('quest_msgs_claimed').notNull().default(0),
  questDailyClaimed: integer('quest_daily_claimed').notNull().default(0),
  lastHclaim: integer('last_hclaim').notNull().default(0),
  marketDeals: integer('market_deals').notNull().default(0),
}, (t) => ({
  idxBalance: index('idx_users_balance').on(t.balance),
  idxClaims: index('idx_users_claims').on(t.claims),
}));

export const groups = table('groups', {
  chatId: integer('chat_id').primaryKey(),
  title: text('title').notNull().default(''),
  spawnEvery: integer('spawn_every').notNull().default(100),
  msgCount: integer('msg_count').notNull().default(0),
  enabled: integer('enabled').notNull().default(1),
  welcome: text('welcome').notNull().default(''),
  warnLimit: integer('warn_limit').notNull().default(3),
  spawnSeconds: integer('spawn_seconds').notNull().default(120),
  locked: integer('locked').notNull().default(0),
});

export const groupMembers = table('group_members', {
  chatId: integer('chat_id').notNull(),
  userId: integer('user_id').notNull(),
  username: text('username'),
  firstName: text('first_name').notNull().default(''),
  lastSeen: integer('last_seen').notNull().default(0),
}, (t) => ({
  pk: primaryKey({ columns: [t.chatId, t.userId] }),
  idxChat: index('idx_group_members_chat').on(t.chatId),
}));

export const characters = table('characters', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  name: text('name').notNull(),
  nameKey: text('name_key').notNull().unique(),
  series: text('series').notNull().default(''),
  rarity: text('rarity').notNull(),
  photo: text('photo'),
  catchCount: integer('catch_count').notNull().default(0),
  art: text('art').notNull().default('✨'),
}, (t) => ({
  idxRarity: index('idx_characters_rarity').on(t.rarity),
  idxSeries: index('idx_characters_series').on(t.series),
}));

export const cards = table('cards', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  userId: integer('user_id').notNull(),
  characterId: integer('character_id').notNull(),
  source: text('source').notNull().default(''),
  locked: integer('locked').notNull().default(0),
  obtainedAt: integer('obtained_at').notNull().default(0),
}, (t) => ({
  idxUser: index('idx_cards_user').on(t.userId),
  idxCharacter: index('idx_cards_character').on(t.characterId),
}));

export const spawns = table('spawns', {
  chatId: integer('chat_id').primaryKey(),
  characterId: integer('character_id').notNull(),
  messageId: integer('message_id').notNull().default(0),
  expiresAt: integer('expires_at').notNull(),
  hintUsed: integer('hint_used').notNull().default(0),
});

export const rarityWeights = table('rarity_weights', {
  chatId: integer('chat_id').notNull().default(0),
  rarity: text('rarity').notNull(),
  weight: integer('weight').notNull(),
}, (t) => ({
  pk: primaryKey({ columns: [t.chatId, t.rarity] }),
}));

export const listings = table('listings', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  sellerId: integer('seller_id').notNull(),
  cardId: integer('card_id').notNull().unique(),
  price: integer('price').notNull(),
  createdAt: integer('created_at').notNull().default(0),
});

export const auctions = table('auctions', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  sellerId: integer('seller_id').notNull(),
  cardId: integer('card_id').notNull().unique(),
  startPrice: integer('start_price').notNull(),
  currentBid: integer('current_bid').notNull().default(0),
  bidderId: integer('bidder_id'),
  endsAt: integer('ends_at').notNull(),
  status: text('status').notNull().default('open'),
  createdAt: integer('created_at').notNull().default(0),
}, (t) => ({
  idxStatusEnds: index('idx_auctions_status_ends').on(t.status, t.endsAt),
}));

export const codes = table('codes', {
  code: text('code').primaryKey(),
  coins: integer('coins').notNull().default(0),
  characterId: integer('character_id'),
  usesLeft: integer('uses_left').notNull().default(1),
});

export const codeUses = table('code_uses', {
  code: text('code').notNull(),
  userId: integer('user_id').notNull(),
}, (t) => ({
  pk: primaryKey({ columns: [t.code, t.userId] }),
}));

export const sudos = table('sudos', {
  userId: integer('user_id').primaryKey(),
  moderate: integer('moderate').notNull().default(1),
  spawnFlag: integer('spawn_flag').notNull().default(1),
  chars: integer('chars').notNull().default(0),
  economy: integer('economy').notNull().default(0),
});

export const warnings = table('warnings', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  chatId: integer('chat_id').notNull(),
  userId: integer('user_id').notNull(),
  reason: text('reason').notNull().default(''),
  at: integer('at').notNull().default(0),
}, (t) => ({
  idxChatUser: index('idx_warnings').on(t.chatId, t.userId),
}));

export const achievements = table('achievements', {
  userId: integer('user_id').notNull(),
  key: text('key').notNull(),
  at: integer('at').notNull(),
}, (t) => ({
  pk: primaryKey({ columns: [t.userId, t.key] }),
}));

export const quizzes = table('quizzes', {
  pollId: text('poll_id').primaryKey(),
  userId: integer('user_id').notNull(),
  correctIndex: integer('correct_index').notNull(),
  reward: integer('reward').notNull().default(0),
  claimed: integer('claimed').notNull().default(0),
});

export const payments = table('payments', {
  chargeId: text('charge_id').primaryKey(),
  userId: integer('user_id').notNull(),
  payload: text('payload').notNull().default(''),
  amount: integer('amount').notNull().default(0),
  at: integer('at').notNull().default(0),
  refunded: integer('refunded').notNull().default(0),
});

export const wishlist = table('wishlist', {
  userId: integer('user_id').notNull(),
  characterId: integer('character_id').notNull(),
}, (t) => ({
  pk: primaryKey({ columns: [t.userId, t.characterId] }),
}));

export const trades = table('trades', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  fromUser: integer('from_user').notNull(),
  toUser: integer('to_user').notNull(),
  fromCard: integer('from_card').notNull(),
  toCard: integer('to_card').notNull(),
  status: text('status').notNull().default('pending'),
  createdAt: integer('created_at').notNull().default(0),
  expiresAt: integer('expires_at').notNull().default(0),
});

export const userStates = table('user_states', {
  userId: integer('user_id').notNull(),
  chatId: integer('chat_id').notNull(),
  action: text('action').notNull(),
  data: text('data').notNull().default(''),
  expiresAt: integer('expires_at').notNull(),
}, (t) => ({
  pk: primaryKey({ columns: [t.userId, t.chatId] }),
}));

// ---------------------------------------------------------------- Waifu plugins
// Ports of Fiona / Waifu's bundled feature plugins (WordSeek, fun reactions,
// social invitations, sticker tools, AI assistant memory).

export const wordseekGames = table('wordseek_games', {
  chatId: integer('chat_id').primaryKey(),
  word: text('word').notNull(),
  token: text('token').notNull(),
  length: integer('length').notNull(),
  level: integer('level').notNull().default(1),
  guesses: text('guesses').notNull().default('[]'),
  hints: text('hints').notNull().default('[]'),
  status: text('status').notNull().default('active'),
  startedAt: integer('started_at').notNull().default(0),
  lastActivity: integer('last_activity').notNull().default(0),
}, (t) => ({
  idxStatus: index('idx_wordseek_status').on(t.status, t.lastActivity),
})).deprecated('WordSeek removed');

export const wordseekScores = table('wordseek_scores', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  chatId: integer('chat_id').notNull(),
  userId: integer('user_id').notNull(),
  name: text('name').notNull().default(''),
  points: integer('points').notNull(),
  length: integer('length').notNull(),
  ts: integer('ts').notNull(),
}, (t) => ({
  idxChat: index('idx_wordseek_scores_chat').on(t.chatId, t.ts),
  idxUser: index('idx_wordseek_scores_user').on(t.chatId, t.userId),
})).deprecated('WordSeek removed');

export const wordseekHistory = table('wordseek_history', {
  chatId: integer('chat_id').primaryKey(),
  words: text('words').notNull().default('[]'),
  updatedAt: integer('updated_at').notNull().default(0),
}).deprecated('WordSeek removed');

export const wordseekSuggestions = table('wordseek_suggestions', {
  word: text('word').primaryKey(),
  length: integer('length').notNull(),
  suggestedBy: integer('suggested_by').notNull(),
  status: text('status').notNull().default('pending'),
  createdAt: integer('created_at').notNull().default(0),
  reviewedBy: integer('reviewed_by').notNull().default(0),
  reviewedAt: integer('reviewed_at').notNull().default(0),
}, (t) => ({
  idxStatus: index('idx_wordseek_sugg_status').on(t.status, t.createdAt),
})).deprecated('WordSeek removed');

export const funRequests = table('fun_requests', {
  token: text('token').primaryKey(),
  chatId: integer('chat_id').notNull(),
  senderId: integer('sender_id').notNull(),
  senderName: text('sender_name').notNull().default(''),
  targetId: integer('target_id').notNull(),
  targetName: text('target_name').notNull().default(''),
  action: text('action').notNull(),
  emoji: text('emoji').notNull().default(''),
  requestText: text('request_text').notNull().default(''),
  acceptedText: text('accepted_text').notNull().default(''),
  messageId: integer('message_id').notNull().default(0),
  expiresAt: integer('expires_at').notNull(),
}, (t) => ({
  idxExpires: index('idx_fun_requests_expires').on(t.expiresAt),
})).deprecated('fun features removed');

export const aiMemory = table('ai_memory', {
  userId: integer('user_id').primaryKey(),
  messages: text('messages').notNull().default('[]'),
  updatedAt: integer('updated_at').notNull().default(0),
}).deprecated('AI assistant removed');
