// Stub for the `sdk/db` submodule backed by a real in-memory SQLite database.
// It lets the ported WordSeek / fun / AI SQL run for real inside unit tests,
// so query shapes (named params, upserts, aggregations) are actually verified
// instead of being mocked away.
import { createRequire } from 'node:module';

// `node:sqlite` is loaded through createRequire so the test bundler never
// tries to resolve it as a browser/edge module.
const require = createRequire(import.meta.url);
const { DatabaseSync } = require('node:sqlite');

const DDL = [
  `CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY, value TEXT NOT NULL DEFAULT '')`,
  `CREATE TABLE IF NOT EXISTS processed_updates (update_id INTEGER PRIMARY KEY, at INTEGER NOT NULL)`,
  // Mirrors tgcloud/schema.js: the same columns, so the SQL in store.js and
  // services.js runs unchanged against this stub.
  `CREATE TABLE IF NOT EXISTS users (
     id INTEGER PRIMARY KEY, username TEXT, first_name TEXT NOT NULL DEFAULT '',
     balance INTEGER NOT NULL DEFAULT 0, premium_until INTEGER NOT NULL DEFAULT 0,
     premium_tier TEXT NOT NULL DEFAULT '', streak INTEGER NOT NULL DEFAULT 0,
     best_streak INTEGER NOT NULL DEFAULT 0, last_daily INTEGER NOT NULL DEFAULT 0,
     last_spin INTEGER NOT NULL DEFAULT 0, claims INTEGER NOT NULL DEFAULT 0,
     fav_card_id INTEGER, hmode TEXT NOT NULL DEFAULT 'all', banned INTEGER NOT NULL DEFAULT 0,
     created_at INTEGER NOT NULL DEFAULT 0, last_seen INTEGER NOT NULL DEFAULT 0,
     quest_day TEXT NOT NULL DEFAULT '', quest_catch INTEGER NOT NULL DEFAULT 0,
     quest_msgs INTEGER NOT NULL DEFAULT 0, quest_catch_claimed INTEGER NOT NULL DEFAULT 0,
     quest_msgs_claimed INTEGER NOT NULL DEFAULT 0, quest_daily_claimed INTEGER NOT NULL DEFAULT 0,
     last_hclaim INTEGER NOT NULL DEFAULT 0, market_deals INTEGER NOT NULL DEFAULT 0)`,
  `CREATE TABLE IF NOT EXISTS groups (
     chat_id INTEGER PRIMARY KEY, title TEXT, spawn_every INTEGER DEFAULT 0, msg_count INTEGER DEFAULT 0,
     enabled INTEGER DEFAULT 0, welcome TEXT, warn_limit INTEGER DEFAULT 0, spawn_seconds INTEGER DEFAULT 0,
     locked INTEGER DEFAULT 0)`,
  `CREATE TABLE IF NOT EXISTS group_members (
     chat_id INTEGER NOT NULL, user_id INTEGER NOT NULL, username TEXT, first_name TEXT,
     last_seen INTEGER DEFAULT 0, PRIMARY KEY (chat_id, user_id))`,
  `CREATE TABLE IF NOT EXISTS characters (
     id INTEGER PRIMARY KEY, name TEXT, name_key TEXT, series TEXT, rarity TEXT, photo TEXT,
     catch_count INTEGER DEFAULT 0, art TEXT)`,
  `CREATE TABLE IF NOT EXISTS cards (
     id INTEGER PRIMARY KEY, user_id INTEGER, character_id INTEGER, source TEXT,
     locked INTEGER DEFAULT 0, obtained_at INTEGER DEFAULT 0)`,
  `CREATE TABLE IF NOT EXISTS auctions (
     id INTEGER PRIMARY KEY, seller_id INTEGER, card_id INTEGER, start_price INTEGER,
     current_bid INTEGER, bidder_id INTEGER, ends_at INTEGER, status TEXT)`,
  `CREATE TABLE IF NOT EXISTS wordseek_games (
     chat_id INTEGER PRIMARY KEY, word TEXT NOT NULL, token TEXT NOT NULL, length INTEGER NOT NULL,
     level INTEGER NOT NULL DEFAULT 1, guesses TEXT NOT NULL DEFAULT '[]', hints TEXT NOT NULL DEFAULT '[]',
     status TEXT NOT NULL DEFAULT 'active', started_at INTEGER NOT NULL DEFAULT 0,
     last_activity INTEGER NOT NULL DEFAULT 0)`,
  `CREATE TABLE IF NOT EXISTS wordseek_scores (
     id INTEGER PRIMARY KEY AUTOINCREMENT, chat_id INTEGER NOT NULL, user_id INTEGER NOT NULL,
     name TEXT NOT NULL DEFAULT '', points INTEGER NOT NULL, length INTEGER NOT NULL, ts INTEGER NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS wordseek_history (
     chat_id INTEGER PRIMARY KEY, words TEXT NOT NULL DEFAULT '[]', updated_at INTEGER DEFAULT 0)`,
  `CREATE TABLE IF NOT EXISTS wordseek_suggestions (
     word TEXT PRIMARY KEY, length INTEGER NOT NULL, suggested_by INTEGER NOT NULL,
     status TEXT NOT NULL DEFAULT 'pending', created_at INTEGER DEFAULT 0,
     reviewed_by INTEGER DEFAULT 0, reviewed_at INTEGER DEFAULT 0)`,
  `CREATE TABLE IF NOT EXISTS fun_requests (
     token TEXT PRIMARY KEY, chat_id INTEGER NOT NULL, sender_id INTEGER NOT NULL,
     sender_name TEXT NOT NULL DEFAULT '', target_id INTEGER NOT NULL, target_name TEXT NOT NULL DEFAULT '',
     action TEXT NOT NULL, emoji TEXT NOT NULL DEFAULT '', request_text TEXT NOT NULL DEFAULT '',
     accepted_text TEXT NOT NULL DEFAULT '', message_id INTEGER NOT NULL DEFAULT 0,
     expires_at INTEGER NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS user_states (
     user_id INTEGER NOT NULL, chat_id INTEGER NOT NULL, action TEXT NOT NULL DEFAULT '',
     data TEXT NOT NULL DEFAULT '', expires_at INTEGER NOT NULL DEFAULT 0,
     PRIMARY KEY (user_id, chat_id))`,
  `CREATE TABLE IF NOT EXISTS sudos (
     user_id INTEGER PRIMARY KEY, moderate INTEGER DEFAULT 0, spawn_flag INTEGER DEFAULT 0,
     chars INTEGER DEFAULT 0, economy INTEGER DEFAULT 0)`,
  `CREATE TABLE IF NOT EXISTS ai_memory (
     user_id INTEGER PRIMARY KEY, messages TEXT NOT NULL DEFAULT '[]', updated_at INTEGER DEFAULT 0)`,
];

