// @ts-nocheck — exercises the tgcloud Rich-message builders (plain JS, pure).
import { describe, expect, it } from "vitest";
import { card, progressBar, section, statTable, table } from "../tgcloud/lib/rich.js";
import {
  achievementsRich, checkspawnRich, helpRich, homeRich, pinfoRich, premiumRich,
  profileRich, questsRich, rarityRich, setsRich, topRich, walletRich,
} from "../tgcloud/lib/ui.js";

const NOW = 1_800_000_000;
const user = {
  id: 7, firstName: "Ada *Star*", balance: 125_000, claims: 47, streak: 6, bestStreak: 12,
  premiumUntil: NOW + 12 * 86_400, premiumTier: "gold",
  questCatch: 1, questMsgs: 3, questCatchClaimed: false, questMsgsClaimed: false, lastDaily: 0,
};

describe("rich helpers", () => {
  it("progressBar renders filled/empty blocks with clamped counts", () => {
    expect(progressBar(3, 6, 8)).toBe("████░░░░ 3/6");
    expect(progressBar(0, 10)).toContain("0/10");
    expect(progressBar(99, 10)).toContain("10/10");
    expect(progressBar(-5, 10)).toContain("0/10");
  });

  it("section, statTable, table and card shape markdown", () => {
    expect(section("Wallet", "💰")).toBe("### 💰 Wallet");
    expect(statTable([["🪙 Coins", "125K"]])).toContain("| 🪙 Coins | 125K |");
    expect(table(["A", "B"], [["1", "2"]])).toContain("| 1 | 2 |");
    expect(card("Title", ["one", "two"])).toBe("**Title**\n> one\n> two");
  });
});

describe("rich panel builders", () => {
  it("homeRich escapes the name and shows the stat table", () => {
    const md = homeRich(user, true);
    expect(md).toContain("## ✨🌸 Summon Bot");
    expect(md).toContain("Ada \\*Star\\*");
    expect(md).toContain("| Metric | Value |");
    expect(md).toContain("125K");
  });

  it("profileRich shows level progress and spares", () => {
    const md = profileRich(user, 63, 18, NOW);
    expect(md).toContain("Collector level");
    expect(md).toContain("45 spare");
    expect(md).toMatch(/\d+\/\d+/);
  });

  it("pinfoRich renders the premium card (Fiona /pinfo parity)", () => {
    const md = pinfoRich(user, NOW);
    expect(md).toContain("Premium card");
    expect(md).toContain("Gold");
    expect(md).toContain("Expires");
    const free = pinfoRich({ ...user, premiumUntil: 0, premiumTier: "" }, NOW);
    expect(free).toContain("none");
    expect(free).toContain("Diamond");
  });

  it("premiumRich lists every tier with stars and days", () => {
    const md = premiumRich();
    for (const tier of ["60 ⭐", "120 ⭐", "240 ⭐"]) expect(md).toContain(tier);
    expect(md).toContain("Silver");
    expect(md).toContain("Diamond");
  });

  it("walletRich flags a ready daily", () => {
    expect(walletRich(user, NOW)).toContain("ready now!");
    expect(walletRich({ ...user, lastDaily: NOW - 3600 }, NOW)).toContain("in 23h");
  });

  it("topRich and rarityRich build tables", () => {
    const top = topRich(
      [{ firstName: "Richie", balance: 9_000_000 }],
      [{ firstName: "Catcher", claims: 321 }],
    );
    expect(top).toContain("🥇");
    expect(top).toContain("Richie");
    expect(top).toContain("321 catches");
    const rar = rarityRich([{ emoji: "🔵", label: "Rare", price: 25_000, weight: 25, count: 4, seasonal: 1 }]);
    expect(rar).toContain("| 🔵 Rare |");
    expect(rar).toContain("25K");
  });

  it("setsRich, achievementsRich, questsRich summarize progress", () => {
    expect(setsRich([{ series: "River Mile", owned: 3, total: 6, complete: false, bonus: 15_000 }]))
      .toContain("River Mile");
    expect(setsRich([])).toContain("No series");
    const ach = achievementsRich(new Set(["first_catch"]));
    expect(ach).toContain("(1/11)");
    expect(ach).toContain("First catch");
    const q = questsRich(user);
    expect(q).toContain("ready to claim");
    expect(q).toContain("0/15".replace("0/15", "3/15"));
  });

  it("checkspawnRich shows alive state, flee progress and next-spawn progress", () => {
    const group = { msgCount: 42, spawnEvery: 100, spawnSeconds: 120 };
    const none = checkspawnRich({ spawn: null, group });
    expect(none).toContain("Nothing alive");
    expect(none).toContain("42/100");
    const alive = checkspawnRich({ spawn: { characterId: 1, expiresAt: NOW + 60, hintUsed: false }, left: 60, group, hintUsed: false });
    expect(alive).toContain("A character is alive");
    expect(alive).toContain("1m");
  });

  it("helpRich covers home/play/trade/staff topics", () => {
    expect(helpRich("home")).toContain("Quick start");
    expect(helpRich("play")).toContain("Mini App");
    expect(helpRich("trade")).toContain("/auction");
    expect(helpRich("staff")).toContain("/ban");
    expect(helpRich("bogus")).toContain("Quick start");
  });
});
