"use strict";
/* Summon Bot Mini App — hosted on Telegram Serverless (tgcloud static).
   Talks to tgcloud/endpoints/* via Telegram.WebApp.Serverless.call().
   Opened outside Telegram it falls back to a read-only demo preview. */
const tg = window.Telegram?.WebApp;
const INIT_DATA = tg?.initData || "";
const DEMO = !INIT_DATA;
const $ = (id) => document.getElementById(id);
const fmt = (n) => n.toLocaleString("en-US");

if (tg) {
  tg.ready();
  tg.expand();
  if (DEMO) $("demoBanner").classList.remove("hidden");
}

const DEMO_ME = { firstName: "Demo Collector", balance: 125000, premium: true, premiumTier: "gold", streak: 6, bestStreak: 12, claims: 47, cards: 63, unique: 18, lastDaily: 0 };
const DEMO_COLLECTION = [
  { characterId: 1, name: "Moon Librarian", series: "Night Stacks", rarity: "special", rarityLabel: "Special Edition", rarityEmoji: "💮", art: "🌙", photo: null, copies: 2, firstCardId: 101, spareValue: 5000 },
  { characterId: 2, name: "Velvet Fox", series: "Glass Market", rarity: "rare", rarityLabel: "Rare", rarityEmoji: "🔵", art: "🦊", photo: null, copies: 1, firstCardId: 102 },
  { characterId: 3, name: "Eclipse Saint", series: "Daybreak", rarity: "mythic", rarityLabel: "Mythic Edition", rarityEmoji: "🛸", art: "🌒", photo: null, copies: 1, firstCardId: 103 },
  { characterId: 4, name: "Pebble Scout", series: "Road Lanterns", rarity: "common", rarityLabel: "Common", rarityEmoji: "⚪", art: "🪨", photo: null, copies: 4, firstCardId: 104, spareValue: 1500 },
];
const DEMO_SHOP = { balance: 125000, premium: true, rarities: [
  { key: "common", label: "Common", emoji: "⚪", price: 13500, basePrice: 15000 },
  { key: "rare", label: "Rare", emoji: "🔵", price: 22500, basePrice: 25000 },
  { key: "special", label: "Special Edition", emoji: "💮", price: 45000, basePrice: 50000 },
  { key: "legendary", label: "Legendary", emoji: "⭐", price: 81000, basePrice: 90000 },
  { key: "mythic", label: "Mythic Edition", emoji: "🛸", price: 135000, basePrice: 150000 },
] };
const DEMO_MARKET = { items: [{ listingId: 1, price: 60000, name: "Velvet Fox", series: "Glass Market", rarity: "rare", art: "🦊", mine: false }] };
const DEMO_AUCTIONS = { items: [{ auctionId: 1, name: "Moon Librarian", rarity: "special", art: "🌙", startPrice: 40000, currentBid: 55000, endsAt: Math.floor(Date.now() / 1000) + 22 * 3600, mine: false }] };
const DEMO_MEM_FACES = [1, 2, 3, 4, 5, 6, 1, 2, 3, 4, 5, 6];
const DEMO_MEM_CHARS = {
  1: { name: "Moon Librarian", art: "🌙", rarity: "special", series: "Night Stacks" },
  2: { name: "Velvet Fox", art: "🦊", rarity: "rare", series: "Glass Market" },
  3: { name: "Eclipse Saint", art: "🌒", rarity: "mythic", series: "Daybreak" },
  4: { name: "Pebble Scout", art: "🪨", rarity: "common", series: "Road Lanterns" },
  5: { name: "Nova Dancer", art: "🌠", rarity: "celestial", series: "Cinder Court" },
  6: { name: "Gilded Heir", art: "💎", rarity: "luxury", series: "Glass Market" },
};
const demoMem = { open: null, matched: new Set(), moves: 0 };
const DEMO_TOP = { items: [
  { id: 1, name: "Ada", balance: 2400000, claims: 310 },
  { id: 2, name: "Grace", balance: 1800000, claims: 205 },
  { id: 3, name: "You (demo)", balance: 125000, claims: 47 },
] };

