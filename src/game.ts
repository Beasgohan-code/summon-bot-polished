// Pure game rules for Fiona. No Telegram, no database, no I/O — everything
// here is deterministic and unit-tested.

export interface Rarity {
  key: string;
  label: string;
  emoji: string;
  price: number;
  weight: number;
  shop: boolean;
}

export const RARITIES: readonly Rarity[] = [
  { key: "common", label: "Common", emoji: "⚪", price: 15_000, weight: 46, shop: true },
  { key: "rare", label: "Rare", emoji: "🔵", price: 25_000, weight: 25, shop: true },
  { key: "special", label: "Special Edition", emoji: "💮", price: 50_000, weight: 12, shop: true },
  { key: "legendary", label: "Legendary", emoji: "⭐", price: 90_000, weight: 8, shop: true },
  { key: "mythic", label: "Mythic Edition", emoji: "🛸", price: 150_000, weight: 4, shop: true },
  { key: "valentine", label: "Valentine Edition", emoji: "💝", price: 250_000, weight: 1, shop: false },
  { key: "summer", label: "Summer Edition", emoji: "🏖️", price: 250_000, weight: 1, shop: false },
  { key: "rainy", label: "Rainy Edition", emoji: "🌧️", price: 120_000, weight: 3, shop: false },
  { key: "halloween", label: "Halloween Edition", emoji: "🎃", price: 350_000, weight: 1, shop: false },
  { key: "christmas", label: "Christmas Edition", emoji: "🎄", price: 350_000, weight: 1, shop: false },
  { key: "winter", label: "Winter Edition", emoji: "❄️", price: 175_000, weight: 2, shop: false },
  { key: "newyear", label: "New Year Edition", emoji: "🎇", price: 200_000, weight: 2, shop: false },
  { key: "festival", label: "Festival Edition", emoji: "🎍", price: 225_000, weight: 1, shop: false },
  { key: "amv", label: "AMV Edition", emoji: "🎥", price: 275_000, weight: 1, shop: false },
  { key: "ecchi", label: "Ecchi", emoji: "🔞", price: 300_000, weight: 1, shop: false },
  { key: "celestial", label: "Celestial Edition", emoji: "🌌", price: 1_000_000, weight: 1, shop: false },
  { key: "luxury", label: "Luxury Edition", emoji: "💎", price: 600_000, weight: 1, shop: false },
  { key: "limited", label: "Limited Edition", emoji: "🔮", price: 2_000_000, weight: 1, shop: false },
];

export const RARITY_BY_KEY: Record<string, Rarity> = Object.fromEntries(
  RARITIES.map((r) => [r.key, r]),
);
export const SHOP_RARITIES: readonly Rarity[] = RARITIES.filter((r) => r.shop);

export interface PremiumTier {
  key: string;
  label: string;
  emoji: string;
  stars: number;
  days: number;
  perks: string;
}

export const PREMIUM_TIERS: readonly PremiumTier[] = [
  { key: "silver", label: "Silver", emoji: "🥈", stars: 60, days: 30, perks: "Free market items · 2× daily claims · high-rarity claims · +10% spin/weekly coins" },
  { key: "gold", label: "Gold", emoji: "🥇", stars: 120, days: 30, perks: "Free market items · 3× daily claims · high-rarity claims · +25% spin/weekly coins" },
  { key: "diamond", label: "Diamond", emoji: "💎", stars: 240, days: 30, perks: "Free market items · 4× daily claims · high-rarity claims · +50% spin/weekly coins" },
];

/** Fiona premium tier tunables: daily-claim quota, high-rarity odds boost,
 *  spin/weekly coin boost. Legacy tierless premium counts as Gold. */
export const TIER_PERKS: Record<string, { claims: number; odds: number; coinBoost: number }> = {
  silver: { claims: 2, odds: 2.0, coinBoost: 0.10 },
  gold: { claims: 3, odds: 3.0, coinBoost: 0.25 },
  diamond: { claims: 4, odds: 4.0, coinBoost: 0.50 },
};
export const TIER_RANK: Record<string, number> = { silver: 1, gold: 2, diamond: 3 };
export const HIGH_RARITY_KEYS: readonly string[] = [
  "legendary", "mythic", "celestial", "luxury", "limited", "special",
];

