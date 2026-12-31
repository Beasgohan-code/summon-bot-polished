// @ts-nocheck — Fiona's refer card: earn rates, totals from the referral count, invite link, Share and Refresh.
import { describe, expect, it } from "vitest";
import { referralRich, referralKeyboard } from "../tgcloud/lib/ui.js";

describe("referral card", () => {
  it("shows the earn rates, totals computed from the count, and the invite link", () => {
    const md = referralRich({ count: 3, botUsername: "SummonBot", userId: 42, starsPer: 25, coinsPer: 1000 });
    expect(md).toContain("#### 🎁 Refer & Earn");
    expect(md).toContain("⭐ **25 Stars**");
    expect(md).toContain("💰 **1,000 Coins**");
    expect(md).toContain("**Friends Invited:** `3 Users`");
    expect(md).toContain("**Total Stars Earned:** `75`");
    expect(md).toContain("**Total Coins Earned:** `3,000 coins`");
    expect(md).toContain("https://t.me/SummonBot?start=42");
    expect(md).not.toContain("Waifu Dollars");
    expect(md).not.toContain("Recent Referred");
  });

  it("gives Share as a link and Refresh as a callback", () => {
    const kb = referralKeyboard("SummonBot", 42);
    const first = kb.inline_keyboard[0];
    expect(first[0].url).toContain("https://t.me/share/url?url=");
    expect(first[1].callback_data).toBe("refer:refresh");
  });
});
