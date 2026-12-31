// @ts-nocheck — parity guard against the Fiona reference. Every command Fiona
// registers must reach a real handler, and the cards ported from her must keep
// her titles and button shapes.
import { beforeEach, describe, expect, it } from "vitest";
import db from "./stubs/sdk-db.js";
import { calls, resetCalls } from "./stubs/sdk.js";
import { handleMessage } from "../tgcloud/lib/router.js";
import {
  auctionSettledRich, claimEmptyRich, claimQuotaRich, exchangeCompleteRich, favoriteConfirmKeyboard,
  favoriteConfirmRich, favoriteResultRich, pinnedRich, weeklyClaimedRich,
  wishlistAddedRich, wishlistRich, yourBidsRich,
  incorrectGuessHtml, captureCaption, spawnCaption,
} from "../tgcloud/lib/ui.js";

const OWNER_ID = 4242;
// Commands Fiona registers only inside groups (filters.group); silence in DM is her behaviour too.
const GROUP_ONLY = new Set(["changetime", "ctime"]);
const FIONA = ["TopGroups","ach","achievements","add","addblocklistgc","addchar","agent","aiapi","aimemory","allowclaim","ask","auction","auction_list","auctioncancel","auctionhistory","auctionlist","auctionlog","auctions","auctionstats","auctionsummary","automation","backtransfer","backup","backupstatus","badges","bal","balance","bid","bio","biobonus","blocklist","blocklistgc","bomb","bonk","buypremium","cancel_auction","cancelauction","cgen","chance","chancelist","changetime","chat","chatbot","check","checkspawn","claim","claimlist","claimweights","collect","collection","collectionvalue","colvalue","couple","ctime","ctop","cuddle","daily","dailygift","deletechar","doctor","eval","exch","exchange","fav","find","findani","font","fonts","gdelete","getsticker","getvideo","getvidsticker","gift","give","givemoney","grab","groups","guess","gupdate","gupload","harem","haremvalue","hclaim","highfive","hint","hmode","hpin","hshop","hshopmenu","hstats","hug","hunpin","hunt","inv","inventory","jackpot","kickk","kill","kiss","leaderboard","list","listbackups","market","maxupdate","me","mmf","musiccontrol","mybids","mycouple","myscore","new","new4","new5","new6","owner","panel","pat","pay","pincharacter","pinfo","ping","pinlist","pinnedcharacters","plugin","plugins","poke","post","prefixcontrol","premium","profile","protecc","q","qr","rank","rarities","rarity","rdelete","redeem","refer","referral","removeall","removeblocklist","removeblocklistgc","rmmoney","saddsudo","search","secretary","seditsudo","sell","sellall","server","setclaim","setlist","sets","sh","shop","sips","skipticket","slap","spawn","spin","sremovesudo","st","startbackup","steal","stickerfile","stickerid","stickerinfo","stinfo","streak","style","suggestword","summon","tginfo","top","total","trade","transfer","trback","u","unpincharacter","unpremium","untransfer","unwish","update","upload","waifu","waifubcast","waifubroadcast","waifusudolist","wave","weekly","wish","wishlist","wlang","wlanguage","wordend","wordseek","wsetlang"];

beforeEach(async () => {
  await db.reset();
  resetCalls();
  await db.run('INSERT INTO meta (key, value) VALUES (:key, :value)', { ':key': 'owner_id', ':value': String(OWNER_ID) });
});

describe("Fiona command coverage", () => {
  it("every Fiona command reaches a handler and gets a reply", async () => {
    const unknown = [];
    const silent = [];
    for (const name of FIONA) {
      if (GROUP_ONLY.has(name)) continue;
      resetCalls();
      const message = { message_id: 1, date: Math.floor(Date.now() / 1000), chat: { id: OWNER_ID, type: 'private' },
        from: { id: OWNER_ID, first_name: 'Ada', username: 'ada' }, text: `/${name}` };
      await handleMessage(message, { update: { update_id: Math.floor(Math.random() * 1e9) } });
      const sent = calls.filter((c) => /send|edit|answer|delete|pin/i.test(c.method));
      const text = sent.map((c) => String(c.payload?.text ?? c.payload?.caption ?? '')).join(' | ');
      if (!sent.length) silent.push(name);
      else if (/Unknown command/.test(text)) unknown.push(name);
    }
    expect(unknown).toEqual([]);
    expect(silent).toEqual([]);
  });
});