export function tierOf(premiumTier: string, premiumUntil: number, moment: number): string | null {
  if (premiumUntil <= moment) return null;
  const key = (premiumTier ?? "").toLowerCase();
  return TIER_PERKS[key] ? key : "gold";
}
/**
 * The tier a member keeps when a new one is bought.
 *
 * Fiona never demotes: a Diamond member who renews on Silver stays
 * Diamond. Legacy memberships without a tier count as Gold.
 */
export function betterTier(a: string, b: string): string {
  const rank = (value: string): number => {
    const key = (value ?? "").trim().toLowerCase();
    if (!key) return 0;
    return TIER_RANK[key] ?? TIER_RANK.gold;
  };
  const left = rank(a);
  const right = rank(b);
  if (!left) return b || "gold";
  if (!right) return a;
  return left >= right ? a : b;
}
export function tierClaims(tier: string | null): number {
  return tier ? (TIER_PERKS[tier]?.claims ?? 1) : 1;
}
export function tierOddsBoost(tier: string | null): number {
  return tier ? (TIER_PERKS[tier]?.odds ?? 1) : 1;
}
export function tierCoinMultiplier(tier: string | null): number {
  return tier ? 1 + (TIER_PERKS[tier]?.coinBoost ?? 0) : 1;
}
export const PREMIUM_TIER_BY_KEY: Record<string, PremiumTier> = Object.fromEntries(
  PREMIUM_TIERS.map((t) => [t.key, t]),
);
export const PREMIUM_SECONDS = 30 * 24 * 60 * 60;

export const STARTING_BALANCE = 500;
export const DAILY_REWARD = 5_000;
export const HINT_PRICE = 50;
export const SPIN_COOLDOWN = 24 * 60 * 60;
export const DAILY_COOLDOWN = 24 * 60 * 60;
export const STREAK_GRACE = 48 * 60 * 60;
export const DEFAULT_SPAWN_EVERY = 100;
export const DEFAULT_SPAWN_SECONDS = 120;
export const HCLAIM_COOLDOWN = 24 * 60 * 60;
export const MIN_LISTING_PRICE = 100;
export const MAX_LISTING_PRICE = 1_000_000_000_000;
export const AUCTION_DURATION = 24 * 60 * 60;
export const ANTI_SNIPE_SECONDS = 120;
export const JACKPOT_DAILY_LIMIT = 2;
export const JACKPOT_REWARD = 2_000;
export const JACKPOT_MIN_SCORE = 16;
export const JACKPOT_MULTIPLIER = 5;
export const WEEKLY_REWARD = 2_000;
export const BIO_BONUS_STARS = 8;
export const BIO_BONUS_COINS = 20_000;
export const EXCHANGE_RATE = 1_000; // coins per star
export const EXCHANGE_MIN_STARS = 100;
export const REFERRAL_STARS = 25;
export const REFERRAL_COINS = 1_000;
export const CATCH_REWARD = 40;
/** Catching a character you already own pays a small consolation bonus. */
export const DUPLICATE_CATCH_BONUS = 25;
/** Every Nth lifetime catch pays a milestone bonus. */
export const CATCH_MILESTONE_EVERY = 10;
export const CATCH_MILESTONE_BONUS = 500;
export const DUPLICATE_SELL_RATIO = 0.10; // Fiona /sell duplicate refund
export const MAGNET_BONUS = 2_000;
export const LUCKY_BONUS_COINS = 50;
export const XP_MULTIPLIER = 2;
export const WISHLIST_CAP = 20;
export const PIN_CAP = 10;
export const BOMB_COOLDOWN = 24 * 60 * 60;
export const STEAL_COOLDOWN = 60 * 60;
export const ITEM_TTL = 24 * 60 * 60;
/** Streak freezes are insurance, not battle gear — they last a week. */
export const FREEZE_ITEM_TTL = 7 * 24 * 60 * 60;
export const SET_BONUS_PER_CHARACTER = 2_500;

const STREAK_BONUS: readonly (readonly [number, number])[] = [
  [30, 15_000],
  [14, 5_000],
  [7, 2_000],
  [3, 500],
];

