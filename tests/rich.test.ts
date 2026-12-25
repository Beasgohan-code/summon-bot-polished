// @ts-nocheck — exercises the tgcloud Rich-message builders (plain JS, pure).
import { describe, expect, it } from "vitest";
import { card, progressBar, section, statTable, table } from "../tgcloud/lib/rich.js";
import {
  achievementsRich, checkspawnRich, helpRich, homeRich, pinfoRich, premiumRich,
  profileRich, questsRich, rarityRich, setsRich, topRich, tourRich, walletRich,
} from "../tgcloud/lib/ui.js";
import { ensureEyebrow, htmlToRich, isHtmlPanel } from "../tgcloud/lib/core.js";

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

describe("classic HTML panels become rich cards", () => {
  it("turns a title blockquote into the canonical heading", () => {
    expect(htmlToRich("<blockquote><b>Sticker tools</b></blockquote>")).toBe("## Sticker tools");
  });

  it("never gives a card a second heading", () => {
    const out = htmlToRich(
      "## 🔍 WordSeek\n<blockquote><b>The ultimate word guessing challenge</b></blockquote>\n<b>How to play</b>\n• Send a word",
    );
    expect(out).toBe("## 🔍 WordSeek\n> **The ultimate word guessing challenge**\n\n### How to play\n- Send a word");
  });

  it("keeps an expandable blockquote a callout, never a second heading", () => {
    const out = htmlToRich(
      "<blockquote><b>Sticker info</b></blockquote>\n<blockquote expandable><b>Quick start</b>\n• Send <code>100</code></blockquote>",
    );
    expect(out).toBe("## Sticker info\n\n> **Quick start**\n> - Send `100`");
  });

  it("never mistakes two bold runs on one line for a title", () => {
    const out = htmlToRich(
      "<blockquote><b>5-letter mode</b>  ·  Level <b>1</b>\n<b>Guesses</b>  0/30</blockquote>",
    );
    expect(out).toBe("> **5-letter mode**  ·  Level **1**\n> **Guesses**  0/30");
  });

  it("lifts a lone bold line into a section heading", () => {
    expect(htmlToRich("<b>Guess board</b>\n<code>01</code>")).toBe("### Guess board\n`01`");
  });

  it("turns a body blockquote into a quote block", () => {
    const out = htmlToRich("## 💬 Secretary\n<blockquote>Groups · <b>ON</b>\nDMs · <b>OFF</b></blockquote>");
    expect(out).toBe("## 💬 Secretary\n> Groups · **ON**\n> DMs · **OFF**");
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
    expect(isHtmlPanel("## A heading")).toBe(false);
    expect(htmlToRich("## A heading")).toBe("## A heading");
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
    expect(md).toContain("Expires");
    // Fiona shows how much of the 30-day term is left, and the whole ladder.
    expect(md).toMatch(/🟩*⬛* \d+%/);
    expect(md).toContain("All tiers");
    expect(md).toContain("Silver");
    expect(md).toContain("Diamond");
    const free = pinfoRich({ ...user, premiumUntil: 0, premiumTier: "" }, NOW);
    expect(free).toContain("none");
    expect(free).toContain("What premium unlocks");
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

describe("Nyxa typographic kit", () => {
  it("sansBold maps ASCII to mathematical sans-serif bold", async () => {
    const { sansBold } = await import("../tgcloud/lib/rich.js");
    expect(sansBold("Aa1")).toBe("\u{1D5D4}\u{1D5EE}\u{1D7ED}");
    expect(sansBold("✨")).toBe("✨");
  });

  it("eyebrow tracks letters and sparkBar frames the bar", async () => {
    const { eyebrow, sparkBar, cardHeading, note } = await import("../tgcloud/lib/rich.js");
    expect(eyebrow("album")).toBe("A L B U M");
    expect(sparkBar(4, 8, 8)).toBe("✨●●●●○○○○✨ 4/8");
    expect(sparkBar(99, 10, 4)).toBe("✨●●●●✨ 10/10");
    expect(cardHeading("Wallet", "💰")).toBe("## 💰 Wallet");
    expect(cardHeading("Plain", "")).toBe("## Plain");
    expect(note("hi")).toBe("> hi");
  });

  it("rich panels open with an eyebrow + canonical heading", () => {
    expect(homeRich(user, true)).toContain("W A I F U   C O L L E C T O R");
    expect(profileRich(user, 63, 18, NOW)).toContain("✨");
    expect(walletRich(user, NOW)).toContain("## 💰 Wallet");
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
      .toContain("starts 40K");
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

describe("one look for every panel", () => {
  // Every panel builder must open the same way: a spaced-out eyebrow, then a
  // "## Emoji Title" heading — and never with raw classic HTML.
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
    ["setsRich", setsRich([{ name: "Series", caught: 3, total: 10 }])],
    ["checkspawnRich", checkspawnRich({ left: 30, group: { title: "Group", members: 3 } })],
    ["tourRich", tourRich(0)],
    ["walletRich(top)", topRich([], [])],
  ];

  for (const [name, body] of PANELS) {
    it(`${name} opens like every other panel`, () => {
      const eyebrowLine = body.split('\n')[0];
      expect(eyebrowLine).toMatch(/^[A-Z][A-Z0-9 &·—-]*$/);  // eyebrow line
      expect(eyebrowLine).toMatch(/ [A-Z]/);                 // letters are spaced out
      expect(body).toMatch(/^## \S/m);                       // card heading
      expect(body).not.toMatch(/<b>|<\/b>|<i>|<\/i>|<code>|<blockquote>|<\/blockquote>/);
    });
  }
});

describe("the shared card opening", () => {
  it("derives the eyebrow from the card title", () => {
    expect(ensureEyebrow("## 🔍 WordSeek\n> body")).toBe("W O R D S E E K\n## 🔍 WordSeek\n> body");
    expect(ensureEyebrow("## ⚡ Automation · Control center\n> body"))
      .toBe("A U T O M A T I O N   C O N T R O L   C E N T E R\n## ⚡ Automation · Control center\n> body");
  });

  it("leaves a card that already has an eyebrow alone", () => {
    const card = "W A L L E T\n## 💰 Wallet\n| Metric | Value |";
    expect(ensureEyebrow(card)).toBe(card);
  });

  it("leaves plain text alone", () => {
    expect(ensureEyebrow("Cancelled.")).toBe("Cancelled.");
    expect(ensureEyebrow("")).toBe("");
  });
});

describe("every surface shares the card contract", () => {
  /** The shared opening: spaced eyebrow, one `## Emoji Title` heading. */
  function expectCardContract(markdown: string, label: string) {
    const lines = markdown.split("\n");
    expect(lines[0], `${label}: the eyebrow must be the spaced label`).toMatch(/^[A-Z][A-Z0-9 &·—-]*$/);
    const headings = markdown.match(/^## /gm) ?? [];
    expect(headings.length, `${label}: exactly one heading`).toBe(1);
    expect(markdown, `${label}: the heading must be an emoji title`).toMatch(/^## \S/m);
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
    const markdown = ensureEyebrow(htmlToRich(stickerInfoCard(info)));
    expect(markdown.split("\n")[0]).toBe("S T I C K E R   T O O L S");
    expect(markdown).toContain("## 🏷️ Sticker information");
    expect(markdown.match(/^## /gm)?.length ?? 0).toBe(1);
    expect(markdown).toContain("**Format** · Static sticker");
    expect(markdown).toContain("[MyPack](https://t.me/addstickers/MyPack)");
    expect(markdown).not.toMatch(/<blockquote>|<b>|<i>|<code>/);
  });

  it("shows the ID card with the file IDs, and the pack as a subordinate callout", async () => {
    const { stickerIdCard } = await import("../tgcloud/lib/stickers.js");
    const markdown = ensureEyebrow(htmlToRich(stickerIdCard(info)));
    expect(markdown).toContain("## 🏷️ Sticker IDs");
    expect(markdown.match(/^## /gm)?.length ?? 0).toBe(1);
    expect(markdown).toContain("`AgADfile`");
    expect(markdown).toContain("`BAADunique`");
    expect(markdown).toContain("**Pack** · MyPack");
  });
});