async function api(path, opts = {}) {
  const name = path.replace("/api/", "").split("?")[0];
  if (DEMO) {
    if (path === "/api/me") return DEMO_ME;
    if (path.startsWith("/api/collection")) return { balance: DEMO_ME.balance, totalCopies: 8, totalUnique: 4, items: DEMO_COLLECTION };
    if (path === "/api/shop") return DEMO_SHOP;
    if (path === "/api/market") return DEMO_MARKET;
    if (path === "/api/auctions") return DEMO_AUCTIONS;
    if (path === "/api/top") return DEMO_TOP;
    if (path === "/api/daily") return { ok: true, payout: 5000, streak: 7, balance: DEMO_ME.balance + 5000 };
    if (path === "/api/buy") return { ok: true, price: 22500, character: { name: "Velvet Fox", rarity: "rare", art: "🦊" } };
    if (path === "/api/spin") return { ok: true, reward: 500, baseReward: 500, balance: DEMO_ME.balance + 500 };
    if (path === "/api/hclaim") return { ok: true, quota: 3, usedToday: 1, premium: true, character: { id: 9, name: "Nova Dancer", art: "🌠", rarity: "celestial", series: "Cinder Court" } };
    if (path === "/api/weekly") return { ok: true, amount: 2500, balance: DEMO_ME.balance + 2500 };
    if (path === "/api/jackpot") return { ok: true, faces: [6, 6, 5], score: 17, payout: 2000, jackpot: true, playsLeft: 1, balance: DEMO_ME.balance + 2000, minScore: 16 };
    if (path === "/api/gear") return { balance: DEMO_ME.balance, premium: true, stars: 340, exchangeRate: 1000, exchangeMin: 100, items: [
      { key: "bomb", name: "💣 Bomb", desc: "Bomb a player to steal a card", uses: 1, max: 1, cost: 0, owned: 0, expires: 0 },
      { key: "magnet", name: "🧲 Coin magnet", desc: "+2,000🪙 on your next daily", uses: 5, max: 5, cost: 0, owned: 5, expires: Math.floor(Date.now() / 1000) + 20 * 3600 },
    ] };
    if (path === "/api/exchange") return { ok: true, stars: 100, coins: 100000, balance: DEMO_ME.balance + 100000, starsBalance: 240 };
    if (path === "/api/sell") {
      const body = JSON.parse(opts.body || "{}");
      const item = DEMO_COLLECTION.find((x) => x.firstCardId === Number(body.cardId));
      const amount = item?.spareValue ?? 1500;
      if (item && item.copies > 1) item.copies -= 1;
      return { ok: true, amount, characterName: item?.name ?? "Card", copiesLeft: item?.copies ?? 1, balance: DEMO_ME.balance + amount };
    }
    if (path === "/api/quizdeal") return { ok: true, questionId: "demo1", art: "🦊", photo: null, rarity: "rare", rarityEmoji: "🔵", rarityLabel: "Rare", series: "Glass Market", options: ["Velvet Fox", "Moon Librarian", "Pebble Scout", "Eclipse Saint"] };
    if (path === "/api/quizanswer") {
      const body = JSON.parse(opts.body || "{}");
      const correct = body.optionIndex === 0;
      return { ok: true, correct, correctName: "Velvet Fox", streak: correct ? 1 : 0, payout: correct ? 150 : 0, balance: DEMO_ME.balance };
    }
    if (path === "/api/memorydeal") { demoMem.open = null; demoMem.matched = new Set(); demoMem.moves = 0; return { ok: true, gameId: "demo", pairs: 6, tiles: 12 }; }
    if (path === "/api/memoryflip") {
      const body = JSON.parse(opts.body || "{}");
      const pos = Number(body.pos);
      if (demoMem.matched.has(pos)) return { ok: false, reason: "already" };
      const face = DEMO_MEM_FACES[pos];
      const ch = DEMO_MEM_CHARS[face];
      const base = { ok: true, pos, character: { id: face, name: ch.name, art: ch.art, photo: null, rarity: ch.rarity, series: ch.series } };
      if (demoMem.open === null || demoMem.open === pos) { demoMem.open = pos; return { ...base, first: true, matchedNow: false, moves: demoMem.moves, pairsLeft: 6 - demoMem.matched.size / 2, complete: false, payout: 0 }; }
      demoMem.moves += 1;
      const matchedNow = DEMO_MEM_FACES[demoMem.open] === face;
      if (matchedNow) { demoMem.matched.add(demoMem.open); demoMem.matched.add(pos); }
      demoMem.open = null;
      const complete = demoMem.matched.size === 12;
      return { ...base, first: false, matchedNow, moves: demoMem.moves, pairsLeft: 6 - demoMem.matched.size / 2, complete, payout: complete ? 850 : 0, balance: DEMO_ME.balance + (complete ? 850 : 0), capped: false };
    }
    if (path === "/api/reel") return { ok: true, symbols: [{ key: "luxury", label: "Luxury", emoji: "💎" }, { key: "luxury", label: "Luxury", emoji: "💎" }, { key: "common", label: "Common", emoji: "⚪" }], payout: 120, rawPayout: 120, playsLeft: 14, balance: DEMO_ME.balance + 120, capped: false };
    if (path === "/api/calendar") {
      const body = JSON.parse(opts.body || "{}");
      const rewards = [1000, 1500, 2000, 2500, 3000, 4000, 10000];
      if (body.claim) return { ok: true, amount: 1000, already: false, balance: DEMO_ME.balance + 1000, dayIndex: 0, claimedToday: true, rewards, nextReward: 1500 };
      return { ok: true, amount: 0, already: false, balance: DEMO_ME.balance, dayIndex: -1, claimedToday: false, rewards, nextReward: 1000 };
    }
    if (path === "/api/achievements") {
      const body = JSON.parse(opts.body || "{}");
      const items = [
        { key: "first_catch", label: "First catch", reward: 500, unlocked: true, claimed: !!body.key },
        { key: "catch_50", label: "Fifty catches", reward: 3000, unlocked: false, claimed: false },
        { key: "rich", label: "100k purse", reward: 2000, unlocked: true, claimed: false },
      ];
      return { ok: true, balance: DEMO_ME.balance, claimedNow: body.key ? { key: body.key, reward: 500 } : null, items };
    }
    if (path === "/api/level") {
      const body = JSON.parse(opts.body || "{}");
      const milestones = [
        { level: 3, coins: 2000, stars: 0, claimed: !!body.claim, reachable: true },
        { level: 5, coins: 5000, stars: 25, claimed: false, reachable: true },
        { level: 8, coins: 10000, stars: 0, claimed: false, reachable: false },
      ];
      return { ok: true, milestone: body.claim ? { level: 3, coins: 2000, stars: 0 } : null, balance: DEMO_ME.balance, stars: 340, level: 6, score: 210, intoLevel: 10, span: 88, claimedLevel: body.claim ? 3 : 0, milestones };
    }
    return {};
  }
  // Telegram Serverless bridge — initData is verified by the platform,
  // so no tokens/headers are ever handled in the page.
  const bridge = tg?.Serverless;
  if (!bridge?.call) throw new Error("Serverless bridge unavailable — open this Mini App inside Telegram.");
  const input = {};
  const qIndex = path.indexOf("?");
  if (qIndex >= 0) {
    for (const [k, v] of new URLSearchParams(path.slice(qIndex + 1))) input[k] = v;
  }
  if (opts.body) {
    try { Object.assign(input, JSON.parse(opts.body)); } catch { /* ignore */ }
  }
  return new Promise((resolve, reject) => {
    bridge.call(name, input, (err, data) => {
      if (err) {
        const msg = err.description || err.message || "request failed";
        reject(new Error(String(msg).toLowerCase().includes("poor") ? "poor" : msg));
        return;
      }
      resolve(data ?? {});
    });
  });
}