export const QUESTS = {
  catch: { label: "Catch a character", goal: 1, reward: 1_000 },
  msgs: { label: "Send 15 group messages", goal: 15, reward: 500 },
  daily: { label: "Claim your daily", goal: 1, reward: 750 },
} as const;
export type QuestKey = keyof typeof QUESTS;

export const ACHIEVEMENTS: readonly (readonly [string, string])[] = [
  ["first_catch", "First catch"],
  ["catch_10", "Ten catches"],
  ["catch_50", "Fifty catches"],
  ["catch_200", "Two hundred catches"],
  ["streak_7", "Week streak"],
  ["rich", "100k purse"],
  ["millionaire", "Millionaire"],
  ["mythic", "Mythic keeper"],
  ["collector_25", "Own 25 different characters"],
  ["premium", "Star patron"],
  ["trader", "Market trader"],
];

export function nowSec(): number {
  return Math.floor(Date.now() / 1000);
}

export function normalizeName(value: string): string {
  return value
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, "")
    .split(/\s+/)
    .filter(Boolean)
    .join(" ");
}

export function rarityFromText(value: string): Rarity | null {
  const key = normalizeName(value).replace(/ /g, "");
  const aliases: Record<string, string> = {
    common: "common", rare: "rare", special: "special", specialedition: "special",
    legendary: "legendary", mythic: "mythic", mythicedition: "mythic",
    valentine: "valentine", valentineedition: "valentine",
    summer: "summer", summeredition: "summer",
    halloween: "halloween", halloweenetition: "halloween", halloweenetion: "halloween",
    christmas: "christmas", christmasedition: "christmas",
    celestial: "celestial", celestialedition: "celestial",
    rainy: "rainy", rainyedition: "rainy",
    winter: "winter", winteredition: "winter",
    newyear: "newyear", newyearedition: "newyear",
    festival: "festival", festivaledition: "festival",
    amv: "amv", amvedition: "amv",
    ecchi: "ecchi",
    luxury: "luxury", luxuryedition: "luxury",
    limited: "limited", limitededition: "limited",
  };
  const found = aliases[key];
  if (found) return RARITY_BY_KEY[found] ?? null;
  for (const r of RARITIES) {
    if (normalizeName(r.label) === normalizeName(value)) return r;
  }
  return null;
}

/** Weighted pick with an injectable RNG (0..1 source) for tests. */
export function pickWeighted<T>(items: readonly (readonly [T, number])[], rng: () => number): T {
  const bag = items.filter(([, w]) => w > 0);
  if (bag.length === 0) throw new Error("no positive weights");
  const total = bag.reduce((s, [, w]) => s + w, 0);
  let roll = Math.floor(rng() * total);
  for (const [key, weight] of bag) {
    roll -= weight;
    if (roll < 0) return key;
  }
  return bag[bag.length - 1][0];
}

export function pickRarity(
  weights: Record<string, number>,
  rng: () => number = Math.random,
): Rarity {
  const key = pickWeighted(RARITIES.map((r) => [r.key, weights[r.key] ?? r.weight] as const), rng);
  return RARITY_BY_KEY[key];
}

/**
 * Seasonal spawn windows (round 4): event rarities flood chat during their
 * season. Windows are [startMD, endMD] in MMDD form; endMD < startMD wraps
 * around New Year. When several windows overlap, only the largest applies.
 */
const SEASONAL_WINDOWS: readonly { key: string; from: number; to: number; mult: number }[] = [
  { key: "valentine", from: 201, to: 214, mult: 6 },
  { key: "summer", from: 601, to: 831, mult: 3 },
  { key: "rainy", from: 615, to: 930, mult: 3 },
  { key: "halloween", from: 1001, to: 1031, mult: 6 },
  { key: "festival", from: 1001, to: 1115, mult: 4 },
  { key: "christmas", from: 1201, to: 1225, mult: 6 },
  { key: "newyear", from: 1226, to: 107, mult: 6 },
  { key: "winter", from: 1201, to: 228, mult: 3 },
];