describe("ported Fiona cards keep her titles and shapes", () => {
  const one = (md) => md.match(/^#{1,6} /gm)?.length ?? 0;

  it("favourite confirmation uses her prompt and Add / Cancel buttons", () => {
    expect(favoriteConfirmRich("Aoi")).toContain("#### 💖 Set favorite");
    expect(favoriteConfirmRich("Aoi")).toContain("Make **Aoi** your featured character?");
    const kb = favoriteConfirmKeyboard(9).inline_keyboard[0];
    expect(kb.map((b) => b.text)).toEqual(["Add favorite", "Cancel"]);
    expect(kb[0].callback_data).toBe("fav:yes:9");
    expect(kb[1].callback_data).toBe("fav:no");
    expect(favoriteResultRich("updated", "Aoi")).toContain("Favorite updated");
    expect(favoriteResultRich("unchanged")).toContain("Favorite unchanged");
  });

  it("claim notices keep Fiona's titles and copy", () => {
    expect(claimQuotaRich({ waitText: "2h", usedToday: 3, quota: 3, premium: false }))
      .toContain("#### ⏳ Claim already collected");
    expect(claimQuotaRich({ waitText: "2h", usedToday: 3, quota: 3, premium: false }))
      .toContain("Free quota used (3/3)");
    expect(claimQuotaRich({ waitText: "2h", usedToday: 3, quota: 3, premium: true }))
      .not.toContain("Free quota used");
    expect(claimEmptyRich()).toContain("#### 🚫 No claim available");
  });

  it("wishlist cards use her list and add confirmation", () => {
    expect(wishlistRich([], 20)).toContain("Your wishlist is empty");
    const md = wishlistRich([{ id: 3, name: "Aoi", series: "Anime" }], 20);
    expect(md).toContain("#### 💖 Characters to catch");
    expect(md).toContain("1/20 saved");
    expect(wishlistAddedRich("Aoi", 20)).toContain("#### 💖 Added to wishlist");
  });

  it("auction, weekly, exchange, pin and guess cards open as one card", () => {
    const samples = [
      auctionSettledRich("won", { code: "a1", name: "Aoi", price: 500 }),
      auctionSettledRich("sold", { code: "a1", name: "Aoi", price: 500 }),
      auctionSettledRich("closed", { code: "a1", name: "Aoi" }),
      yourBidsRich([{ id: "a1", name: "Aoi", currentBid: 500, leading: true, left: 60 }]),
      weeklyClaimedRich(3),
      exchangeCompleteRich({ stars: 100, coins: 5000, starsLeft: 20, coinsLeft: 9000 }),
      pinnedRich("Your pinned characters", [{ id: 7, name: "Aoi", rarity: "common" }], 10),
    ];
    for (const md of samples) expect(one(md)).toBe(1);
    expect(samples[0]).toContain("#### 🏆 Auction won");
    expect(samples[1]).toContain("#### 🏆 Auction sold");
    expect(samples[2]).toContain("#### 📭 Auction closed");
    expect(samples[3]).toContain("👑 = leading");
    expect(samples[4]).toContain("#### 🎁 Weekly reward claimed");
    expect(samples[5]).toContain("#### 💱 Exchange complete");
    expect(samples[6]).toContain("1/10 pinned");
  });
});

describe("Fiona catch and grab wording", () => {
  it("wrong guess uses Fiona's text", () => {
    const out = incorrectGuessHtml();
    expect(out).toContain("❌ <b>Incorrect Guess!</b> That wasn't the right name, senpai.");
    expect(out).toContain("Try again and claim this character!");
  });

  it("spawn caption names Summon Bot and the grab command", () => {
    const out = spawnCaption({ name: "Aoi", rarity: "common" }, {}, 60);
    expect(out).toContain("<b>🌸 Summon Bot</b> ✦ <i>Rare Appearance</i>");
    expect(out).toContain("Use <b>/grab character name</b> to capture this character!");
    expect(out).not.toContain("Nyxa");
  });

  it("captured card carries Fiona's labels and the bounty", () => {
    const out = captureCaption({ catcherId: 7, catcherName: "Ann", name: "Aoi", anime: "Anime", rarity: "Common", reactionText: "4 seconds", bounty: 1500, balance: 9000 });
    expect(out).toContain("<b>🌸 Summon Bot</b> ✦ <i>Captured</i>");
    expect(out).toContain("caught a new character! 🎊");
    expect(out).toContain("<code>+1,500 coins</code>");
    expect(out).toContain("<code>9,000 coins</code>");
    expect(out).not.toContain("Nyxa");
  });
});

describe("sell, collection value, trade and wishlist cards", () => {
  it("keep Fiona's titles and copy", async () => {
    const { duplicateSaleRich, sellReviewRich, collectionValueRich, tradeOfferRich, tradeCancelledRich, wishlistAlertRich } = await import("../tgcloud/lib/ui.js");
    expect(duplicateSaleRich({ count: 2, total: 500 })).toContain("#### 🪙 Duplicate sale complete");
    expect(sellReviewRich({ count: 2, total: 500 })).toContain("#### 🛡️ Review duplicate sale");
    expect(collectionValueRich({ value: 900, cards: 4 })).toContain("#### 🧾 Collection value");
    const offer = tradeOfferRich({ from: "[Ada](tg://user?id=1)", gives: "Aoi", receives: "Bo", to: "[Bo](tg://user?id=2)" });
    expect(offer).toContain("#### 🔁 Character trade offer");
    expect(offer).toContain("tg://user?id=1");
    expect(tradeCancelledRich()).toContain("#### ❌ Trade cancelled");
    expect(wishlistAlertRich("Aoi")).toContain("#### 💖 Wishlist alert");
  });
});

describe("unavailable cards", () => {
  it("map lookups to Fiona's titles and fall back for the rest", async () => {
    const { unavailableRich } = await import("../tgcloud/lib/ui.js");
    expect(unavailableRich("sips")).toContain("#### ⚠️ Search unavailable");
    expect(unavailableRich("top")).toContain("#### ⚠️ Leaderboard unavailable");
    expect(unavailableRich("st")).toContain("#### ⚠️ Community stats unavailable");
    expect(unavailableRich("total")).toContain("#### ⚠️ Catalog unavailable");
    expect(unavailableRich("rarity")).toContain("Could not load rarity totals.");
    expect(unavailableRich("pay")).toBeNull();
  });
});

describe("owner and admin confirmation cards", () => {
  it("keep Fiona's titles and states", async () => {
    const m = await import("../tgcloud/lib/ui.js");
    expect(m.spawnWeightRich("Rare", 0)).toContain("#### 🎯 Spawn weight updated");
    expect(m.spawnWeightRich("Rare", 0)).toContain("disabled");
    expect(m.spawnWeightRich("Rare", 12, 25)).toContain("Rare is set to 25% of the spawn pool.");
    expect(m.claimWeightRich("Rare", 5)).toContain("#### 🎁 Claim weight updated");
    expect(m.claimGroupRich(-100123)).toContain("#### 🔒 Claim group set");
    expect(m.claimGroupRich(0)).toContain("#### 🔓 Claim group cleared");
    expect(m.broadcastDoneRich(3, 1)).toContain("#### ✅ Broadcast complete");
  });
});

describe("premium, staff and reset cards", () => {
  it("keep Fiona's titles and copy", async () => {
    const m = await import("../tgcloud/lib/ui.js");
    expect(m.premiumGrantedRich({ tierLabel: "Gold", until: "2027-01-01 00:00 UTC", perks: "coins" })).toContain("#### 👑 PREMIUM GRANTED");
    expect(m.staffRosterRich([{ name: "Ada", flags: "moderate" }])).toContain("#### 🛡️ Live staff roster");
    expect(m.sudoNotFoundRich()).toContain("#### ⚠️ Sudo account not found");
    expect(m.collectionResetPreviewRich({ targetName: "Ada", targetId: 7, cards: 2 })).toContain("#### ⚠️ Confirm collection reset");
    expect(m.collectionResetCancelledRich()).toContain("#### ✅ Collection reset cancelled");
    expect(m.collectionResetDoneRich(7)).toContain("#### 🗑️ Collection cleared");
    expect(m.collectionResetDoneRich(7)).toContain("Coins, stars and profile are kept.");
    expect(m.collectorNotFoundRich()).toContain("#### ⚠️ Collector not found");
  });
});

describe("target, claim and broadcast cards", () => {
  it("keep Fiona's titles and copy", async () => {
    const m = await import("../tgcloud/lib/ui.js");
    expect(m.targetNotFoundRich("@ghost")).toContain("#### ❌ Target not found");
    expect(m.targetNotFoundRich("@ghost")).toContain("Couldn't resolve `@ghost`");
    expect(m.broadcastProgressRich(12)).toContain("#### 📢 Broadcast in progress");
    expect(m.unavailableRich("hclaim")).toContain("#### ⚠️ Claim unavailable");
    expect(m.unavailableRich("claim")).toContain("Please retry shortly.");
  });
});

describe("delete and premium admin cards", () => {
  it("keep Fiona's titles and copy", async () => {
    const m = await import("../tgcloud/lib/ui.js");
    expect(m.deleteCharacterPromptRich("Hanako")).toContain("#### 🗑️ DELETE CHARACTER");
    expect(m.characterDeletedRich("Hanako")).toContain("#### 🗑️ Character deleted");
    expect(m.deletionCancelledRich()).toContain("Nothing was deleted.");
    expect(m.premiumRevokePromptRich("Ada", "Gold")).toContain("#### 🚫 Confirm revoke");
    expect(m.premiumRevokedRich("Ada")).toContain("#### 🚫 PREMIUM REVOKED");
    expect(m.premiumStatusRich({ name: "Ada", tierLabel: null })).toContain("No active premium.");
    expect(m.premiumStatusRich({ name: "Ada", tierLabel: "Gold", until: "2027-01-01 00:00 UTC" })).toContain("#### 👑 Premium status");
    expect(m.premiumStatsRich(3, [{ label: "Gold", count: 2 }])).toContain("#### 📊 Premium stats");
  });
});

describe("character update card", () => {
  it("shows changed fields like Fiona's CHARACTER UPDATED card", async () => {
    const m = await import("../tgcloud/lib/ui.js");
    const out = m.characterUpdatedRich(42, [{ label: "name", old: "Old", new: "New" }]);
    expect(out).toContain("#### ✅ CHARACTER UPDATED");
    expect(out).toContain("Character #42 updated!");
    expect(out).toContain("`name`");
    expect(m.updateCancelledRich(42)).toContain("#### ℹ️ Update cancelled");
  });
});

describe("admin credit and runtime health cards", () => {
  it("keep Fiona's titles and copy", async () => {
    const m = await import("../tgcloud/lib/ui.js");
    const credit = m.adminCreditRich({ targetName: "Ada", targetId: 7, added: "💰 +25,000 Coins", coins: 1200, stars: 3 });
    expect(credit).toContain("#### ⚡ Admin credit");
    expect(credit).toContain("👤 **Target:** Ada (`7`)");
    expect(credit).toContain("✨ **Updated:** 💰 +25,000 Coins");
    expect(credit).toContain("💰 **Coins:** `1,200`");
    expect(credit).toContain("⭐ **Stars:** `3`");
    const health = m.runtimeHealthRich([["Uptime", "1h"], ["Users", "9"]]);
    expect(health).toContain("#### 📈 Runtime health");
    expect(health).toContain("Sampled just now.");
  });
});

describe("collector powers and roster fallback cards", () => {
  it("keep Fiona's titles and copy", async () => {
    const m = await import("../tgcloud/lib/ui.js");
    const out = m.editCollectorPowersRich("Ada", { moderate: true, spawn: false, chars: false, economy: true });
    expect(out).toContain("#### 🛡️ Edit collector powers");
    expect(out).toContain("✅ **Moderate**");
    expect(out).toContain("⬜ **Spawn**");
    expect(m.unavailableRich("sudolist")).toContain("#### ⚠️ Staff roster unavailable");
  });
});

describe("character update wizard and bulk update", () => {
  it("validates fields and rarity input", async () => {
    const c = await import("../tgcloud/lib/charUpdate.js");
    expect(c.parseRarityInput("1")).toBeTruthy();
    expect(c.parseRarityInput("not-a-rarity-xyz")).toBeNull();
    expect(c.fieldPatch("name", "  Hanako ", null)).toEqual({ name: "Hanako", nameKey: expect.any(String) });
    expect(c.fieldPatch("series", "   ", null)).toBeNull();
    expect(c.fieldPatch("rarity", "x", null)).toBeNull();
    expect(c.fieldPatch("series", "Naruto", null)).toEqual({ series: "Naruto" });
  });

  it("keeps Fiona's wizard, preview and bulk card titles", async () => {
    const m = await import("../tgcloud/lib/ui.js");
    const ch = { id: 5, name: "Hanako", series: "Naruto", rarity: "common" };
    expect(m.updateWizardRich(ch, "Common")).toContain("#### ✏️ Update character");
    expect(m.updatePromptRich("name")).toContain("Send the new name");
    expect(m.updatePreviewRich({ id: 5, field: "Name", oldValue: "A", newValue: "B" })).toContain("#### ✏️ UPDATE CHARACTER");
    expect(m.bulkConfirmRich({ count: 3, skipped: 1, field: "Series", value: "X" })).toContain("#### 📦 CONFIRM BULK UPDATE");
    expect(m.bulkUpdateDoneRich({ updated: 3, skipped: 0, field: "Series", value: "X" })).toContain("#### 📦 BULK UPDATE COMPLETE");
    expect(m.bulkUpdateCancelledRich()).toContain("#### ℹ️ BULK UPDATE CANCELLED");
    expect(m.updateCancelledRich(null)).toContain("No changes were made.");
  });
});

describe("owner premium grant wizard", () => {
  it("keeps Fiona's step titles and grants the chosen term", async () => {
    const m = await import("../tgcloud/lib/ui.js");
    const s = await import("../tgcloud/lib/services.js");
    expect(m.grantStepRich(1, "x")).toContain("#### 🎁 Grant premium — 1/3");
    expect(m.grantStepRich(2, "x")).toContain("#### 🎁 Grant premium — 2/3");
    expect(m.grantStepRich(3, "x")).toContain("#### 🎁 Grant premium — 3/3");
    expect(m.premiumGrantDoneRich({ tierLabel: "Gold", name: "Ada", until: "2027-01-01 00:00 UTC" })).toContain("#### ✅ Done");
    expect(m.grantCancelledRich()).toContain("Nothing was granted.");
    expect(Object.keys(s.GRANT_DURATIONS)).toEqual(["12h", "1d", "7d", "30d"]);
  });
});

describe("upload wizard and staff power cards", () => {
  it("keep Fiona's titles and copy", async () => {
    const m = await import("../tgcloud/lib/ui.js");
    expect(m.uploadStepRich(1, "x")).toContain("#### 🎴 Upload wizard · 1/3");
    expect(m.uploadStepRich(3, "x")).toContain("Upload wizard · 3/3");
    expect(m.uploadReviewRich({ name: "A", series: "B", rarity: "Rare" })).toContain("#### 🔎 Review character details");
    expect(m.uploadCancelledRich()).toContain("No media was downloaded or published.");
    expect(m.uploadFailedRich("x")).toContain("#### ⚠️ Upload failed");
    expect(m.sudoClosedRich()).toContain("#### ℹ️ Sudo controls closed");
    expect(m.staffChangeFailedRich()).toContain("#### ❌ Staff change failed");
    const kb = m.sudoPowersKeyboard(7, { moderate: true, spawn: false, chars: false, economy: false });
    expect(kb.inline_keyboard[0][0]).toEqual({ text: "✅ Moderate", callback_data: "spw:7:moderate" });
  });

  it("the router module loads with the new wizards wired in", async () => {
    const router = await import("../tgcloud/lib/router.js");
    expect(router).toBeTruthy();
  });
});

describe("progress and cancel cards", () => {
  it("keep Fiona's titles and copy", async () => {
    const m = await import("../tgcloud/lib/ui.js");
    expect(m.deletingRich(3)).toContain("#### 🗑️ DELETING");
    expect(m.applyingUpdateRich(3)).toContain("#### ⏳ APPLYING UPDATE");
    expect(m.applyingBulkRich(4)).toContain("#### ⏳ APPLYING BULK UPDATE");
    expect(m.submissionCancelledRich()).toContain("#### ℹ️ Submission cancelled");
    expect(m.giftCancelledRich()).toContain("#### ℹ️ Gift cancelled");
  });
});

describe("owner inspect and adjust wizard cards", () => {
  it("keep Fiona's titles and copy", async () => {
    const m = await import("../tgcloud/lib/ui.js");
    expect(m.userSnapshotRich({ id: 1, name: "Ada", coins: "5", stars: "2", characters: 3, premiumLine: "None (free)" })).toContain("#### 🔎 User snapshot");
    expect(m.adjustPickRich()).toContain("#### 💰 Adjust balance");
    expect(m.adjustPromptRich("amount", "c")).toContain("coins");
    expect(m.adjustConfirmRich({ kind: "b", targetName: "Ada", amount: -5 })).toContain("−**5** stars");
    expect(m.adjustDoneRich({ kind: "c", targetName: "Ada", amount: 25, newBalance: "1K" })).toContain("#### ✅ Done");
    expect(m.adjustCancelledRich()).toContain("Nothing was changed.");
  });
});

describe("start command cards", () => {
  it("private /start matches Fiona's caption, with the bot's own name", async () => {
    const m = await import("../tgcloud/lib/ui.js");
    const out = m.startPrivateCaption({ botName: "Summon Bot", botUsername: "summonbot", pingMs: 3, uptime: "96h 52m 5s" });
    expect(out.startsWith("<b>🌸 Summon Bot</b> ✦ <i>Your Ultimate Waifu Catcher</i>")).toBe(true);
    expect(out).toContain("<b>Konnichiwa!</b> I am <b>Summon Bot</b> ✦");
    expect(out).toContain("I wander through your chats dropping rare waifus &amp; husbandos");
    expect(out).toContain("✦ <b>How To Play</b> ✦");
    expect(out).toContain("• 🎮 <b>Games:</b> Play mini-games via <code>@summonbot games</code>");
    expect(out).toContain("⚡ <b>Latency:</b> <code>3 ms</code>    ⏳ <b>Uptime:</b> <code>96h 52m 5s</code>");
    expect(out).not.toContain("Nyxa");
  });

  it("group /start matches Fiona's caption and names the group", async () => {
    const m = await import("../tgcloud/lib/ui.js");
    const out = m.startGroupCaption({ botName: "Summon Bot", groupTitle: "Lounge" });
    expect(out.startsWith("<b>🌸 Summon Bot</b> ✦ <i>Blooming in Lounge</i>")).toBe(true);
    expect(out).toContain("use <b>/grab character name</b> to capture them!");
    expect(out).toContain("🎴 Use /harem to see your collection");
  });

  it("start buttons follow Fiona's order: Add to Group, Support/Updates, Help, Owner", async () => {
    const m = await import("../tgcloud/lib/ui.js");
    const kb = m.startKeyboard({ botUsername: "summonbot", supportUrl: "https://t.me/s", updatesUrl: "https://t.me/u", ownerId: 6265999542 });
    const rows = kb.inline_keyboard.map((r) => r.map((b) => b.text));
    expect(rows).toEqual([["Add to Group"], ["Support", "Updates"], ["Help", "Language (English)"], ["Owner"]]);
    expect(kb.inline_keyboard[0][0].url).toBe("https://t.me/summonbot?startgroup=true");
    expect(kb.inline_keyboard[2][0].callback_data).toBe("nav:help");
    expect(kb.inline_keyboard[3][0].url).toBe("tg://user?id=6265999542");
  });

  it("buttons without a configured link are left out", async () => {
    const m = await import("../tgcloud/lib/ui.js");
    const kb = m.startKeyboard({ botUsername: "summonbot", supportUrl: "", updatesUrl: "", ownerId: 0 });
    expect(kb.inline_keyboard.map((r) => r.map((b) => b.text))).toEqual([["Add to Group"], ["Help", "Language (English)"]]);
  });
});

describe("ping health card", () => {
  it("shows response time, uptime, memory, CPU and online status", async () => {
    const m = await import("../tgcloud/lib/ui.js");
    const out = m.pingHealthHtml({ responseMs: 12.3456, uptime: "1h 2m 3s", rssMb: 120.04, cpuPct: 4.56 });
    expect(out).toContain("Summon Bot service health");
    expect(out).toContain("Telegram response: <code>12.35 ms</code>");
    expect(out).toContain("Process uptime: <code>1h 2m 3s</code>");
    expect(out).toContain("Memory (RSS): <code>120.0 MB</code>");
    expect(out).toContain("CPU (process): <code>4.6%</code>");
    expect(out).toContain("Online");
  });
});

describe("staff confirm step", () => {
  it("add and remove prompts show confirm and cancel buttons with short callback codes", async () => {
    const m = await import("../tgcloud/lib/ui.js");
    const add = m.staffChangeKeyboard("sc:add:123456789:msce");
    const rm = m.staffChangeKeyboard("sc:rm:123456789");
    expect(add.inline_keyboard[0].map((b) => b.callback_data)).toEqual(["sc:add:123456789:msce", "sc:x"]);
    expect(rm.inline_keyboard[0][0].callback_data).toBe("sc:rm:123456789");
    for (const b of [...add.inline_keyboard[0], ...rm.inline_keyboard[0]]) {
      expect(Buffer.byteLength(b.callback_data, "utf8")).toBeLessThanOrEqual(64);
    }
    expect(m.staffChangePromptRich("add", "Ann", ["moderate", "spawn"])).toContain("Add staff?");
    expect(m.staffChangePromptRich("remove", "Ann")).toContain("Remove staff?");
  });

  it("cancel shows Fiona's card and changes nothing", async () => {
    const m = await import("../tgcloud/lib/ui.js");
    const out = m.staffChangeCancelledRich();
    expect(out).toContain("Staff change cancelled");
    expect(out).toContain("No sudo records were changed.");
  });
});

describe("wizard screens (test hardening)", () => {
  it("upload wizard: progress, cancel button and review card", async () => {
    const m = await import("../tgcloud/lib/ui.js");
    expect(m.uploadStepRich(2, "Send the series.")).toContain("Upload wizard · 2/3");
    expect(m.uploadCancelKeyboard().inline_keyboard[0][0].callback_data).toBe("up:x");
    const review = m.uploadReviewRich({ name: "Mira", series: "Starfall", rarity: "Rare" });
    expect(review).toContain("Review character details");
    expect(review).toContain("Mira");
    expect(review).toContain("Starfall");
    expect(review).toContain("Confirm to add it, or cancel.");
  });

  it("upload done and failed cards name the new character or the reason", async () => {
    const m = await import("../tgcloud/lib/ui.js");
    const done = m.uploadDoneRich({ id: 42, name: "Mira", series: "", rarity: "Rare" });
    expect(done).toContain("Character added");
    expect(done).toContain("—");
    expect(done).toContain("id `42`");
    expect(m.uploadFailedRich("A character with that name already exists.")).toContain("already exists");
  });

  it("inspect prompt asks for an ID or username", async () => {
    const m = await import("../tgcloud/lib/ui.js");
    const out = m.inspectPromptRich();
    expect(out).toContain("Inspect user");
    expect(out).toContain("user ID or @username");
  });

  it("escapes markdown in staff names", async () => {
    const m = await import("../tgcloud/lib/ui.js");
    const out = m.staffChangePromptRich("add", "*Ann*", ["moderate"]);
    expect(out).not.toContain("**Ann**");
    expect(out).toContain("moderate");
  });
});

describe("schema indexes", () => {
  it("every index column resolves to a declared column", async () => {
    const schema = await import("../tgcloud/schema.js");
    const problems: string[] = [];
    for (const [exportName, def] of Object.entries(schema)) {
      const tableDef = def as { __table?: boolean; name?: string; constraints?: Record<string, unknown> };
      if (!tableDef?.__table) continue;
      for (const [key, c] of Object.entries(tableDef.constraints ?? {})) {
        const idx = c as { __index?: boolean; name?: string; columns?: unknown[] };
        if (!idx?.__index) continue;
        if (!idx.columns?.length || idx.columns.some((col) => !col)) problems.push(`${exportName}.${key} (${idx.name})`);
      }
    }
    expect(problems).toEqual([]);
  });
});

describe("help, wallet and gift cards match Fiona's wording", () => {
  it("help home: Command Sanctuary caption", async () => {
    const m = await import("../tgcloud/lib/ui.js");
    const out = m.helpCaption("Summon Bot");
    expect(out.startsWith("<b>🌸 Summon Bot</b> ✦ <i>Command Sanctuary</i>")).toBe(true);
    expect(out).toContain("✨ <b>Welcome to the Command Sanctuary!</b>");
    expect(out).toContain("Choose any category below to view detailed command usage.");
  });

  it("wallet: Collector wallet card in Fiona's layout", async () => {
    const m = await import("../tgcloud/lib/ui.js");
    const out = m.walletRich({ firstName: "Ann", balance: 12500 }, 0, 7);
    expect(out).toContain("#### 👛 Collector wallet");
    expect(out).toContain("👤 **Ann**");
    expect(out).toContain("💰 Coins: `12,500`");
    expect(out).toContain("⭐ Stars: `7`");
    expect(out).toContain("/exchange (min 100)");
  });

  it("daily and weekly gift messages use Fiona's two lines", async () => {
    const m = await import("../tgcloud/lib/ui.js");
    expect(m.dailyGiftCaption({ name: "Ann", amount: 500, total: 9000 })).toBe(
      "🎁 Ann, you received your daily gift!\n💰 +500 coins (Total: 9,000 coins)",
    );
    expect(m.weeklyGiftCaption({ name: "Ann", amount: 2000, total: 11000 })).toBe(
      "🎉 Ann, you received your weekly gift!\n💰 +2,000 coins (Total: 11,000 coins)",
    );
  });
});

describe("help menu matches Fiona's", () => {
  it("menu lists Fiona's 10 help modules, three per row, then Back", async () => {
    const m = await import("../tgcloud/lib/ui.js");
    const kb = m.helpMenuKeyboard();
    const rows = kb.inline_keyboard;
    expect(rows.length).toBe(5);
    expect(rows.slice(0, 3).every((r) => r.length === 3)).toBe(true);
    expect(rows[3].length).toBe(1);
    const labels = rows.slice(0, 4).flat().map((b) => b.text);
    expect(labels).toContain("Catch");
    expect(labels).toContain("Collection");
    expect(rows[4][0].callback_data).toBe("nav:home");
    const modButtons = rows.slice(0, 4).flat();
    expect(modButtons.length).toBe(10);
    expect(modButtons.some((b) => b.callback_data === "waifuhelp:harem")).toBe(true);
  });

  it("module page shows Fiona's header and text, with backticks turned into code", async () => {
    const m = await import("../tgcloud/lib/ui.js");
    const out = m.helpModuleCaption("guess");
    expect(out.startsWith("<b>🎮 Catch</b>\n")).toBe(true);
    expect(out).toContain("<code>/guess &lt;name&gt;</code>");
  });

  it("the AI module is not in the help menu", async () => {
    const m = await import("../tgcloud/lib/ui.js");
    expect(m.helpModuleCaption("chatbot")).toBeNull();
  });
});