let toastTimer;
function toast(text) {
  const el = $("toast");
  el.textContent = text;
  el.classList.remove("hidden");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.add("hidden"), 2600);
  tg?.HapticFeedback?.notificationOccurred("success");
}

let me = null;
async function renderMe() {
  me = await api("/api/me");
  $("userName").textContent = me.firstName || "Collector";
  $("userSub").textContent = me.premium ? `${me.premiumTier || "Premium"} member 👑` : "waifu collector";
  $("premiumBadge").classList.toggle("hidden", !me.premium);
  $("avatar").textContent = (me.firstName || "C").trim().charAt(0).toUpperCase() || "✨";
  $("balancePill").textContent = `🪙 ${fmt(me.balance)}`;
  $("statCards").textContent = fmt(me.cards);
  $("statUnique").textContent = fmt(me.unique);
  $("statStreak").textContent = me.streak;
  $("statClaims").textContent = fmt(me.claims);
  if (me.firstName) $("heroTitle").textContent = `Welcome back, ${me.firstName} 🌸`;
  const claimedAgo = me.lastDaily ? Date.now() / 1000 - me.lastDaily : Infinity;
  const dailyReady = claimedAgo >= 24 * 3600;
  const btn = $("dailyBtn");
  btn.disabled = DEMO ? false : !dailyReady;
  $("dailyHint").textContent = dailyReady ? "" : "— claimed ✓";
  $("dailyNote").textContent = dailyReady
    ? `🔥 Streak ${me.streak} — claim today to grow it!`
    : `Next daily in ${Math.ceil((24 * 3600 - claimedAgo) / 3600)}h · streak ${me.streak}`;
}

