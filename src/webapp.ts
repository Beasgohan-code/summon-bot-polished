// Mini App backend: Telegram initData verification (HMAC-SHA256 per the
// WebApp spec) and the small JSON API the static Mini App consumes. The
// signed user id is the only identity — path ids are never trusted.

import { RARITY_BY_KEY, SHOP_RARITIES, nowSec, premiumActive, shopPrice } from "./game.js";
import { buyShop, claimDaily, collectionView, ensureUser } from "./services.js";
import type { Store, User } from "./store/types.js";
import type { Env } from "./env.js";
import { configFromEnv } from "./env.js";

export interface InitDataUser {
  id: number;
  first_name?: string;
  username?: string;
  photo_url?: string;
}

export interface ValidInitData {
  user: InitDataUser;
  authDate: number;
  queryId: string | null;
}

async function hmacHex(key: Uint8Array | string, data: string): Promise<string> {
  const keyBytes = typeof key === "string" ? new TextEncoder().encode(key) : key;
  const cryptoKey = await crypto.subtle.importKey(
    "raw",
    keyBytes.buffer.slice(keyBytes.byteOffset, keyBytes.byteOffset + keyBytes.byteLength) as ArrayBuffer,
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const sig = await crypto.subtle.sign("HMAC", cryptoKey, new TextEncoder().encode(data));
  return [...new Uint8Array(sig)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

function timingSafeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i += 1) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

export async function validateInitData(
  raw: string, botToken: string, maxAgeSeconds = 24 * 60 * 60, now: number = nowSec(),
): Promise<ValidInitData | null> {
  if (!raw || !botToken) return null;
  const params = new URLSearchParams(raw);
  const hash = params.get("hash");
  if (!hash) return null;
  const entries: [string, string][] = [];
  params.forEach((value, key) => {
    if (key !== "hash") entries.push([key, value]);
  });
  entries.sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
  const checkString = entries.map(([k, v]) => `${k}=${v}`).join("\n");
  const secretToken = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(botToken));
  const expected = await hmacHex(new Uint8Array(secretToken), checkString);
  if (!timingSafeEqual(expected, hash.toLowerCase())) return null;
  const authDate = Number(params.get("auth_date") ?? "0");
  if (!Number.isFinite(authDate) || authDate <= 0 || now - authDate > maxAgeSeconds) return null;
  let user: InitDataUser;
  try {
    user = JSON.parse(params.get("user") ?? "null") as InitDataUser;
  } catch {
    return null;
  }
  if (!user || typeof user.id !== "number") return null;
  return { user, authDate, queryId: params.get("query_id") };
}

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" },
  });
}

function initDataFrom(request: Request): string {
  const auth = request.headers.get("authorization") ?? "";
  if (auth.toLowerCase().startsWith("tma ")) return auth.slice(4).trim();
  return request.headers.get("x-telegram-init-data")
    ?? new URL(request.url).searchParams.get("initData")
    ?? "";
}

