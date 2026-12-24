import { describe, expect, it } from "vitest";
import {
  RARITY_BY_KEY, dailyPayout, formatCoins, hintText, minBid, nextStreak,
  normalizeName, parsePrice, pickRarity, pickWeighted, rarityFromText,
  duplicateSellValue, shopPrice, spinReward,
} from "../src/game.js";

describe("game rules", () => {
  it("normalizes names like a guesser", () => {
    expect(normalizeName("  Moon   Librarian! ")).toBe("moon librarian");
    expect(normalizeName("Goku (SSJ)")).toBe("goku ssj");
  });

  it("resolves rarities from loose text", () => {
    expect(rarityFromText("Mythic Edition")?.key).toBe("mythic");
    expect(rarityFromText("legendary")?.key).toBe("legendary");
    expect(rarityFromText("Halloween")?.key).toBe("halloween");
    expect(rarityFromText("nope")).toBeNull();
  });

  it("keeps the classic price ladder, premium −10%", () => {
    expect(shopPrice("rare", false)).toBe(25_000);
    expect(shopPrice("rare", true)).toBe(22_500);
    expect(duplicateSellValue("rare")).toBe(2_500); // unified 10% spare-copy rate
  });

  it("weighted pick honours the RNG", () => {
    expect(pickWeighted([["a", 0], ["b", 5]], () => 0)).toBe("b");
    expect(pickWeighted([["a", 1], ["b", 1]], () => 0.99)).toBe("b");
    expect(pickRarity({ common: 1 }, () => 0).key).toBe("common");
    expect(RARITY_BY_KEY.common.weight).toBeGreaterThan(RARITY_BY_KEY.mythic.weight);
  });

  it("streaks survive a 48h grace window then reset", () => {
    const t0 = 1_700_000_000;
    expect(nextStreak(0, 0, t0)).toBe(1);
    expect(nextStreak(t0, 3, t0 + 24 * 3600)).toBe(4);
    expect(nextStreak(t0, 3, t0 + 49 * 3600)).toBe(1);
    expect(nextStreak(t0, 3, t0 + 3600)).toBe(3);
    expect(dailyPayout(7)).toBeGreaterThan(dailyPayout(1));
  });

  it("spin pays more on higher dice, lucky six bonus", () => {
    expect(spinReward(1).reward).toBe(100);
    expect(spinReward(6)).toEqual({ reward: 3000, lucky: true });
    expect(spinReward(99).reward).toBe(3000);
  });

  it("Fiona hint mask keeps first+last letters per word", () => {
    expect(hintText("Goku", "")).toContain("G__u");
    expect(hintText("Monkey D Luffy", "One Piece")).toContain("M____y D L___y");
    expect(hintText("Monkey D Luffy", "One Piece")).toContain("One Piece");
  });

  it("parses k/m/b prices and rejects junk", () => {
    expect(parsePrice("50k")).toBe(50_000);
    expect(parsePrice("1.5m")).toBeNull();
    expect(parsePrice("2M")).toBe(2_000_000);
    expect(parsePrice("10")).toBeNull();
    expect(parsePrice("abc")).toBeNull();
  });

  it("auction minimum bid grows 5%", () => {
    expect(minBid(0, 10_000)).toBe(10_000);
    expect(minBid(20_000, 10_000)).toBe(21_000);
  });

  it("formats coins compactly", () => {
    expect(formatCoins(999)).toBe("999");
    expect(formatCoins(1500)).toBe("1.5K");
    expect(formatCoins(2_500_000)).toBe("2.5M");
  });
});