const RARITY_CHIPS = [
  ["all", "✨ All"], ["common", "⚪ Common"], ["rare", "🔵 Rare"], ["special", "💮 Special"],
  ["legendary", "⭐ Legendary"], ["mythic", "🛸 Mythic"], ["valentine", "💝 Valentine"],
  ["summer", "🏖️ Summer"], ["halloween", "🎃 Halloween"], ["christmas", "🎄 Christmas"],
  ["celestial", "🌌 Celestial"], ["limited", "🔮 Limited"],
  ["rainy", "🌧️ Rainy"], ["winter", "❄️ Winter"], ["newyear", "🎇 New Year"],
  ["festival", "🎍 Festival"], ["amv", "🎥 AMV"], ["ecchi", "🔞 Ecchi"], ["luxury", "💎 Luxury"],
];
let activeRarity = "all";

async function renderCollection() {
  const q = $("search").value.trim();
  const data = await api(`/api/collection?rarity=${encodeURIComponent(activeRarity)}&q=${encodeURIComponent(q)}`);
  $("collectionMeta").textContent = `${data.totalUnique} characters · ${data.totalCopies} cards`;
  const grid = $("collectionGrid");
  grid.innerHTML = "";
  $("collectionEmpty").classList.toggle("hidden", data.items.length > 0);
  for (const item of data.items) {
    const div = document.createElement("div");
    div.className = `card r-${item.rarity}`;
    const art = item.photo
      ? `<img class="art" src="${item.photo}" alt="" loading="lazy" />`
      : `<span class="art">${item.art}</span>`;
    div.innerHTML = `${item.copies > 1 ? `<span class="copies">×${item.copies}</span>` : ""}${art}
      <div class="cname">${escape(item.name)}</div>
      <div class="csub">${item.rarityEmoji} ${escape(item.series)}</div>`;
    if (item.copies > 1 && item.spareValue) {
      const btn = document.createElement("button");
      btn.className = "buy-btn sell-spare";
      btn.textContent = `💸 Sell spare +${fmt(item.spareValue)}🪙`;
      btn.addEventListener("click", async () => {
        btn.disabled = true;
        try {
          const res = await api("/api/sell", { method: "POST", body: JSON.stringify({ cardId: item.firstCardId }) });
          toast(`💸 Sold a spare ${res.characterName} +${fmt(res.amount)}🪙`);
          await renderMe();
          await renderCollection();
        } catch (e) {
          btn.disabled = false;
          toast(e.message || "Couldn't sell that spare.");
        }
      });
      div.appendChild(btn);
    }
    grid.appendChild(div);
  }
}

function escape(s) {
  return String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}

async function renderShop() {
  const data = await api("/api/shop");
  $("shopNote").textContent = data.premium ? "· 👑 premium −10% applied" : "";
  const list = $("shopList");
  list.innerHTML = "";
  for (const r of data.rarities) {
    const row = document.createElement("div");
    row.className = "shop-row";
    row.innerHTML = `<span class="emoji">${r.emoji}</span>
      <div class="info"><b>${escape(r.label)}</b><span>${fmt(r.price)}🪙${r.price !== r.basePrice ? ` (was ${fmt(r.basePrice)})` : ""}</span></div>
      <button class="buy-btn">Buy</button>`;
    row.querySelector("button").addEventListener("click", async () => {
      try {
        const res = await api("/api/buy", { method: "POST", body: JSON.stringify({ rarity: r.key }) });
        toast(`🎉 You got ${res.character.art} ${res.character.name}!`);
        await renderMe();
        await renderShop();
        await renderCollection();
      } catch (e) {
        toast(e.message === "poor" ? "Not enough coins 🪙" : "Purchase failed — try in the bot chat.");
      }
    });
    list.appendChild(row);
  }
}