const sqlite = new DatabaseSync(':memory:');
for (const stmt of DDL) sqlite.exec(stmt);

export function sql(strings, ...values) {
  let text = '';
  const params = {};
  values.forEach((value, index) => {
    const chunk = strings[index];
    text += chunk;
    const name = `p${index}`;
    params[name] = value;
    text += `:${name}`;
  });
  text += strings[strings.length - 1] ?? '';
  return { __sql: true, text, params };
}

function normalize(query, params) {
  if (query && typeof query === 'object' && query.__sql) {
    const merged = { ...query.params };
    for (const [key, value] of Object.entries(params ?? {})) merged[String(key).replace(/^:/, '')] = value;
    return { text: query.text, params: merged };
  }
  const merged = {};
  for (const [key, value] of Object.entries(params ?? {})) merged[String(key).replace(/^:/, '')] = value;
  return { text: String(query), params: merged };
}

function run(statement, params = {}) {
  const result = Object.keys(params).length ? statement.run(params) : statement.run();
  return {
    rowsAffected: Number(result.changes ?? 0),
    lastInsertRowid: Number(result.lastInsertRowid ?? 0),
    rows: [],
  };
}

// ---------------------------------------------------------------------------
// Schema DSL (mirrors the documented `sdk/db` surface used by tgcloud/schema.js)
// ---------------------------------------------------------------------------