export async function handleApi(request: Request, env: Env, store: Store): Promise<Response | null> {
  const url = new URL(request.url);
  if (!url.pathname.startsWith("/api/")) return null;
  const cfg = configFromEnv(env);
  const valid = await validateInitData(initDataFrom(request), cfg.token);
  if (!valid) return json({ error: "unauthorized" }, 401);
  const now = nowSec();
  const user: User = await ensureUser(store, {
    id: valid.user.id,
    username: valid.user.username,
    first_name: valid.user.first_name,
  }, now);
  const fresh = (await store.getUser(user.id)) ?? user;
  const path = url.pathname;

  if (path === "/api/me" && request.method === "GET") {
    const cards = await store.cardsByUser(fresh.id);
    return json({
      id: fresh.id,
      firstName: fresh.firstName,
      username: fresh.username,
      balance: fresh.balance,
      premium: premiumActive(fresh.premiumUntil, now),
      premiumTier: fresh.premiumTier,
      premiumUntil: fresh.premiumUntil,
      streak: fresh.streak,
      bestStreak: fresh.bestStreak,
      claims: fresh.claims,
      cards: cards.length,
      unique: new Set(cards.map((c) => c.characterId)).size,
      lastDaily: fresh.lastDaily,
    });
  }

  if (path === "/api/collection" && request.method === "GET") {
    const rarity = url.searchParams.get("rarity") ?? "all";
    const q = (url.searchParams.get("q") ?? "").toLowerCase();
    const entries = await collectionView(store, fresh.id);
    const filtered = entries.filter((e) =>
      (rarity === "all" || e.character.rarity === rarity)
      && (!q || e.character.name.toLowerCase().includes(q) || e.character.series.toLowerCase().includes(q)),
    );
    return json({
      balance: fresh.balance,
      totalCopies: entries.reduce((s, e) => s + e.copies, 0),
      totalUnique: entries.length,
      items: filtered.map((e) => ({
        characterId: e.character.id,
        name: e.character.name,
        series: e.character.series,
        rarity: e.character.rarity,
        rarityLabel: RARITY_BY_KEY[e.character.rarity]?.label ?? e.character.rarity,
        rarityEmoji: RARITY_BY_KEY[e.character.rarity]?.emoji ?? "✨",
        art: e.character.art,
        photo: e.character.photo && e.character.photo.startsWith("http") ? e.character.photo : null,
        copies: e.copies,
        firstCardId: e.firstCardId,
      })),
    });
  }

  if (path === "/api/shop" && request.method === "GET") {
    const premium = premiumActive(fresh.premiumUntil, now);
    return json({
      balance: fresh.balance,
      premium,
      rarities: SHOP_RARITIES.map((r) => ({
        key: r.key, label: r.label, emoji: r.emoji,
        price: shopPrice(r.key, premium), basePrice: r.price,
      })),
    });
  }

  if (path === "/api/daily" && request.method === "POST") {
    const result = await claimDaily(store, fresh, now);
    return json(result.status === "ok"
      ? { ok: true, payout: result.payout, streak: result.streak, balance: result.balance }
      : { ok: false, error: "wait", waitSeconds: result.waitSeconds }, result.status === "ok" ? 200 : 429);
  }

  if (path === "/api/buy" && request.method === "POST") {
    const body = await request.json().catch(() => null) as { rarity?: string } | null;
    const rarity = body?.rarity ?? "";
    const result = await buyShop(store, fresh, rarity, now);
    if (result.status === "ok") {
      return json({
        ok: true, price: result.price,
        character: { id: result.character.id, name: result.character.name, rarity: result.character.rarity, art: result.character.art },
      });
    }
    return json({ ok: false, error: result.status }, result.status === "poor" ? 402 : 400);
  }

  if (path === "/api/market" && request.method === "GET") {
    const listings = await store.listListings(20);
    const items = [];
    for (const listing of listings) {
      const card = await store.getCard(listing.cardId);
      const character = card ? await store.getCharacter(card.characterId) : null;
      if (!character) continue;
      items.push({
        listingId: listing.id, price: listing.price,
        name: character.name, series: character.series, rarity: character.rarity,
        art: character.art, mine: listing.sellerId === fresh.id,
      });
    }
    return json({ items });
  }

  if (path === "/api/auctions" && request.method === "GET") {
    const auctions = await store.listOpenAuctions(20);
    const items = [];
    for (const auction of auctions) {
      const card = await store.getCard(auction.cardId);
      const character = card ? await store.getCharacter(card.characterId) : null;
      if (!character) continue;
      items.push({
        auctionId: auction.id, name: character.name, rarity: character.rarity, art: character.art,
        startPrice: auction.startPrice, currentBid: auction.currentBid,
        endsAt: auction.endsAt, mine: auction.sellerId === fresh.id,
      });
    }
    return json({ items });
  }

  if (path === "/api/top" && request.method === "GET") {
    const top = await store.topUsers("balance", 10);
    return json({ items: top.map((u) => ({ id: u.id, name: u.firstName, balance: u.balance, claims: u.claims })) });
  }

  return json({ error: "not_found" }, 404);
}