async function renderMarket() {
  const [market, auctions] = await Promise.all([api("/api/market"), api("/api/auctions")]);
  const m = $("marketList");
  m.innerHTML = market.items.length ? "" : `<div class="item"><span class="grow">No listings right now.</span></div>`;
  for (const item of market.items) {
    const div = document.createElement("div");
    div.className = "item";
    div.innerHTML = `<span>${item.art}</span><span class="grow"><b>${escape(item.name)}</b><br><span class="muted">${escape(item.series)} · #${item.listingId}</span></span><span class="price">${fmt(item.price)}🪙</span>`;
    m.appendChild(div);
  }
  const a = $("auctionList");
  a.innerHTML = auctions.items.length ? "" : `<div class="item"><span class="grow">No live auctions.</span></div>`;
  for (const item of auctions.items) {
    const left = Math.max(0, item.endsAt - Date.now() / 1000);
    const hrs = Math.floor(left / 3600);
    const div = document.createElement("div");
    div.className = "item";
    div.innerHTML = `<span>${item.art}</span><span class="grow"><b>${escape(item.name)}</b><br><span class="muted">#${item.auctionId} · ends in ${hrs}h ${Math.floor((left % 3600) / 60)}m</span></span><span class="price">${fmt(item.currentBid || item.startPrice)}🪙</span>`;
    a.appendChild(div);
  }
}

async function renderTop() {
  const data = await api("/api/top");
  const medals = ["🥇", "🥈", "🥉"];
  const list = $("topList");
  list.innerHTML = "";
  data.items.forEach((u, i) => {
    const div = document.createElement("div");
    div.className = "item";
    div.innerHTML = `<span class="rank">${medals[i] || `${i + 1}.`}</span><span class="grow"><b>${escape(u.name || "Collector")}</b></span><span class="price">${fmt(u.balance)}🪙</span>`;
    list.appendChild(div);
  });
}

function buildChips() {
  const wrap = $("rarityChips");
  for (const [key, label] of RARITY_CHIPS) {
    const chip = document.createElement("button");
    chip.className = `chip${key === "all" ? " active" : ""}`;
    chip.textContent = label;
    chip.addEventListener("click", () => {
      activeRarity = key;
      wrap.querySelectorAll(".chip").forEach((c) => c.classList.remove("active"));
      chip.classList.add("active");
      renderCollection().catch(() => toast("Couldn't load album."));
    });
    wrap.appendChild(chip);
  }
}

document.querySelectorAll(".tabbar button").forEach((btn) => {
  btn.addEventListener("click", () => {
    document.querySelectorAll(".tabbar button").forEach((b) => b.classList.remove("active"));
    btn.classList.add("active");
    document.querySelectorAll(".view").forEach((v) => v.classList.remove("active"));
    $(`view-${btn.dataset.view}`).classList.add("active");
    if (btn.dataset.view === "rewards") renderRewards().catch(() => toast("Couldn't load rewards."));
    if (btn.dataset.view === "games") renderGames().catch(() => toast("Couldn't load games."));
    tg?.HapticFeedback?.selectionChanged?.();
  });
});
$("search").addEventListener("input", () => renderCollection().catch(() => {}));
$("dailyBtn").addEventListener("click", async () => {
  try {
    const res = await api("/api/daily", { method: "POST" });
    if (res.ok) {
      toast(`📅 +${fmt(res.payout)}🪙 · streak ${res.streak} 🔥`);
      await renderMe();
    } else {
      toast("Daily already claimed today 📅");
    }
  } catch {
    toast("Daily failed — try /daily in the bot.");
  }
});

const DICE_FACES = ["⚀", "⚁", "⚂", "⚃", "⚄", "⚅"];
let gearState = null;

