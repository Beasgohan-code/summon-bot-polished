// WordSeek — direct port of Fiona / Waifu's group word-guessing puzzle
// (`unit/word_game_logic.py` + `plugins/wordseek`). Pure mechanics live here;
// the SQLite-backed halves (games, scores, history, suggestions) sit at the
// bottom and are used by the router/callback handlers.
import db, { sql } from 'sdk/db';

export const WORDSEEK_MAX_GUESSES = 30;
export const WORDSEEK_MAX_RECENT = 12;
export const WORDSEEK_IDLE_SECONDS = 60 * 60; // a puzzle expires after an hour idle
export const WORDSEEK_SUGGESTION_COOLDOWN = 60 * 60;
export const WORDSEEK_PERIODS = ['today', 'week', 'month', 'year', 'all'];
export const WORDSEEK_LENGTHS = [4, 5, 6];

// Curated common-word answer pools; each level has its own length-specific set.
const WORDSEEK_ANSWER_BANKS = {
  4: {
    1: 'able bake ball bear blue book cake calm care city dark easy farm fast fish game gold good hand hope lake life love moon open rain road sing snow star tree warm wind work'.split(' '),
    2: 'arch aunt bark beam bias bind bolt bulk card cave claw code coil crew curb dawn dive echo envy fame feat flax ford fuel gaze gift grit hail halo harp helm hide hive idle item jade jazz jury keen lace lava lean lime link loom luck main maze melt memo menu mild mint mode neon nook oath omen oval peer pine plan poet poem quit quiz reed reef rice ride rift robe ruby sage sail sake scar silk site size slim soil solo sour swan tide toil tour twin unit veer vibe wave wool xray yarn yawn zeal zest'.split(' '),
    3: 'abet amid apex atom axel bail bane barb bide blip brim bunk bust cede chap chic coup cram daft deem deft dire dupe ebon ecru ergo fete fief flit flux fray gaff gait gape gist glib gnar hilt hulk idly jape jeer jibe jinx lilt lode loft lurk meek molt myth nape pith quip ruse shiv slew snub thud verb wilt wisp yoke'.split(' '),
  },
  5: {
    1: 'apple beach bread chair dance dream earth faith field fruit ghost honey light music ocean plant quiet river smile story tiger water world zebra house night train stone cloud'.split(' '),
    2: 'amber angle badge bloom brave brick cabin cedar charm craft crown eager flame gleam grace jewel lunar maple noble orbit pearl prism steam swift toast alert cider cliff crisp eagle flare frost globe grain honor ivory laser lemon medal novel olive piano quest range royal scale shine solar spice trace unity vivid wedge youth'.split(' '),
    3: 'abyss adept agile amble anvil beret cairn coral delve elude fable fjord glyph havoc infer jolly knack lucid mirth oasis plaid quirk reign scion thorn viper waltz xenon brisk clout decry dirge dunce epoch frail frond gauze glean hunch idler jaunt knoll loamy niche opine pious quail snare venue weary weird yodel zesty adage bayou cower drape'.split(' '),
  },
  6: {
    1: 'animal bright castle coffee dragon flower forest garden island monkey orange planet rocket silver summer winter market yellow school family friend people letter minute travel beauty window rabbit number purple walnut'.split(' '),
    2: 'admire anchor breeze camera candle canvas circle copper danger desert engine fabric galaxy ginger helmet jungle kitten legend marble mirror nature palace pirate puzzle ribbon secret sunset temple tunnel velvet voyage willow wisdom'.split(' '),
    3: 'abrupt abound ascent beacon cipher cosmic decree dismal elixir famine frugal garnet hazard impact jagged kindle lavish mosaic nectar ornate quarry robust serene timber unique warden zephyr zodiac quaint reform thrive'.split(' '),
  },
};

const WORDSEEK_EXTRA_GUESSES = {
  4: 'area away back come down four last near note time into just know make play side yard zero zone'.split(' '),
  5: 'about after again alarm basic began begin below carry could every first found great group large learn maybe money other place point right small sound still think three today under using value while which'.split(' '),
  6: 'almost always answer around better change child create energy health little mother should social though'.split(' '),
};

