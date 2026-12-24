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
  { characterId: 1, name: "Moon Librarian", series: "Night Stacks", rarity: "special", rarityLabel: "Special Edition", rarityEmoji: "💮", art: "🌙", photo: null, copies: 2, firstCardId: 101 },
  { characterId: 2, name: "Velvet Fox", series: "Glass Market", rarity: "rare", rarityLabel: "Rare", rarityEmoji: "🔵", art: "🦊", photo: null, copies: 1, firstCardId: 102 },
  { characterId: 3, name: "Eclipse Saint", series: "Daybreak", rarity: "mythic", rarityLabel: "Mythic Edition", rarityEmoji: "🛸", art: "🌒", photo: null, copies: 1, firstCardId: 103 },
  { characterId: 4, name: "Pebble Scout", series: "Road Lanterns", rarity: "common", rarityLabel: "Common", rarityEmoji: "⚪", art: "🪨", photo: null, copies: 4, firstCardId: 104 },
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