async function renderRewards() {
  gearState = await api("/api/gear");
  $("gearNote").textContent = gearState.premium
    ? "👑 Premium: all gear is FREE for you · items expire in 24h."
    : "Bombs, shields & tickets — expire in 24h. Premium pays nothing.";
  $("starsNote").textContent = `⭐ Balance: ${fmt(gearState.stars)} · 1⭐ = ${fmt(gearState.exchangeRate)}🪙 · min ${gearState.exchangeMin}⭐`;
  const list = $("gearList");
  list.innerHTML = "";
  for (const item of gearState.items) {
    const div = document.createElement("div");
    div.className = "shop-row";
    div.innerHTML = `<span class="emoji">${escape(item.name.split(" ")[0])}</span>
      <div class="info"><b>${escape(item.name.split(" ").slice(1).join(" ") || item.name)}</b>
      <span>${escape(item.desc)} · ×${item.uses} use(s)${item.owned ? ` · owned ${item.owned}/${item.max}` : ""}</span></div>
      <button class="buy-btn">${item.cost === 0 ? "FREE" : fmt(item.cost) + "🪙"}</button>`;
    div.querySelector("button").addEventListener("click", async () => {
      try {
        const res = await api("/api/gear", { method: "POST", body: JSON.stringify({ item: item.key }) });
        toast(`🎒 Bought ${item.name} · −${fmt(res.cost)}🪙`);
        await renderMe();
        await renderRewards();
      } catch (e) {
        toast(e.message && e.message.includes("failed") ? "Couldn't buy — check owned/cap in the bot (/inv)." : "Purchase failed — try /market in the bot chat.");
      }
    });
    list.appendChild(div);
  }
}

$("spinBtn").addEventListener("click", async () => {
  try {
    const res = await api("/api/spin", { method: "POST" });
    toast(`🎲 +${fmt(res.reward)}🪙${res.reward !== res.baseReward ? " (👑 boosted)" : ""}`);
    await renderMe();
  } catch (e) { toast(e.message || "Spin unavailable."); }
});

$("hclaimBtn").addEventListener("click", async () => {
  try {
    const res = await api("/api/hclaim", { method: "POST" });
    toast(`🎁 ${res.character.art} ${res.character.name} · quota ${res.usedToday}/${res.quota}`);
    $("hclaimHint").textContent = res.usedToday >= res.quota ? "— done today" : "";
    await renderMe();
    await renderCollection();
  } catch (e) { toast(e.message || "Claim unavailable."); }
});

$("weeklyBtn").addEventListener("click", async () => {
  try {
    const res = await api("/api/weekly", { method: "POST" });
    toast(`📅 Weekly +${fmt(res.amount)}🪙`);
    await renderMe();
  } catch (e) { toast(e.message || "Weekly unavailable."); }
});

$("jackpotBtn").addEventListener("click", async () => {
  try {
    const res = await api("/api/jackpot", { method: "POST" });
    const row = $("diceRow");
    row.textContent = (res.faces || []).map((f) => DICE_FACES[Math.min(6, Math.max(1, f)) - 1] || "🎲").join(" ");
    row.classList.remove("hidden");
    toast(res.jackpot ? `🎉 JACKPOT! +${fmt(res.payout)}🪙` : `🎲 ${res.score} → +${fmt(res.payout)}🪙 · ${res.playsLeft} play(s) left`);
    await renderMe();
    if (gearState) $("jackpotNote").textContent = `${res.playsLeft} play(s) left today · ${res.minScore}+ wins 2,000🪙.`;
  } catch (e) { toast(e.message || "Jackpot unavailable."); }
});

$("exchangeBtn").addEventListener("click", async () => {
  const stars = Math.floor(Number($("exchangeInput").value) || 0);
  if (stars <= 0) { toast("Enter Stars to exchange (min 100)."); return; }
  try {
    const res = await api("/api/exchange", { method: "POST", body: JSON.stringify({ stars }) });
    toast(`💱 ${fmt(stars)}⭐ → +${fmt(res.coins)}🪙 · ⭐ ${fmt(res.starsBalance)} left`);
    await renderMe();
    await renderRewards();
  } catch (e) { toast(e.message || "Exchange failed."); }
});

// ------------------------------------------------------------ Games tab (round 5)
async function renderGames() {
  await Promise.all([renderLevel(), renderCalendar(), renderAchievements()]);
}