// The offline dictionary: Fiona falls back to exactly this set when the
// optional `english-words` package is unavailable (tgcloud has no packages).
export const WORDSEEK_VALID_GUESSES = {
  4: new Set(Object.values(WORDSEEK_ANSWER_BANKS[4]).flat().concat(WORDSEEK_EXTRA_GUESSES[4])),
  5: new Set(Object.values(WORDSEEK_ANSWER_BANKS[5]).flat().concat(WORDSEEK_EXTRA_GUESSES[5])),
  6: new Set(Object.values(WORDSEEK_ANSWER_BANKS[6]).flat().concat(WORDSEEK_EXTRA_GUESSES[6])),
};

export function normalizeGuess(value) {
  return String(value ?? '').normalize('NFKC').toLowerCase().replace(/[^a-z0-9]/g, '');
}

/** Advance group puzzles from easy to hard after 3 and 7 solves. */
export function wordseekLevel(wins) {
  const w = Math.max(0, Math.floor(Number(wins) || 0));
  return w < 3 ? 1 : w < 7 ? 2 : 3;
}

/** Choose an answer while avoiding recent words and including reviewed additions. */
export function wordseekAnswer(length, level, recent = [], extraWords = [], rng = Math.random) {
  const len = Math.floor(Number(length));
  const lvl = Math.floor(Number(level));
  const bank = WORDSEEK_ANSWER_BANKS[len]?.[lvl];
  if (!bank) throw new Error('WordSeek supports 4-, 5-, and 6-letter levels 1–3');
  const additions = (extraWords ?? [])
    .map((w) => String(w ?? '').trim().toLowerCase())
    .filter((w) => w.length === len && /^[a-z]+$/.test(w));
  const candidates = [...new Set([...bank, ...additions])];
  const recentWords = new Set((recent ?? []).map((w) => String(w).toLowerCase()));
  const available = candidates.filter((w) => !recentWords.has(w));
  const pool = available.length ? available : candidates;
  return pool[Math.floor(rng() * pool.length)];
}

/** Accept an ASCII dictionary word of the selected length. */
export function isWordseekGuess(word, length) {
  const len = Math.floor(Number(length));
  const w = String(word ?? '');
  if (!WORDSEEK_VALID_GUESSES[len]) return false;
  if (w.length !== len || !/^[A-Za-z]+$/.test(w)) return false;
  return WORDSEEK_VALID_GUESSES[len].has(w.toLowerCase());
}

/** Duplicate-safe correct/present/absent letter feedback. */
export function wordseekFeedback(guess, target) {
  const g = String(guess).toLowerCase();
  const t = String(target).toLowerCase();
  if (g.length !== t.length) throw new Error('guess and target must have the same length');
  const remaining = {};
  for (const ch of t) remaining[ch] = (remaining[ch] ?? 0) + 1;
  const result = new Array(g.length).fill(null);
  for (let i = 0; i < g.length; i += 1) {
    if (g[i] === t[i]) { result[i] = 'correct'; remaining[g[i]] -= 1; }
  }
  for (let i = 0; i < g.length; i += 1) {
    if (result[i] !== null) continue;
    if ((remaining[g[i]] ?? 0) > 0) { result[i] = 'present'; remaining[g[i]] -= 1; } else { result[i] = 'absent'; }
  }
  return result;
}

/** Score fast solves higher and charge five points for each hint. */
export function wordseekPoints(guessesUsed, hintsUsed) {
  return Math.max(1, 30 - Math.max(0, Math.floor(Number(guessesUsed) || 0)) - (Math.max(0, Math.floor(Number(hintsUsed) || 0)) * 5));
}

export function periodCutoff(period, nowSec) {
  const now = nowSec ?? Math.floor(Date.now() / 1000);
  if (period === 'today') {
    const d = new Date(now * 1000);
    return Math.floor(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()) / 1000);
  }
  const durations = { week: 7 * 86400, month: 30 * 86400, year: 365 * 86400 };
  if (period in durations) return now - durations[period];
  return null;
}

