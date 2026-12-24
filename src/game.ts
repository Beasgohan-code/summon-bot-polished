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
  { key: "halloween", label: "Halloween Edition", emoji: "🎃", price: 350_000, weight: 1, shop: false },
  { key: "christmas", label: "Christmas Edition", emoji: "🎄", price: 350_000, weight: 1, shop: false },
  { key: "celestial", label: "Celestial Edition", emoji: "🌌", price: 1_000_000, weight: 1, shop: false },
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
  { key: "silver", label: "Silver", emoji: "🥈", stars: 60, days: 30, perks: "Premium badge · shop −10%" },
  { key: "gold", label: "Gold", emoji: "🥇", stars: 120, days: 30, perks: "Silver perks · auction priority alerts" },
  { key: "diamond", label: "Diamond", emoji: "💎", stars: 240, days: 30, perks: "Gold perks · exclusive diamond frame in Mini App" },
];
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
export const JACKPOT_ENTRY = 1_000;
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

export function shopPrice(rarityKey: string, premium: boolean): number {
  const rarity = RARITY_BY_KEY[rarityKey];
  if (!rarity) return 0;
  return premium ? Math.max(1, Math.floor((rarity.price * 90) / 100)) : rarity.price;
}

/** Sell-back value for a card of this rarity (duplicates, shop buy-backs). */
export function sellValue(rarityKey: string): number {
  const rarity = RARITY_BY_KEY[rarityKey];
  return rarity ? Math.floor(rarity.price * 0.4) : 0;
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