async function renderLevel() {
  const st = await api("/api/level", { method: "POST", body: "{}" });
  $("lvlTitle").textContent = `Lv ${st.level}`;
  $("lvlSub").textContent = `· ${fmt(st.score)} pts · next level at ${fmt(st.score - st.intoLevel + st.span)} pts`;
  $("lvlFill").style.width = `${Math.min(100, Math.round((st.intoLevel / Math.max(1, st.span)) * 100))}%`;
  const next = st.milestones.find((m) => !m.claimed && m.reachable);
  const btn = $("lvlClaimBtn");
  if (next) {
    btn.classList.remove("hidden");
    btn.textContent = `🎁 Lv ${next.level}: ${fmt(next.coins)}🪙${next.stars ? ` + ${next.stars}⭐` : ""}`;
  } else {
    btn.classList.add("hidden");
  }
  const done = st.milestones.filter((m) => m.claimed).map((m) => `Lv${m.level}`);
  $("lvlClaimNote").textContent = done.length
    ? `Milestones claimed: ${done.join(", ")} — keep collecting to level up!`
    : "Level up from catches & collection — milestones pay coins + Stars!";
  return st;
}
$("lvlClaimBtn").addEventListener("click", async () => {
  try {
    const st = await api("/api/level", { method: "POST", body: JSON.stringify({ claim: true }) });
    toast(st.milestone
      ? `⭐ Lv ${st.milestone.level} reward: +${fmt(st.milestone.coins)}🪙${st.milestone.stars ? ` +${st.milestone.stars}⭐` : ""}`
      : "No milestone ready yet — keep collecting!");
    await renderMe();
    await renderLevel();
  } catch (e) { toast(e.message || "Claim failed."); }
});

async function renderCalendar() {
  const st = await api("/api/calendar", { method: "POST", body: "{}" });
  const row = $("calRow");
  row.innerHTML = "";
  st.rewards.forEach((amt, i) => {
    const done = i < st.dayIndex || (st.claimedToday && i === st.dayIndex);
    const d = document.createElement("div");
    d.className = `cal-dot${done ? " done" : ""}${i === st.dayIndex ? " today" : ""}`;
    d.innerHTML = `Day ${i + 1}<br><b>${fmt(amt)}</b>${done ? " ✅" : ""}`;
    row.appendChild(d);
  });
  const btn = $("calBtn");
  btn.disabled = DEMO ? false : st.claimedToday;
  btn.textContent = st.claimedToday ? "✅ Claimed — see you tomorrow" : `🎁 Claim ${fmt(st.nextReward)}🪙`;
  return st;
}
$("calBtn").addEventListener("click", async () => {
  try {
    const st = await api("/api/calendar", { method: "POST", body: JSON.stringify({ claim: true }) });
    toast(st.already ? "Already claimed today 📅" : `📅 Day ${st.dayIndex + 1}: +${fmt(st.amount)}🪙`);
    await renderMe();
    await renderCalendar();
  } catch (e) { toast(e.message || "Claim failed."); }
});

async function renderAchievements() {
  const st = await api("/api/achievements", { method: "POST", body: "{}" });
  const list = $("achList");
  list.innerHTML = "";
  for (const a of st.items) {
    const div = document.createElement("div");
    div.className = "item";
    const right = a.claimed
      ? `<span class="price">claimed ✅</span>`
      : a.unlocked
        ? `<button class="buy-btn">+${fmt(a.reward)}🪙</button>`
        : `<span class="muted">locked 🔒</span>`;
    div.innerHTML = `<span>${a.unlocked ? "🏅" : "▫️"}</span><span class="grow"><b>${escape(a.label)}</b><br><span class="muted">${fmt(a.reward)}🪙 reward</span></span>${right}`;
    const btn = div.querySelector("button");
    if (btn) {
      btn.addEventListener("click", async () => {
        try {
          const res = await api("/api/achievements", { method: "POST", body: JSON.stringify({ key: a.key }) });
          toast(`🏅 ${a.label}: +${fmt(res.claimedNow?.reward ?? a.reward)}🪙`);
          await renderMe();
          await renderAchievements();
        } catch (e) { toast(e.message || "Claim failed."); }
      });
    }
    list.appendChild(div);
  }
  return st;
}

