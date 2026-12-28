// @ts-nocheck — exercises the tgcloud Rich-message builders (plain JS, pure).
import { describe, expect, it } from "vitest";
import { card, progressBar, section, statTable, table } from "../tgcloud/lib/rich.js";
import {
  achievementsRich, characterInfoRich, checkspawnRich, helpRich, homeRich,
  leaderboardKeyboard, leaderboardRich, pinfoRich, premiumRich, profileRich,
  questsRich, rarityRich, rankLine, setsRich, standingLine, topRich, tourRich,
  walletRich,
} from "../tgcloud/lib/ui.js";
import { htmlToRich, isHtmlPanel } from "../tgcloud/lib/core.js";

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
    expect(section("Wallet", "💰")).toBe("**💰 Wallet**");
    expect(statTable([["🪙 Coins", "125K"]])).toContain("| 🪙 Coins | 125K |");
    expect(table(["A", "B"], [["1", "2"]])).toContain("| 1 | 2 |");
    expect(card("Title", ["one", "two"])).toBe("**Title**\n> one\n> two");
  });
});

describe("classic HTML panels become rich cards", () => {
  it("turns a title blockquote into the canonical heading", () => {
    expect(htmlToRich("<blockquote><b>Sticker tools</b></blockquote>")).toBe("#### Sticker tools");
  });

  it("never gives a card a second heading", () => {
    const out = htmlToRich(
      "#### 🔍 WordSeek\n<blockquote><b>The ultimate word guessing challenge</b></blockquote>\n<b>How to play</b>\n• Send a word",
    );
    expect(out).toBe("#### 🔍 WordSeek\n> **The ultimate word guessing challenge**\n\n**How to play**\n- Send a word");
  });

  it("keeps an expandable blockquote a callout, never a second heading", () => {
    const out = htmlToRich(
      "<blockquote><b>Sticker info</b></blockquote>\n<blockquote expandable><b>Quick start</b>\n• Send <code>100</code></blockquote>",
    );
    expect(out).toBe("#### Sticker info\n\n> **Quick start**\n> - Send `100`");
  });

  it("never mistakes two bold runs on one line for a title", () => {
    const out = htmlToRich(
      "<blockquote><b>5-letter mode</b>  ·  Level <b>1</b>\n<b>Guesses</b>  0/30</blockquote>",
    );
    expect(out).toBe("> **5-letter mode**  ·  Level **1**\n> **Guesses**  0/30");
  });

  it("keeps a lone bold line a section label, never a second heading", () => {
    expect(htmlToRich("<b>Guess board</b>\n<code>01</code>")).toBe("**Guess board**\n`01`");
  });

  it("turns a body blockquote into a quote block", () => {
    const out = htmlToRich("#### 💬 Secretary\n<blockquote>Groups · <b>ON</b>\nDMs · <b>OFF</b></blockquote>");
    expect(out).toBe("#### 💬 Secretary\n> Groups · **ON**\n> DMs · **OFF**");
  });

  it("converts inline markup and decodes entities", () => {
    const out = htmlToRich('<b>bold</b> · <i>soft</i> · <code>/x &lt;y&gt;</code> · <a href="https://t.me/x">link</a>');
    expect(out).toBe("**bold** · *soft* · `/x <y>` · [link](https://t.me/x)");
  });

  it("turns the classic bullet glyph into a markdown list", () => {
    expect(htmlToRich("• <code>/new</code> for five letters;")).toBe("- `/new` for five letters;");
  });

  it("leaves plain text and real markdown alone", () => {
    expect(isHtmlPanel("just a sentence")).toBe(false);
    expect(isHtmlPanel("#### A heading")).toBe(false);
    expect(htmlToRich("#### A heading")).toBe("#### A heading");
  });

  it("keeps markdown tables inside a quote", () => {
    const out = htmlToRich("| A | B |\n| --- | --- |\n| 1 | 2 |");
    expect(out).toContain("| A | B |");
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
    expect(md).toContain("Premium membership");
    expect(md).toContain("Gold");
    // Fiona's membership line, the expiry and the 10-block term bar.
    expect(md).toContain("Summon Bot Premium** — active");
    expect(md).toMatch(/🟩*⬛* \d+%/);
    // Her perk lines and the tier ladder with claims, odds, coins and stars.
    expect(md).toContain("**💎 Your perks**");
    expect(md).toContain("**🌸 All tiers**");
    expect(md).toContain("| Tier | Claims | Odds | Coins | 30d |");
    expect(md).toContain("| 🥈 Silver | 2× | 2× | +10% | 60 ⭐ |");
    expect(md).toContain("| 👉 🥇 Gold | 3× | 3× | +25% | 120 ⭐ |");
    const free = pinfoRich({ ...user, premiumUntil: 0, premiumTier: "" }, NOW);
    expect(free).toContain("🔴 **Not active**");
    expect(free).toContain("**⭐ What premium unlocks**");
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
    // Fiona's empty collection copy.
    expect(setsRich([])).toContain("Your collection starts here.");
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

describe("Summon Bot typographic kit", () => {
  it("sansBold maps ASCII to mathematical sans-serif bold", async () => {
    const { sansBold } = await import("../tgcloud/lib/rich.js");
    expect(sansBold("Aa1")).toBe("\u{1D5D4}\u{1D5EE}\u{1D7ED}");
    expect(sansBold("✨")).toBe("✨");
  });

  it("sparkBar frames the bar the way Fiona does", async () => {
    const { sparkBar, cardHeading, note } = await import("../tgcloud/lib/rich.js");
    expect(sparkBar(4, 8, 8)).toBe("✨●●●●◦◦◦◦✨");
    expect(sparkBar(99, 10, 4)).toBe("✨●●●●✨");
    expect(note("hi")).toBe("> hi");
  });

  it("the card heading is Fiona's fourth-level heading", async () => {
    const { cardHeading } = await import("../tgcloud/lib/rich.js");
    expect(cardHeading("Wallet", "💰")).toBe("#### 💰 Wallet");
    expect(cardHeading("Plain", "")).toBe("#### Plain");
  });

  it("rich panels open with the canonical heading", () => {
    expect(homeRich(user, true)).toContain("#### ✨🌸 Summon Bot");
    expect(profileRich(user, 63, 18, NOW)).toContain("✨");
    expect(walletRich(user, NOW)).toContain("#### 💰 Wallet");
  });
});

describe("rich panels part 2", () => {
  it("collectionRich renders stats, series progress and cards", async () => {
    const { collectionRich } = await import("../tgcloud/lib/ui_rich.js");
    const md = collectionRich({
      ownerName: "Ada", totalCopies: 9, page: 0, pages: 2, filter: "all",
      seriesProgress: [{ series: "Night Stacks", owned: 2, total: 5 }],
      entries: [{ firstCardId: 7, art: "🌙", name: "Moon Librarian", series: "Night Stacks", rarityEmoji: "💮", rarityLabel: "Special", copies: 2 }],
    });
    expect(md).toContain("Ada's Collection");
    expect(md).toContain("Night Stacks");
    expect(md).toContain("Moon Librarian");
    expect(md).toContain("1 spare");
    expect(collectionRich({ ownerName: "Ada", totalCopies: 0, entries: [], page: 0, pages: 1, filter: "all" }))
      .toContain("No cards yet");
  });

  it("marketRich, auctionsRich and gearRich build tables", async () => {
    const { marketRich, auctionsRich, gearRich } = await import("../tgcloud/lib/ui_rich.js");
    expect(marketRich([])).toContain("No listings");
    expect(marketRich([{ id: 1, art: "🦊", name: "Velvet Fox", rarityEmoji: "🔵", rarityLabel: "Rare", price: 60000 }]))
      .toContain("Velvet Fox");
    expect(auctionsRich([{ id: 2, art: "🌙", name: "Moon", currentBid: 0, startPrice: 40000, left: 3600 }]))
      .toContain("Live auctions");
    expect(auctionsRich([{ id: 2, art: "🌙", name: "Moon", currentBid: 0, startPrice: 40000, left: 3600 }]))
      .toContain("Tap a button to open an auction");
    expect(auctionsRich([])).toContain("No live auctions right now");
    const gear = gearRich({ premium: true, items: [{ emoji: "💣", name: "Bomb", cost: 100000, uses: 1, max: 1, owned: 0, desc: "Steal a card" }] });
    expect(gear).toContain("FREE");
    expect(gear).toContain("Steal a card");
  });

  it("inventoryRich, sipsRich, shopRich and commandsRich render", async () => {
    const { inventoryRich, sipsRich, shopRich, commandsRich } = await import("../tgcloud/lib/ui_rich.js");
    expect(inventoryRich({ rows: [], premium: false })).toContain("Empty");
    expect(inventoryRich({ rows: [{ emoji: "💣", name: "Bomb", uses: 2, hours: 5 }], premium: true })).toContain("×2");
    expect(sipsRich({ query: "moon", results: 1, slice: [{ art: "🌙", name: "Moon", series: "Night", rarityEmoji: "💮", rarityLabel: "Special", owned: 1 }], page: 0, pages: 1, offset: 0 }))
      .toContain("Moon");
    expect(shopRich({ balance: 5000, premium: false, rarities: [{ emoji: "⚪", label: "Common", price: 15000, basePrice: 15000 }] }))
      .toContain("Common");
    expect(commandsRich([{ title: "Collecting", emoji: "🎴", items: [["collection", "your album"]] }]))
      .toContain("/collection");
  });
});

describe("every panel opens like Fiona's", () => {
  // The reference bot opens every card with ONE heading (an <h4>, which is
  // the fourth heading level) and marks sections with bold labels — there is
  // no spaced-out eyebrow line and never raw classic HTML.
  const PANELS: [string, string][] = [
    ["helpRich(home)", helpRich("home")],
    ["helpRich(play)", helpRich("play")],
    ["helpRich(waifu)", helpRich("waifu")],
    ["walletRich", walletRich(user, NOW)],
    ["profileRich", profileRich(user, 10, 5, NOW)],
    ["premiumRich", premiumRich()],
    ["questsRich", questsRich(user)],
    ["achievementsRich", achievementsRich(new Set(["first_catch"]))],
    ["topRich", topRich([{ firstName: "Ada", balance: 5 }], [{ firstName: "Bo", claims: 3 }])],
    ["homeRich", homeRich(user, true)],
    ["pinfoRich", pinfoRich(user, NOW)],
    ["rarityRich", rarityRich([{ emoji: "🌸", label: "Common", price: 100, weight: 1, count: 2, seasonal: 1 }])],
    ["setsRich", setsRich([{ series: "Series", owned: 3, total: 10, complete: false, bonus: 1 }])],
    ["checkspawnRich", checkspawnRich({ left: 30, group: { title: "Group", members: 3 } })],
    ["tourRich", tourRich(0)],
    ["walletRich(top)", topRich([], [])],
  ];

  for (const [name, body] of PANELS) {
    it(`${name} opens like every other panel`, () => {
      expect(body.split("\n")[0], `${name}: no eyebrow line`).not.toMatch(/^[A-Z][A-Z0-9 &·—-]*$/);
      expect(body).toMatch(/^#### \S/m);                     // the card heading
      expect(body.match(/^#{1,6} /gm)?.length ?? 0, `${name}: exactly one heading`).toBe(1);
      expect(body).not.toMatch(/<b>|<\/b>|<i>|<\/i>|<code>|<blockquote>|<\/blockquote>/);
    });
  }
});

describe("every surface shares the card contract", () => {
  /** One heading (Fiona's <h4> level), no eyebrow line, no raw HTML. */
  function expectCardContract(markdown: string, label: string) {
    const headings = markdown.match(/^#{1,6} /gm) ?? [];
    expect(headings.length, `${label}: exactly one heading`).toBe(1);
    expect(markdown, `${label}: the heading must be an emoji title`).toMatch(/^#### \S/m);
    expect(markdown.split("\n")[0], `${label}: no eyebrow line`).not.toMatch(/^[A-Z][A-Z0-9 &·—-]*$/);
    expect(markdown, `${label}: no raw HTML`).not.toMatch(/<blockquote>|<b>|<i>|<code>|<a href/);
    expect(markdown, `${label}: no leftover entities`).not.toContain('&lt;');
  }

  it("holds for every Summon panel", async () => {
    const ui = await import("../tgcloud/lib/ui.js");
    const panels = {
      home: ui.homeRich(user, true),
      profile: ui.profileRich(user, 63, 18, NOW),
      wallet: ui.walletRich(user, NOW),
      premium: ui.premiumRich(),
      pinfo: ui.pinfoRich(user, NOW),
      top: ui.topRich([{ firstName: "Ada", balance: 10 }], [{ firstName: "Bo", claims: 3 }]),
      rarity: ui.rarityRich([{ emoji: "✨", label: "Rare", price: 100, weight: 10, count: 3, seasonal: 1 }]),
      sets: ui.setsRich([{ series: "Night Stacks", owned: 1, total: 2, complete: false, bonus: 100 }]),
      quests: ui.questsRich({ questCatch: 1, questMsgs: 2, questCatchClaimed: false, questMsgsClaimed: false }),
      achievements: ui.achievementsRich(new Set(["first_catch"])),
      help: ui.helpRich("home"),
      tour: ui.tourRich(0),
      checkspawn: ui.checkspawnRich({ spawn: { name: "Ada", art: "✨", rarity: "rare" }, left: 60, group: { spawnSeconds: 120 } }),
    };
    for (const [label, markdown] of Object.entries(panels)) expectCardContract(markdown, label);
  });

  it("holds for every Waifu panel", async () => {
    const { collectionRich, marketRich, auctionsRich, gearRich, inventoryRich, sipsRich, shopRich, commandsRich } =
      await import("../tgcloud/lib/ui_rich.js");
    const panels = {
      collection: collectionRich({
        ownerName: "Ada", totalCopies: 9, page: 0, pages: 2, filter: "all",
        seriesProgress: [{ series: "Night Stacks", owned: 2, total: 5 }],
        entries: [{ firstCardId: 1, name: "Ada", series: "Night Stacks", rarityEmoji: "✨", rarityLabel: "Rare", art: "✨", copies: 2 }],
      }),
      market: marketRich([{ id: 1, name: "Ada", rarityEmoji: "✨", rarityLabel: "Rare", price: 100, art: "✨" }]),
      auctions: auctionsRich([{ id: 1, name: "Ada", rarityEmoji: "✨", rarityLabel: "Rare", currentBid: 100, left: 60, art: "✨" }]),
      gear: gearRich({ items: [{ emoji: "🧲", name: "Magnet", cost: 100, uses: 5, owned: 1, max: 3, desc: "Better draws" }], premium: false }),
      inventory: inventoryRich({ rows: [{ emoji: "🧲", name: "Magnet", uses: 3, hours: 12 }], premium: false }),
      sips: sipsRich({
        query: "a", results: 1, page: 0, pages: 1, owned: 0, offset: 0,
        slice: [{ id: 1, name: "Ada", series: "Night Stacks", rarityEmoji: "✨", rarityLabel: "Rare", art: "✨" }],
      }),
      shop: shopRich({ balance: 100, premium: false, rarities: [{ emoji: "✨", label: "Rare", price: 100, basePrice: 100 }] }),
      commands: commandsRich([{ title: "Play", emoji: "🎮", items: [["help", "Guide"]] }]),
    };
    for (const [label, markdown] of Object.entries(panels)) expectCardContract(markdown, label);
  });
});

describe("the sticker cards", () => {
  const info = {
    fileId: "AgADfile", fileUniqueId: "BAADunique", setName: "MyPack", emoji: "😀",
    kind: "static", width: 512, height: 512, mimeType: "image/webp", fileSize: 2048,
  };

  it("shows the information card as a card", async () => {
    const { stickerInfoCard } = await import("../tgcloud/lib/stickers.js");
    const markdown = htmlToRich(stickerInfoCard(info));
    expect(markdown).toContain("#### 🎨 Sticker information");
    expect(markdown.match(/^#{1,6} /gm)?.length ?? 0).toBe(1);
    expect(markdown).toContain("**Format** · Static sticker");
    expect(markdown).toContain("**Dimensions** · `512 × 512`");
    // Fiona writes the pack as code text — the pack link lives on the button.
    expect(markdown).toContain("**Pack** · `MyPack`");
    expect(markdown).not.toMatch(/<blockquote>|<b>|<i>|<code>/);
  });

  it("shows the ID card with the file IDs, exactly as Fiona writes it", async () => {
    const { stickerIdCard } = await import("../tgcloud/lib/stickers.js");
    const markdown = htmlToRich(stickerIdCard(info));
    expect(markdown).toContain("#### 🆔 Sticker IDs");
    expect(markdown.match(/^#{1,6} /gm)?.length ?? 0).toBe(1);
    expect(markdown).toContain("**File ID**");
    expect(markdown).toContain("`AgADfile`");
    expect(markdown).toContain("**Unique ID**");
    expect(markdown).toContain("`BAADunique`");
  });
});

describe("Fiona's leaderboard card", () => {
  it("keeps her heading, subtitle quote, standing callout and rows", () => {
    const md = leaderboardRich({
      title: "GLOBAL COLLECTOR RANK",
      subtitle: "The top 10 Summon collectors",
      rows: [rankLine(0, "Ada", "1,234"), rankLine(1, "Bo", "900")],
      standing: standingLine({ position: 3, total: 50, value: "1,234", symbol: "💠", noun: "cards" }),
      empty: "No collectors yet. Be the first to claim the crown!",
      footer: "Every character counts. Keep collecting and climb the leaderboard! ✨",
    });
    expect(md.split("\n")[0]).toBe("#### 🏆 GLOBAL COLLECTOR RANK");
    expect(md).toContain("> _The top 10 Summon collectors_");
    expect(md).toContain("> 🎉 **You are in the top 10** — 💠 `1,234` cards");
    // The standing callout and the ranked rows are two separate quotes.
    expect(md).toContain("\n\n> 🥇 **Ada** · **1,234**");
    expect(md).toContain("> 🥈 **Bo** · **900**");
    expect(md).toContain("_Every character counts. Keep collecting and climb the leaderboard! ✨_");
    expect(md.match(/^#{1,6} /gm)?.length ?? 0).toBe(1);
  });

  it("writes the empty state with her blossom and italic copy", () => {
    const md = leaderboardRich({
      title: "COIN CHAMPIONS",
      subtitle: "The richest collectors",
      rows: [],
      empty: "No coin rankings available yet.",
      footer: "Keep playing to stack up more coins 💸",
    });
    expect(md).toContain("🌸 _No coin rankings available yet._");
    expect(md).not.toContain("> 🥇");
  });

  it("marks the viewer with her pointing finger", () => {
    expect(rankLine(0, "Ada", "10", true)).toContain("👉 **Ada** _(you)_");
  });

  it("gives the standing line the exact-rank wording below the top 10", () => {
    expect(standingLine({ position: 42, total: 500, value: "12", symbol: "💰", noun: "coins" }))
      .toBe("🎯 **Your rank:** `#42` of `500` · 💰 `12` coins");
  });

  it("uses her small-caps tab buttons with her icons", () => {
    const kb = leaderboardKeyboard("cards");
    const flat = kb.inline_keyboard.flat();
    expect(flat[0].text).toBe("✓ ᴄᴏʟʟᴇᴄᴛᴏʀꜱ");
    expect(flat[0].callback_data).toBe("lb:cards");
    expect(flat[0].style).toBe("success");
    expect(flat[1].text).toBe("ɢʀᴏᴜᴘꜱ");
    expect(flat[1].style).toBe("primary");
    expect(flat[2].text).toBe("ᴄᴏɪɴꜱ");
    expect(flat[3].text).toBe("ꜱᴛᴀʀꜱ");
    // Every tab carries one of Fiona's premium icons.
    for (const button of flat.slice(0, 4)) expect(button.icon_custom_emoji_id).toMatch(/^\d+$/);
  });
});

describe("Fiona's premium panels", () => {
  it("lists the tiers the way her picker does", () => {
    const md = premiumRich();
    expect(md.split("\n")[0]).toBe("#### 👑 Summon Bot Premium");
    expect(md).toContain("Pick a tier — Telegram opens its ⭐ payment sheet for you. Every tier runs 30 days and extends your active term.");
    expect(md).toContain("Higher tier is kept; you never get demoted.");
    expect(md).toContain("🥈 **Silver** — `60 ⭐` / 30 days");
    expect(md).toContain("**Included in every tier**");
    expect(md).toContain("🎁 **Free store items** — market purchases cost 0 coins");
    expect(md.match(/^#{1,6} /gm)?.length ?? 0).toBe(1);
  });

  it("keeps her perk lines on the membership card", () => {
    const md = pinfoRich(user, NOW);
    expect(md).toContain("🎁 **Free store items** — market purchases cost 0 coins");
    expect(md).toContain("🎲 **3× daily claims** — /hclaim up to 3 times per day");
    expect(md).toContain("🌟 **High rarity claims only**");
    expect(md).toContain("🍀 **3× high-rarity odds**");
    expect(md).toContain("💰 **+25% coins** — boosted spin and weekly coin payouts");
  });
});

describe("Fiona's character card", () => {
  it("keeps her heading, label quote and footer", () => {
    const html = characterInfoRich({
      name: "Ada", anime: "Summon", rarity: "✨ Legendary", id: "12",
      heading: "Character Info", icon: "🔍",
      extra: ["🎴 <b>Caught</b> · 3 times globally"],
      footer: "<p><i>Tap the button below to find collectors who own this character.</i></p>",
    });
    expect(html).toContain("<h4>🔍 Character Info</h4>");
    expect(html).toContain("<b>Name</b> · <b>Ada</b>");
    expect(html).toContain("<b>Anime</b> · Summon");
    expect(html).toContain("<b>Rarity</b> · <b>✨ Legendary</b>");
    expect(html).toContain("<b>ID</b> · <code>#12</code>");
    expect(html).toContain("🎴 <b>Caught</b> · 3 times globally");
    expect(html).toContain("Tap the button below to find collectors who own this character.");
    // The collector line is only there when a collector is known.
    expect(html).not.toContain("Collector");
  });

  it("adds the owning-collector line when the card knows one", () => {
    const html = characterInfoRich({
      name: "Ada", anime: "Summon", rarity: "✨ Legendary", id: "12",
      heading: "Waifu Character Card", icon: "🎴",
      collector: { id: 7, name: "Bo", count: 3 },
    });
    expect(html).toContain("<b>Collector</b> · <a href=\"tg://user?id=7\">Bo</a> · <code>×3</code>");
  });

  it("becomes a markdown card in the rich lane", () => {
    const html = characterInfoRich({
      name: "Ada", anime: "Summon", rarity: "✨ Legendary", id: "12",
      heading: "Character Info", icon: "🔍",
    });
    const md = htmlToRich(html);
    expect(md.split("\n")[0]).toBe("#### 🔍 Character Info");
    expect(md).toContain("> 👤 **Name** · **Ada**");
    expect(md).toContain("> 🎌 **Anime** · Summon");
    expect(md).toContain("> 🔢 **ID** · `#12`");
    expect(md.match(/^#{1,6} /gm)?.length ?? 0).toBe(1);
  });
});

describe("Collection Sets dashboard", () => {
  it("renderSetsPanel filters tabs and keeps the pager inside the card", async () => {
    const { renderSetsPanel } = await import("../tgcloud/lib/panels.js");
    const progress = [
      { series: "River Mile", owned: 3, total: 6, complete: false, bonus: 15_000 },
      { series: "Night Market", owned: 4, total: 4, complete: true, bonus: 9_000 },
    ];
    const inProgress = renderSetsPanel(progress, "progress", 0);
    expect(inProgress.text).toContain("River Mile");
    expect(inProgress.text).not.toContain("Night Market");
    expect(inProgress.text).toContain("In progress");
    const done = renderSetsPanel(progress, "completed", 0);
    expect(done.text).toContain("Night Market");
    expect(done.text).not.toContain("River Mile");
    const all = JSON.stringify(renderSetsPanel(progress, "all", 0).keyboard);
    expect(all).toContain("sets:all:0");
    expect(all).toContain("sets:progress:0");
    expect(all).toContain("sets:completed:0");
  });
});