function column(kind, name, opts = {}) {
  const col = {
    __column: true,
    kind,
    name,
    mode: opts.mode,
    notNull: false,
    primary: false,
    unique: false,
    defaultValue: undefined,
  };
  const chain = () => col;
  col.primaryKey = (o = {}) => { col.primary = true; col.autoIncrement = Boolean(o.autoIncrement); return chain(); };
  col.notNull = () => { col.notNull = true; return chain(); };
  col.unique = () => { col.unique = true; return chain(); };
  col.default = (value) => { col.defaultValue = value; return chain(); };
  col.references = () => { throw new Error('Foreign keys are not supported on Telegram Serverless.'); };
  col.constraint = () => chain();
  col.generatedAlwaysAs = () => chain();
  col.deprecated = () => chain();
  return col;
}

export const integer = (name, opts) => column('integer', name, opts);
export const text = (name, opts) => column('text', name, opts);
export const real = (name, opts) => column('real', name, opts);
export const float = real;
export const numeric = (name, opts) => column('numeric', name, opts);
export const blob = (name, opts) => column('blob', name, opts);
export const boolean = (name) => column('integer', name, { mode: 'boolean' });
export const json = (name) => column('text', name, { mode: 'json' });

export const primaryKey = (opts = {}) => ({ __primaryKey: true, columns: opts.columns ?? [] });
export const unique = (name) => ({ __unique: true, name, columns: [] });
export const uniqueIndex = unique;
export const check = (name, expr) => ({ __check: true, name, expr });
export const index = (name) => {
  const entry = { __index: true, name, columns: [], where: null };
  entry.on = (...cols) => { entry.columns = cols; return entry; };
  entry.where = (expr) => { entry.where = expr; return entry; };
  return entry;
};

/**
 * Declares a table. The columns object maps JS keys to column builders; the
 * optional third argument is the callback form for table-level constraints
 * and indexes (`(t) => ({ pk: primaryKey({ columns: [t.a, t.b] }) })`).
 */
export function table(name, columns = {}, constraints) {
  const t = {};
  for (const [key, value] of Object.entries(columns)) {
    t[key] = value && value.__column ? { ...value, key } : value;
  }
  const tableDef = {
    __table: true,
    name,
    columns: t,
    constraints: {},
  };
  if (typeof constraints === 'function') {
    const extras = constraints(t) ?? {};
    for (const [key, value] of Object.entries(extras)) tableDef.constraints[key] = value;
  }
  tableDef.$infer = tableDef;
  return tableDef;
}

export const select = () => { throw new Error('The query builder is not implemented in the test stub.'); };
export const eq = () => { throw new Error('The query builder is not implemented in the test stub.'); };
export const and = () => { throw new Error('The query builder is not implemented in the test stub.'); };
export const or = () => { throw new Error('The query builder is not implemented in the test stub.'); };
export const asc = () => { throw new Error('The query builder is not implemented in the test stub.'); };
export const desc = () => { throw new Error('The query builder is not implemented in the test stub.'); };

const db = {
  table,
  integer,
  text,
  real,
  float,
  numeric,
  blob,
  boolean,
  json,
  primaryKey,
  unique,
  uniqueIndex,
  check,
  index,
  sql,
  async get(query, params) {
    const { text, params: bound } = normalize(query, params);
    const rows = sqlite.prepare(text).all(bound);
    return rows.length ? { ...rows[0] } : null;
  },
  async all(query, params) {
    const { text, params: bound } = normalize(query, params);
    return sqlite.prepare(text).all(bound).map((row) => ({ ...row }));
  },
  async run(query, params) {
    const { text, params: bound } = normalize(query, params);
    return run(sqlite.prepare(text), bound);
  },
  async values(query, params) {
    const { text, params: bound } = normalize(query, params);
    return sqlite.prepare(text).all(bound).map((row) => Object.values(row));
  },
  /** Test helper: wipe every table between cases. */
  async reset() {
    for (const table of ['processed_updates', 'meta', 'users', 'groups', 'group_members', 'characters', 'cards', 'auctions', 'sudos', 'user_states',
      'wordseek_games', 'wordseek_scores', 'wordseek_history', 'wordseek_suggestions',
      'fun_requests', 'ai_memory']) {
      sqlite.exec(`DELETE FROM ${table}`);
    }
  },
};

export default db;