// Quiz Rush
let quizState = null;
$("quizBtn").addEventListener("click", async () => {
  try {
    quizState = await api("/api/quizdeal", { method: "POST", body: "{}" });
    const art = $("quizArt");
    art.innerHTML = quizState.photo ? `<img src="${escape(quizState.photo)}" alt="" />` : escape(quizState.art || "🎴");
    art.classList.remove("hidden");
    $("quizHint").textContent = `${quizState.rarityEmoji} ${quizState.rarityLabel} · ${quizState.series} — who is this?`;
    const opts = $("quizOpts");
    opts.innerHTML = "";
    quizState.options.forEach((name, i) => {
      const b = document.createElement("button");
      b.textContent = name;
      b.addEventListener("click", () => answerQuiz(i, b));
      opts.appendChild(b);
    });
  } catch (e) { toast(e.message || "Couldn't deal a question."); }
});
async function answerQuiz(i, btn) {
  if (!quizState) return;
  const qid = quizState.questionId;
  try {
    const res = await api("/api/quizanswer", { method: "POST", body: JSON.stringify({ questionId: qid, optionIndex: i }) });
    document.querySelectorAll("#quizOpts button").forEach((b, bi) => {
      b.disabled = true;
      if (b.textContent === res.correctName) b.classList.add("right");
    });
    if (!res.correct) btn.classList.add("wrong");
    toast(res.correct ? `🧠 Correct! +${fmt(res.payout)}🪙 · streak ${res.streak}` : `❌ It was ${res.correctName} — streak reset`);
    quizState = null;
    await renderMe();
  } catch (e) { toast(e.message || "Answer failed."); }
}

// Memory Match
let memGame = null;
$("memBtn").addEventListener("click", async () => {
  try {
    const deal = await api("/api/memorydeal", { method: "POST", body: "{}" });
    memGame = { gameId: deal.gameId, openPos: null, busy: false };
    const grid = $("memGrid");
    grid.innerHTML = "";
    for (let pos = 0; pos < deal.tiles; pos += 1) {
      const t = document.createElement("button");
      t.className = "mem-tile";
      t.textContent = "🎴";
      t.addEventListener("click", () => flipTile(pos, t));
      grid.appendChild(t);
    }
  } catch (e) { toast(e.message || "Couldn't deal a board."); }
});
async function flipTile(pos, el) {
  if (!memGame || memGame.busy || el.classList.contains("flipped") || el.classList.contains("matched")) return;
  const game = memGame;
  game.busy = true;
  try {
    const res = await api("/api/memoryflip", { method: "POST", body: JSON.stringify({ gameId: game.gameId, pos }) });
    if (!res.ok) { game.busy = false; return; }
    el.textContent = res.character.art || "🎴";
    el.title = res.character.name;
    el.classList.add("flipped");
    if (res.first) {
      game.openPos = pos;
      game.busy = false;
      return;
    }
    const firstEl = $("memGrid").children[game.openPos];
    game.openPos = null;
    if (res.matchedNow) {
      el.classList.add("matched");
      if (firstEl) firstEl.classList.add("matched");
    } else {
      setTimeout(() => {
        el.textContent = "🎴";
        el.classList.remove("flipped");
        if (firstEl) { firstEl.textContent = "🎴"; firstEl.classList.remove("flipped"); }
      }, 650);
    }
    if (res.complete) {
      toast(`🃏 Board clear in ${res.moves} moves! +${fmt(res.payout)}🪙${res.capped ? " (daily cap)" : ""}`);
      memGame = null;
      await renderMe();
      game.busy = false;
      return;
    }
    game.busy = false;
  } catch (e) {
    game.busy = false;
    toast(e.message || "Flip failed.");
  }
}

// Lucky Reel
const REEL_EMOJIS = ["⚪", "🔵", "💮", "⭐", "🛸", "🌌", "💎", "🔮"];
$("reelBtn").addEventListener("click", async () => {
  const boxes = [$("reel0"), $("reel1"), $("reel2")];
  const anim = setInterval(() => {
    boxes.forEach((b) => { b.textContent = REEL_EMOJIS[Math.floor(Math.random() * REEL_EMOJIS.length)]; });
  }, 90);
  try {
    const res = await api("/api/reel", { method: "POST", body: "{}" });
    clearInterval(anim);
    (res.symbols || []).forEach((s, i) => { boxes[i].textContent = s.emoji; });
    toast(res.payout > 0 ? `🎰 +${fmt(res.payout)}🪙${res.capped ? " (daily cap reached)" : ""}` : "🎰 No luck — spin again!");
    $("reelHint").textContent = `· ${res.playsLeft} spins left`;
    await renderMe();
  } catch (e) {
    clearInterval(anim);
    toast(e.message || "Reel unavailable.");
  }
});

(async function init() {
  buildChips();
  try {
    await renderMe();
    await Promise.all([renderCollection(), renderShop(), renderMarket(), renderTop()]);
  } catch (e) {
    $("heroText").textContent = "Couldn't load your data — reopen the Mini App from Telegram.";
    console.error(e);
  }
})();