export function seasonalMultiplier(rarityKey: string, date: Date): number {
  const md = (date.getUTCMonth() + 1) * 100 + date.getUTCDate();
  let best = 1;
  for (const w of SEASONAL_WINDOWS) {
    if (w.key !== rarityKey) continue;
    const inside = w.from <= w.to ? md >= w.from && md <= w.to : md >= w.from || md <= w.to;
    if (inside) best = Math.max(best, w.mult);
  }
  return best;
}

export function shopPrice(rarityKey: string, premium: boolean): number {
  const rarity = RARITY_BY_KEY[rarityKey];
  if (!rarity) return 0;
  return premium ? Math.max(1, Math.floor((rarity.price * 90) / 100)) : rarity.price;
}

export function streakBonus(streak: number): number {
  for (const [days, bonus] of STREAK_BONUS) {
    if (streak >= days) return bonus;
  }
  return 0;
}

export function dailyPayout(streak: number, base: number = DAILY_REWARD): number {
  return base + streakBonus(streak);
}

export function nextStreak(previousClaimAt: number, currentStreak: number, moment: number): number {
  if (previousClaimAt <= 0) return 1;
  const gap = moment - previousClaimAt;
  if (gap < DAILY_COOLDOWN) return currentStreak;
  if (gap <= STREAK_GRACE) return currentStreak + 1;
  return 1;
}

export const SPIN_REWARDS: readonly number[] = [50, 100, 250, 500, 1_000, 2_500];
export const SPIN_WEIGHTS: readonly number[] = [35, 30, 18, 10, 5, 2];

/** Fiona daily spin: weighted reward, then premium coin multiplier applies. */
export function pickSpinReward(rng: () => number = Math.random): number {
  const total = SPIN_WEIGHTS.reduce((a, b) => a + b, 0);
  let roll = rng() * total;
  for (let i = 0; i < SPIN_REWARDS.length; i += 1) {
    roll -= SPIN_WEIGHTS[i];
    if (roll < 0) return SPIN_REWARDS[i];
  }
  return SPIN_REWARDS[SPIN_REWARDS.length - 1];
}

/** @deprecated Fiona replaced the dice spin; kept for old tests/imports. */
export function spinReward(diceValue: number): { reward: number; lucky: boolean } {
  const value = Math.min(6, Math.max(1, Math.floor(diceValue) || 1));
  let reward = 100 + (value - 1) * 180;
  const lucky = value === 6;
  if (lucky) reward += 2_000;
  return { reward, lucky };
}

export interface AchievementStats {
  claims: number;
  bestStreak: number;
  balance: number;
  ownedRarities: ReadonlySet<string>;
  uniqueOwned: number;
  premium: boolean;
  marketDeals: number;
}

export function achievementKeys(s: AchievementStats): string[] {
  const out: string[] = [];
  if (s.claims >= 1) out.push("first_catch");
  if (s.claims >= 10) out.push("catch_10");
  if (s.claims >= 50) out.push("catch_50");
  if (s.claims >= 200) out.push("catch_200");
  if (s.bestStreak >= 7) out.push("streak_7");
  if (s.balance >= 100_000) out.push("rich");
  if (s.balance >= 1_000_000) out.push("millionaire");
  if (s.ownedRarities.has("mythic") || s.ownedRarities.has("limited") || s.ownedRarities.has("celestial")) {
    out.push("mythic");
  }
  if (s.uniqueOwned >= 25) out.push("collector_25");
  if (s.premium) out.push("premium");
  if (s.marketDeals >= 1) out.push("trader");
  return out;
}

/** Fiona hint mask: first letter, underscores, last letter — per word. */
export function hintText(name: string, series: string): string {
  const masked = name
    .split(/\s+/)
    .map((word) => {
      if (word.length <= 1) return word;
      if (word.length === 2) return `${word[0]}${word[1]}`;
      return `${word[0]}${"_".repeat(word.length - 2)}${word[word.length - 1]}`;
    })
    .join(" ");
  return series ? `Hint: <b>${masked}</b> · Series: ${series}` : `Hint: <b>${masked}</b>`;
}

export function parsePrice(raw: string): number | null {
  const text = raw.trim().toLowerCase().replace(/,/g, "").replace(/coins?$/, "").trim();
  const match = /^(\d+)([kmb])?$/.exec(text);
  if (!match) return null;
  const mult = match[2] === "k" ? 1_000 : match[2] === "m" ? 1_000_000 : match[2] === "b" ? 1_000_000_000 : 1;
  const value = Number(match[1]) * mult;
  if (value < MIN_LISTING_PRICE || value > MAX_LISTING_PRICE) return null;
  return value;
}

