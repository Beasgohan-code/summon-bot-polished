-- Fiona waifu — initial D1 schema (SQLite dialect).
-- Apply: wrangler d1 migrations apply fiona-waifu --remote

CREATE TABLE IF NOT EXISTS processed_updates (
  update_id INTEGER PRIMARY KEY,
  at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS meta (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY,
  username TEXT,
  first_name TEXT NOT NULL DEFAULT '',
  balance INTEGER NOT NULL DEFAULT 0,
  premium_until INTEGER NOT NULL DEFAULT 0,
  premium_tier TEXT NOT NULL DEFAULT '',
  streak INTEGER NOT NULL DEFAULT 0,
  best_streak INTEGER NOT NULL DEFAULT 0,
  last_daily INTEGER NOT NULL DEFAULT 0,
  last_spin INTEGER NOT NULL DEFAULT 0,
  claims INTEGER NOT NULL DEFAULT 0,
  fav_card_id INTEGER,
  hmode TEXT NOT NULL DEFAULT 'all',
  banned INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL DEFAULT 0,
  last_seen INTEGER NOT NULL DEFAULT 0,
  quest_day TEXT NOT NULL DEFAULT '',
  quest_catch INTEGER NOT NULL DEFAULT 0,
  quest_msgs INTEGER NOT NULL DEFAULT 0,
  quest_catch_claimed INTEGER NOT NULL DEFAULT 0,
  quest_msgs_claimed INTEGER NOT NULL DEFAULT 0,
  quest_daily_claimed INTEGER NOT NULL DEFAULT 0,
  last_hclaim INTEGER NOT NULL DEFAULT 0,
  market_deals INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS idx_users_balance ON users(balance DESC);
CREATE INDEX IF NOT EXISTS idx_users_claims ON users(claims DESC);

CREATE TABLE IF NOT EXISTS groups (
  chat_id INTEGER PRIMARY KEY,
  title TEXT NOT NULL DEFAULT '',
  spawn_every INTEGER NOT NULL DEFAULT 100,
  msg_count INTEGER NOT NULL DEFAULT 0,
  enabled INTEGER NOT NULL DEFAULT 1,
  welcome TEXT NOT NULL DEFAULT '',
  warn_limit INTEGER NOT NULL DEFAULT 3,
  spawn_seconds INTEGER NOT NULL DEFAULT 120,
  locked INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS group_members (
  chat_id INTEGER NOT NULL,
  user_id INTEGER NOT NULL,
  username TEXT,
  first_name TEXT NOT NULL DEFAULT '',
  last_seen INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (chat_id, user_id)
);

CREATE TABLE IF NOT EXISTS characters (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  name_key TEXT NOT NULL UNIQUE,
  series TEXT NOT NULL DEFAULT '',
  rarity TEXT NOT NULL,
  photo TEXT,
  catch_count INTEGER NOT NULL DEFAULT 0,
  art TEXT NOT NULL DEFAULT '✨'
);
CREATE INDEX IF NOT EXISTS idx_characters_rarity ON characters(rarity);
CREATE INDEX IF NOT EXISTS idx_characters_series ON characters(series);

CREATE TABLE IF NOT EXISTS cards (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL,
  character_id INTEGER NOT NULL REFERENCES characters(id) ON DELETE CASCADE,
  source TEXT NOT NULL DEFAULT '',
  locked INTEGER NOT NULL DEFAULT 0,
  obtained_at INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS idx_cards_user ON cards(user_id);
CREATE INDEX IF NOT EXISTS idx_cards_character ON cards(character_id);

CREATE TABLE IF NOT EXISTS spawns (
  chat_id INTEGER PRIMARY KEY,
  character_id INTEGER NOT NULL,
  message_id INTEGER NOT NULL DEFAULT 0,
  expires_at INTEGER NOT NULL,
  hint_used INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS rarity_weights (
  chat_id INTEGER NOT NULL DEFAULT 0,
  rarity TEXT NOT NULL,
  weight INTEGER NOT NULL,
  PRIMARY KEY (chat_id, rarity)
);

CREATE TABLE IF NOT EXISTS listings (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  seller_id INTEGER NOT NULL,
  card_id INTEGER NOT NULL UNIQUE,
  price INTEGER NOT NULL,
  created_at INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS auctions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  seller_id INTEGER NOT NULL,
  card_id INTEGER NOT NULL UNIQUE,
  start_price INTEGER NOT NULL,
  current_bid INTEGER NOT NULL DEFAULT 0,
  bidder_id INTEGER,
  ends_at INTEGER NOT NULL,
  status TEXT NOT NULL DEFAULT 'open',
  created_at INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS idx_auctions_status_ends ON auctions(status, ends_at);

CREATE TABLE IF NOT EXISTS codes (
  code TEXT PRIMARY KEY,
  coins INTEGER NOT NULL DEFAULT 0,
  character_id INTEGER,
  uses_left INTEGER NOT NULL DEFAULT 1
);

CREATE TABLE IF NOT EXISTS code_uses (
  code TEXT NOT NULL,
  user_id INTEGER NOT NULL,
  PRIMARY KEY (code, user_id)
);

CREATE TABLE IF NOT EXISTS sudos (
  user_id INTEGER PRIMARY KEY,
  moderate INTEGER NOT NULL DEFAULT 1,
  spawn_flag INTEGER NOT NULL DEFAULT 1,
  chars INTEGER NOT NULL DEFAULT 0,
  economy INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS warnings (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  chat_id INTEGER NOT NULL,
  user_id INTEGER NOT NULL,
  reason TEXT NOT NULL DEFAULT '',
  at INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS idx_warnings ON warnings(chat_id, user_id);

CREATE TABLE IF NOT EXISTS achievements (
  user_id INTEGER NOT NULL,
  key TEXT NOT NULL,
  at INTEGER NOT NULL,
  PRIMARY KEY (user_id, key)
);

CREATE TABLE IF NOT EXISTS quizzes (
  poll_id TEXT PRIMARY KEY,
  user_id INTEGER NOT NULL,
  correct_index INTEGER NOT NULL,
  reward INTEGER NOT NULL DEFAULT 0,
  claimed INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS payments (
  charge_id TEXT PRIMARY KEY,
  user_id INTEGER NOT NULL,
  payload TEXT NOT NULL DEFAULT '',
  amount INTEGER NOT NULL DEFAULT 0,
  at INTEGER NOT NULL DEFAULT 0,
  refunded INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS wishlist (
  user_id INTEGER NOT NULL,
  character_id INTEGER NOT NULL,
  PRIMARY KEY (user_id, character_id)
);

CREATE TABLE IF NOT EXISTS trades (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  from_user INTEGER NOT NULL,
  to_user INTEGER NOT NULL,
  from_card INTEGER NOT NULL,
  to_card INTEGER NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending',
  created_at INTEGER NOT NULL DEFAULT 0,
  expires_at INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS user_states (
  user_id INTEGER NOT NULL,
  chat_id INTEGER NOT NULL,
  action TEXT NOT NULL,
  data TEXT NOT NULL DEFAULT '',
  expires_at INTEGER NOT NULL,
  PRIMARY KEY (user_id, chat_id)
);