// ------------------------------------------------------------------ SQLite
const n = (v) => Number(v ?? 0) || 0;
const s = (v) => (v == null ? '' : String(v));

function parseJson(raw, fallback) {
  try { return JSON.parse(s(raw)) || fallback; } catch { return fallback; }
}

export const wordseekStore = {
  // ------------------------------------------------------------- active game
  async getGame(chatId) {
    const row = await db.get(sql`SELECT * FROM wordseek_games WHERE chat_id = ${chatId}`);
    if (!row) return null;
    return {
      chatId: n(row.chat_id),
      word: s(row.word),
      token: s(row.token),
      length: n(row.length),
      level: n(row.level),
      guesses: parseJson(row.guesses, []),
      hints: parseJson(row.hints, []),
      status: s(row.status) || 'active',
      startedAt: n(row.started_at),
      lastActivity: n(row.last_activity),
    };
  },
  async putGame(game) {
    await db.run(sql`
      INSERT INTO wordseek_games (chat_id, word, token, length, level, guesses, hints, status, started_at, last_activity)
      VALUES (${game.chatId}, ${game.word}, ${game.token}, ${game.length}, ${game.level},
        ${JSON.stringify(game.guesses)}, ${JSON.stringify(game.hints)}, ${game.status},
        ${game.startedAt}, ${game.lastActivity})
      ON CONFLICT(chat_id) DO UPDATE SET word = excluded.word, token = excluded.token,
        length = excluded.length, level = excluded.level, guesses = excluded.guesses,
        hints = excluded.hints, status = excluded.status, started_at = excluded.started_at,
        last_activity = excluded.last_activity`);
  },
  async deleteGame(chatId) {
    await db.run(sql`DELETE FROM wordseek_games WHERE chat_id = ${chatId}`);
  },
  async activeGame(chatId, nowSec) {
    const game = await this.getGame(chatId);
    if (!game || game.status !== 'active') return game;
    if (nowSec - game.lastActivity >= WORDSEEK_IDLE_SECONDS) {
      await this.deleteGame(chatId);
      return null;
    }
    return game;
  },

  // ----------------------------------------------------------------- scores
  async recordScore({ chatId, userId, name, points, length, ts }) {
    const score = Math.max(0, Math.floor(Number(points) || 0));
    if (score === 0) return;
    await db.run(sql`
      INSERT INTO wordseek_scores (chat_id, user_id, name, points, length, ts)
      VALUES (${chatId}, ${userId}, ${String(name || 'Player').slice(0, 48)}, ${score}, ${length}, ${ts})`);
  },
  async leaderboard({ chatId, period = 'all', scope = 'chat', length = null, limit = 10, nowSec }) {
    const lim = Math.max(1, Math.min(50, Math.floor(Number(limit) || 10)));
    const conds = [];
    const params = {};
    if (scope === 'chat') { conds.push('chat_id = :chatId'); params[':chatId'] = chatId; }
    if (length != null) { conds.push('length = :length'); params[':length'] = Number(length); }
    const cutoff = periodCutoff(period, nowSec);
    if (cutoff != null) { conds.push('ts >= :cutoff'); params[':cutoff'] = cutoff; }
    const where = conds.length ? `WHERE ${conds.join(' AND ')}` : '';
    const rows = await db.all(
      `SELECT user_id, name, SUM(points) AS points FROM wordseek_scores ${where}
       GROUP BY user_id ORDER BY points DESC, name ASC LIMIT ${lim}`, params,
    );
    return rows.map((r) => ({ userId: n(r.user_id), name: s(r.name) || 'Player', points: n(r.points) }));
  },
  async userStats({ chatId, userId, length = null }) {
    const conds = ['chat_id = :chatId', 'user_id = :userId'];
    const params = { ':chatId': chatId, ':userId': userId };
    if (length != null) { conds.push('length = :length'); params[':length'] = Number(length); }
    const row = await db.get(
      `SELECT SUM(points) AS points, COUNT(*) AS solves, AVG(points) AS average, MAX(points) AS best
       FROM wordseek_scores WHERE ${conds.join(' AND ')}`, params,
    );
    const solves = n(row?.solves);
    return {
      points: n(row?.points), solves,
      average: solves ? Number(row?.average) || 0 : 0,
      best: n(row?.best),
    };
  },

  // --------------------------------------------------------------- history
  async getHistory(chatId) {
    const row = await db.get(sql`SELECT words FROM wordseek_history WHERE chat_id = ${chatId}`);
    return row ? parseJson(row.words, []) : [];
  },
  async addHistory(chatId, word, nowSec) {
    const words = (await this.getHistory(chatId));
    words.push(String(word).toLowerCase());
    const trimmed = words.slice(-WORDSEEK_MAX_RECENT);
    await db.run(sql`
      INSERT INTO wordseek_history (chat_id, words, updated_at) VALUES (${chatId}, ${JSON.stringify(trimmed)}, ${nowSec})
      ON CONFLICT(chat_id) DO UPDATE SET words = excluded.words, updated_at = excluded.updated_at`);
  },

  // ----------------------------------------------------------- suggestions
  normalizeSuggestion(word) {
    const normalized = String(word ?? '').trim().toLowerCase();
    if (!/^[a-z]{4,6}$/.test(normalized)) throw new Error('suggestion must be a 4–6 letter ASCII word');
    return normalized;
  },
  async submitSuggestion({ word, userId, nowSec }) {
    const normalized = this.normalizeSuggestion(word);
    const existing = await db.get(sql`SELECT status FROM wordseek_suggestions WHERE word = ${normalized}`);
    if (existing) return { created: false, status: s(existing.status) || 'unknown' };
    await db.run(sql`
      INSERT INTO wordseek_suggestions (word, length, suggested_by, status, created_at)
      VALUES (${normalized}, ${normalized.length}, ${userId}, 'pending', ${nowSec})`);
    return { created: true, status: 'pending' };
  },
  async pendingSuggestions(limit = 10) {
    const lim = Math.max(1, Math.min(25, Math.floor(Number(limit) || 10)));
    const rows = await db.all(sql`
      SELECT word, length, suggested_by, created_at FROM wordseek_suggestions
      WHERE status = 'pending' ORDER BY created_at ASC LIMIT ${lim}`);
    return rows.map((r) => ({
      word: s(r.word), length: n(r.length), suggestedBy: n(r.suggested_by), createdAt: n(r.created_at),
    }));
  },
  async reviewSuggestion({ word, status, reviewedBy, nowSec }) {
    const normalized = this.normalizeSuggestion(word);
    const target = status === 'approved' || status === 'rejected' ? status : null;
    if (!target) throw new Error('status must be approved or rejected');
    const res = await db.run(sql`
      UPDATE wordseek_suggestions SET status = ${target}, reviewed_by = ${reviewedBy}, reviewed_at = ${nowSec}
      WHERE word = ${normalized} AND status = 'pending'`);
    return n(res.rowsAffected) === 1;
  },
  async approvedWords(length) {
    const len = Math.floor(Number(length));
    if (!WORDSEEK_LENGTHS.includes(len)) throw new Error('WordSeek supports 4-, 5-, and 6-letter suggestions');
    const rows = await db.all(sql`
      SELECT word FROM wordseek_suggestions WHERE status = 'approved' AND length = ${len}
      ORDER BY created_at DESC LIMIT 1000`);
    return [...new Set(rows.map((r) => s(r.word).toLowerCase())
      .filter((w) => w.length === len && /^[a-z]+$/.test(w)))];
  },

  // ------------------------------------------- per-chat difficulty progress
  async getProgress(chatId) {
    const raw = await db.get(sql`SELECT value FROM meta WHERE key = ${`wordseek:progress:${chatId}`}`);
    return raw ? parseJson(raw.value, { wins: 0, lastPlayed: 0 }) : { wins: 0, lastPlayed: 0 };
  },
  async setProgress(chatId, progress) {
    await db.run(sql`
      INSERT INTO meta (key, value) VALUES (${`wordseek:progress:${chatId}`}, ${JSON.stringify(progress)})
      ON CONFLICT(key) DO UPDATE SET value = excluded.value`);
  },
};