export function formatCoins(value: number): string {
  const abs = Math.abs(value);
  const fmt = (n: number, suffix: string) => `${(value < 0 ? "-" : "")}${n.toFixed(n >= 100 ? 0 : 1).replace(/\.0$/, "")}${suffix}`;
  if (abs >= 1_000_000_000) return fmt(abs / 1_000_000_000, "B");
  if (abs >= 1_000_000) return fmt(abs / 1_000_000, "M");
  if (abs >= 1_000) return fmt(abs / 1_000, "K");
  return String(value);
}

export function formatDuration(totalSeconds: number): string {
  const seconds = Math.max(0, Math.floor(totalSeconds));
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = seconds % 60;
  if (h > 0) return `${h}h ${m}m`;
  if (m > 0) return `${m}m ${s}s`;
  return `${s}s`;
}

export function dayKey(moment: number): string {
  return new Date(moment * 1000).toISOString().slice(0, 10);
}

export function premiumActive(premiumUntil: number, moment: number = nowSec()): boolean {
  return premiumUntil > moment;
}

/** Minimum next bid: +5% (at least +100 over 1k). Anti-snipe handled by caller. */
export function minBid(currentBid: number, startPrice: number): number {
  if (currentBid <= 0) return startPrice;
  return currentBid + Math.max(100, Math.floor(currentBid * 0.05));
}

export function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

// ---------------------------------------------------------------- market items

export interface MarketItem {
  key: string;
  name: string;
  cost: number;
  max: number;
  uses: number;
  desc: string;
}

export const MARKET_ITEMS: readonly MarketItem[] = [
  { key: "bomb", name: "💣 Bomb", cost: 100_000, max: 1, uses: 1, desc: "Steal a random character from someone's collection" },
  { key: "lucky", name: "🎟️ Lucky Ticket", cost: 15_000, max: 5, uses: 5, desc: "Double the copies caught with /guess (+50 coins each)" },
  { key: "skip", name: "⏰ Skip Ticket", cost: 25_000, max: 10, uses: 10, desc: "Refresh /daily cooldown or load a shield" },
  { key: "magnet", name: "💰 Coin Magnet", cost: 10_000, max: 5, uses: 5, desc: "+2,000 bonus coins on your next /daily" },
  { key: "sshield", name: "🔒 Steal Shield", cost: 8_000, max: 5, uses: 1, desc: "Blocks an incoming /steal" },
  { key: "bshield", name: "🛡️ Bomb Shield", cost: 9_000, max: 3, uses: 1, desc: "Blocks an incoming /bomb" },
  { key: "xp", name: "⚡ XP Boost", cost: 12_000, max: 5, uses: 5, desc: "2× coin reward on your next catches" },
  { key: "freeze", name: "❄️ Streak Freeze", cost: 20_000, max: 3, uses: 1, desc: "Saves your /daily streak when a day is missed (keeps 7 days)" },
];
export const MARKET_ITEM_BY_KEY: Record<string, MarketItem> = Object.fromEntries(
  MARKET_ITEMS.map((i) => [i.key, i]),
);

/** Fiona steal tiers: (min, max) coins for a target balance. */
export function stealRange(balance: number): readonly [number, number] {
  const b = Math.max(0, Math.floor(balance) || 0);
  if (b < 1_000) return [Math.floor(b * 0.2), Math.floor(b * 0.7)];
  if (b < 100_000) return [Math.floor(b * 0.1), Math.floor(b * 0.3)];
  if (b < 1_000_000) return [Math.floor(b * 0.05), Math.floor(b * 0.2)];
  return [1_000, 50_000];
}

/** Duplicate-sale refund: 10% of rarity price (Fiona /sell). */
export function duplicateSellValue(rarityKey: string): number {
  const rarity = RARITY_BY_KEY[rarityKey];
  return rarity ? Math.max(1, Math.floor(rarity.price * DUPLICATE_SELL_RATIO)) : 0;
}

// ------------------------------------------------------------------
// Round 5: Mini App games, reward calendar, achievements, levels.
// All payouts are server-side; the Mini App only renders outcomes.
// ------------------------------------------------------------------

/** Hard daily cap on coins earned across all Mini App games combined. */
export const GAME_DAILY_CAP = 12_000;

export const QUIZ_BASE_REWARD = 150;
export const QUIZ_STREAK_BONUS = 25;
export const QUIZ_MAX_STREAK_BONUS = 10;

export interface ReelSymbol {
  key: string;
  label: string;
  emoji: string;
  weight: number;
  triple: number;
}

export const REEL_SYMBOLS: readonly ReelSymbol[] = [
  { key: "common", label: "Common", emoji: "⚪", weight: 30, triple: 300 },
  { key: "rare", label: "Rare", emoji: "🔵", weight: 22, triple: 450 },
  { key: "special", label: "Special", emoji: "💮", weight: 16, triple: 700 },
  { key: "legendary", label: "Legendary", emoji: "⭐", weight: 12, triple: 1_100 },
  { key: "mythic", label: "Mythic", emoji: "🛸", weight: 8, triple: 1_600 },
  { key: "celestial", label: "Celestial", emoji: "🌌", weight: 5, triple: 2_500 },
  { key: "luxury", label: "Luxury", emoji: "💎", weight: 4, triple: 4_000 },
  { key: "limited", label: "Limited", emoji: "🔮", weight: 3, triple: 7_777 },
];

export const REEL_DAILY_PLAYS = 15;
export const REEL_PAIR_PAYOUT = 120;
export const REEL_CONSOLATION = 15;

export function reelRoll(rng: () => number = Math.random): ReelSymbol[] {
  const bag = REEL_SYMBOLS.map((s) => [s.key, s.weight] as const);
  const byKey = new Map(REEL_SYMBOLS.map((s) => [s.key, s]));
  return [0, 1, 2].map(() => byKey.get(pickWeighted(bag, rng)) as ReelSymbol);
}

export function reelPayout(symbols: readonly ReelSymbol[]): number {
  if (symbols.length !== 3) return 0;
  const [a, b, c] = symbols;
  if (a.key === b.key && b.key === c.key) return a.triple;
  if (a.key === b.key || b.key === c.key || a.key === c.key) return REEL_PAIR_PAYOUT;
  return REEL_CONSOLATION;
}

/** 7-day login ladder for the Mini App reward calendar (coins). */
export const CALENDAR_REWARDS: readonly number[] = [1_000, 1_500, 2_000, 2_500, 3_000, 4_000, 10_000];

/** Coin rewards for claiming unlocked achievements in the Mini App. */
export const ACHIEVEMENT_REWARDS: Record<string, number> = {
  first_catch: 500,
  catch_10: 1_000,
  catch_50: 3_000,
  catch_200: 10_000,
  streak_7: 2_500,
  rich: 2_000,
  millionaire: 15_000,
  mythic: 5_000,
  collector_25: 4_000,
  premium: 3_000,
  trader: 2_000,
};

export interface CollectorStats {
  claims: number;
  unique: number;
  cards: number;
}

export function levelScore(s: CollectorStats): number {
  return s.claims + s.unique * 3 + Math.floor(s.cards / 3);
}

/** Score needed to *be* the given level (level 1 = 0). */
export function levelThreshold(level: number): number {
  const l = Math.max(1, Math.floor(level));
  return 8 * (l - 1) * (l - 1);
}

export function collectorLevel(s: CollectorStats): number {
  return 1 + Math.floor(Math.sqrt(levelScore(s) / 8));
}

export interface LevelMilestone {
  level: number;
  coins: number;
  stars: number;
}

export const LEVEL_MILESTONES: readonly LevelMilestone[] = [
  { level: 3, coins: 2_000, stars: 0 },
  { level: 5, coins: 5_000, stars: 25 },
  { level: 8, coins: 10_000, stars: 0 },
  { level: 12, coins: 20_000, stars: 50 },
  { level: 17, coins: 35_000, stars: 0 },
  { level: 23, coins: 60_000, stars: 100 },
  { level: 30, coins: 100_000, stars: 250 },
];
