// In-memory Store. Used by the test-suite and handy for poking the bot
// locally without Cloudflare. Production uses the D1 adapter — both honour
// exactly the same contract (including clone-on-read semantics).

import {
  Auction, Card, Character, Group, Listing, PaymentRow, QuizRow, RedeemCode,
  Spawn, StateRow, Store, SudoEntry, TradeRow, User, WarningRow,
} from "./types.js";

function clone<T>(value: T): T {
  return value === null || value === undefined ? value : structuredClone(value);
}

export class MemoryStore implements Store {
  users = new Map<number, User>();
  groups = new Map<number, Group>();
  members = new Map<string, { chatId: number; userId: number; username: string | null; firstName: string; lastSeen: number }>();
  characters = new Map<number, Character>();
  cards = new Map<number, Card>();
  spawns = new Map<number, Spawn>();
  weights = new Map<string, number>();
  listings = new Map<number, Listing>();
  auctions = new Map<number, Auction>();
  codes = new Map<string, RedeemCode>();
  codeUses = new Set<string>();
  sudos = new Map<number, SudoEntry>();
  warnings: WarningRow[] = [];
  achievements = new Map<string, number>();
  quizzes = new Map<string, QuizRow>();
  payments = new Map<string, PaymentRow>();
  wishlist = new Map<string, number[]>();
  trades = new Map<number, TradeRow>();
  states = new Map<string, StateRow>();
  updates = new Set<number>();
  meta = new Map<string, string>();
  private seq = 1;

  private nextId(): number {
    return this.seq++;
  }

  async markUpdate(updateId: number): Promise<boolean> {
    if (this.updates.has(updateId)) return false;
    this.updates.add(updateId);
    return true;
  }
  async metaGet(key: string): Promise<string | null> {
    return this.meta.get(key) ?? null;
  }
  async metaSet(key: string, value: string): Promise<void> {
    this.meta.set(key, value);
  }
  async metaList(prefix: string): Promise<{ key: string; value: string }[]> {
    return [...this.meta.entries()]
      .filter(([k]) => k.startsWith(prefix))
      .map(([key, value]) => ({ key, value }))
      .sort((a, b) => a.key.localeCompare(b.key));
  }
  async getUser(id: number): Promise<User | null> {
    return clone(this.users.get(id) ?? null);
  }
  async getUserByUsername(username: string): Promise<User | null> {
    const wanted = username.replace(/^@/, "").toLowerCase();
    for (const u of this.users.values()) {
      if ((u.username ?? "").toLowerCase() === wanted) return clone(u);
    }
    return null;
  }
  async upsertUser(user: User): Promise<User> {
    this.users.set(user.id, clone(user));
    return clone(user);
  }
  async patchUser(id: number, patch: Partial<User>): Promise<User | null> {
    const user = this.users.get(id);
    if (!user) return null;
    Object.assign(user, patch);
    return clone(user);
  }
  async countUsers(): Promise<number> {
    return this.users.size;
  }
  async premiumCount(now: number): Promise<number> {
    return [...this.users.values()].filter((u) => u.premiumUntil > now).length;
  }
  async topUsers(by: "balance" | "claims", limit: number): Promise<User[]> {
    return [...this.users.values()]
      .sort((a, b) => b[by] - a[by] || a.id - b.id)
      .slice(0, limit)
      .map(clone);
  }
  async listUsers(limit: number): Promise<User[]> {
    return [...this.users.values()].sort((a, b) => a.id - b.id).slice(0, limit).map(clone);
  }
  async getGroup(chatId: number): Promise<Group | null> {
    return clone(this.groups.get(chatId) ?? null);
  }
  async upsertGroup(group: Group): Promise<Group> {
    this.groups.set(group.chatId, clone(group));
    return clone(group);
  }
  async patchGroup(chatId: number, patch: Partial<Group>): Promise<Group | null> {
    const group = this.groups.get(chatId);
    if (!group) return null;
    Object.assign(group, patch);
    return clone(group);
  }
  async listGroups(): Promise<Group[]> {
    return [...this.groups.values()].map(clone);
  }
  async trackMember(chatId: number, userId: number, username: string | null, firstName: string, now: number): Promise<void> {
    this.members.set(`${chatId}:${userId}`, { chatId, userId, username, firstName, lastSeen: now });
  }
  async memberCount(chatId: number): Promise<number> {
    return [...this.members.values()].filter((m) => m.chatId === chatId).length;
  }
  async listMembers(chatId: number, limit: number): Promise<{ userId: number; firstName: string }[]> {
    return [...this.members.values()]
      .filter((m) => m.chatId === chatId)
      .sort((a, b) => b.lastSeen - a.lastSeen)
      .slice(0, limit)
      .map((m) => ({ userId: m.userId, firstName: m.firstName }));
  }
  async addCharacter(c: Omit<Character, "id">): Promise<Character> {
    const character = { ...clone(c), id: this.nextId() };
    this.characters.set(character.id, character);
    return clone(character);
  }
  async getCharacter(id: number): Promise<Character | null> {
    return clone(this.characters.get(id) ?? null);
  }
  async getCharacterByKey(nameKey: string): Promise<Character | null> {
    for (const c of this.characters.values()) if (c.nameKey === nameKey) return clone(c);
    return null;
  }
  async listCharacters(): Promise<Character[]> {
    return [...this.characters.values()].sort((a, b) => a.id - b.id).map(clone);
  }
  async patchCharacter(id: number, patch: Partial<Character>): Promise<Character | null> {
    const c = this.characters.get(id);
    if (!c) return null;
    Object.assign(c, patch);
    return clone(c);
  }
  async deleteCharacter(id: number): Promise<void> {
    this.characters.delete(id);
    for (const [cardId, card] of this.cards) if (card.characterId === id) this.cards.delete(cardId);
  }
  async deleteUserFull(userId: number): Promise<void> {
    const myCards = new Set([...this.cards.values()].filter((c) => c.userId === userId).map((c) => c.id));
    for (const [id, l] of this.listings) if (l.sellerId === userId || myCards.has(l.cardId)) this.listings.delete(id);
    for (const [id, a] of this.auctions) if (a.sellerId === userId || a.bidderId === userId || myCards.has(a.cardId)) this.auctions.delete(id);
    for (const [id, tr] of this.trades) if (tr.fromUser === userId || tr.toUser === userId) this.trades.delete(id);
    for (const id of myCards) this.cards.delete(id);
    this.wishlist.delete(String(userId));
    for (const k of [...this.achievements.keys()]) if (k.startsWith(`${userId}:`)) this.achievements.delete(k);
    for (const k of [...this.codeUses]) if (k.endsWith(`:${userId}`)) this.codeUses.delete(k);
    for (const [pid, q] of this.quizzes) if (q.userId === userId) this.quizzes.delete(pid);
    this.sudos.delete(userId);
    for (const k of [...this.members.keys()]) if (k.endsWith(`:${userId}`)) this.members.delete(k);
    for (const k of [...this.states.keys()]) if (k.startsWith(`${userId}:`)) this.states.delete(k);
    this.warnings = this.warnings.filter((w) => w.userId !== userId);
    this.users.delete(userId);
    const exact = new Set([
      `stars:${userId}`, `biobonus:${userId}`, `inv:${userId}`, `pinned:${userId}`,
      `lang:${userId}`, `weekly:${userId}`, `claimtotal:${userId}`, `ref:${userId}`,
      `refcount:${userId}`, `cdbomb:${userId}`, `cdsteal:${userId}`,
    ]);
    for (const key of [...this.meta.keys()]) {
      if (exact.has(key) || key.startsWith(`claimday:${userId}:`) || key.startsWith(`jpot:${userId}:`)) {
        this.meta.delete(key);
      }
    }
  }
  async countCharacters(): Promise<number> {
    return this.characters.size;
  }
  async addCard(c: Omit<Card, "id">): Promise<Card> {
    const card = { ...clone(c), id: this.nextId() };
    this.cards.set(card.id, card);
    return clone(card);
  }
  async getCard(id: number): Promise<Card | null> {
    return clone(this.cards.get(id) ?? null);
  }
  async patchCard(id: number, patch: Partial<Card>): Promise<Card | null> {
    const card = this.cards.get(id);
    if (!card) return null;
    Object.assign(card, patch);
    return clone(card);
  }
  async deleteCard(id: number): Promise<void> {
    this.cards.delete(id);
  }
  async cardsByUser(userId: number): Promise<Card[]> {
    return [...this.cards.values()].filter((c) => c.userId === userId).sort((a, b) => a.id - b.id).map(clone);
  }
  async countCards(): Promise<number> {
    return this.cards.size;
  }
  async getSpawn(chatId: number): Promise<Spawn | null> {
    return clone(this.spawns.get(chatId) ?? null);
  }
  async putSpawn(spawn: Spawn): Promise<void> {
    this.spawns.set(spawn.chatId, clone(spawn));
  }
  async deleteSpawn(chatId: number): Promise<void> {
    this.spawns.delete(chatId);
  }
  async getWeights(chatId: number): Promise<Record<string, number>> {
    const out: Record<string, number> = {};
    // Global (chat 0) first, per-chat overrides second — order-independent.
    for (const wanted of [0, chatId]) {
      for (const [key, w] of this.weights) {
        const [chat, rarity] = key.split(":");
        if (Number(chat) === wanted) out[rarity] = w;
      }
    }
    return out;
  }
  async setWeight(chatId: number, rarity: string, weight: number): Promise<void> {
    this.weights.set(`${chatId}:${rarity}`, weight);
  }
  async addListing(l: Omit<Listing, "id">): Promise<Listing> {
    const listing = { ...clone(l), id: this.nextId() };
    this.listings.set(listing.id, listing);
    return clone(listing);
  }
  async getListing(id: number): Promise<Listing | null> {
    return clone(this.listings.get(id) ?? null);
  }
  async getListingByCard(cardId: number): Promise<Listing | null> {
    for (const l of this.listings.values()) if (l.cardId === cardId) return clone(l);
    return null;
  }
  async deleteListing(id: number): Promise<void> {
    this.listings.delete(id);
  }
  async listListings(limit: number): Promise<Listing[]> {
    return [...this.listings.values()].sort((a, b) => a.id - b.id).slice(0, limit).map(clone);
  }
  async addAuction(a: Omit<Auction, "id">): Promise<Auction> {
    const auction = { ...clone(a), id: this.nextId() };
    this.auctions.set(auction.id, auction);
    return clone(auction);
  }
  async getAuction(id: number): Promise<Auction | null> {
    return clone(this.auctions.get(id) ?? null);
  }
  async patchAuction(id: number, patch: Partial<Auction>): Promise<Auction | null> {
    const a = this.auctions.get(id);
    if (!a) return null;
    Object.assign(a, patch);
    return clone(a);
  }
  async listOpenAuctions(limit: number): Promise<Auction[]> {
    return [...this.auctions.values()].filter((a) => a.status === "open").sort((a, b) => a.endsAt - b.endsAt).slice(0, limit).map(clone);
  }
  async auctionsBySeller(userId: number): Promise<Auction[]> {
    return [...this.auctions.values()].filter((a) => a.sellerId === userId).sort((a, b) => b.id - a.id).map(clone);
  }
  async auctionsByBidder(userId: number): Promise<Auction[]> {
    return [...this.auctions.values()].filter((a) => a.bidderId === userId).sort((a, b) => b.id - a.id).map(clone);
  }
  async dueAuctions(now: number): Promise<Auction[]> {
    return [...this.auctions.values()].filter((a) => a.status === "open" && a.endsAt <= now).map(clone);
  }
  async addCode(code: RedeemCode): Promise<void> {
    this.codes.set(code.code, clone(code));
  }
  async getCode(code: string): Promise<RedeemCode | null> {
    return clone(this.codes.get(code) ?? null);
  }
  async tryUseCode(code: string, userId: number): Promise<boolean> {
    const row = this.codes.get(code);
    const useKey = `${code}:${userId}`;
    if (!row || row.usesLeft <= 0 || this.codeUses.has(useKey)) return false;
    row.usesLeft -= 1;
    this.codeUses.add(useKey);
    return true;
  }
  async listSudos(): Promise<SudoEntry[]> {
    return [...this.sudos.values()].map(clone);
  }
  async getSudo(userId: number): Promise<SudoEntry | null> {
    return clone(this.sudos.get(userId) ?? null);
  }
  async putSudo(sudo: SudoEntry): Promise<void> {
    this.sudos.set(sudo.userId, clone(sudo));
  }
  async deleteSudo(userId: number): Promise<void> {
    this.sudos.delete(userId);
  }
  async addWarning(w: Omit<WarningRow, "id">): Promise<WarningRow> {
    const row = { ...clone(w), id: this.nextId() };
    this.warnings.push(row);
    return clone(row);
  }
  async warningsFor(chatId: number, userId: number): Promise<WarningRow[]> {
    return this.warnings.filter((w) => w.chatId === chatId && w.userId === userId).map(clone);
  }
  async clearWarnings(chatId: number, userId: number): Promise<void> {
    this.warnings = this.warnings.filter((w) => !(w.chatId === chatId && w.userId === userId));
  }
  async grantAchievement(userId: number, key: string, at: number): Promise<boolean> {
    const k = `${userId}:${key}`;
    if (this.achievements.has(k)) return false;
    this.achievements.set(k, at);
    return true;
  }
  async achievementsOf(userId: number): Promise<string[]> {
    return [...this.achievements.entries()]
      .filter(([k]) => k.startsWith(`${userId}:`))
      .map(([k]) => k.split(":")[1]);
  }
  async addQuiz(q: QuizRow): Promise<void> {
    this.quizzes.set(q.pollId, clone(q));
  }
  async getQuiz(pollId: string): Promise<QuizRow | null> {
    return clone(this.quizzes.get(pollId) ?? null);
  }
  async patchQuiz(pollId: string, patch: Partial<QuizRow>): Promise<void> {
    const q = this.quizzes.get(pollId);
    if (q) Object.assign(q, patch);
  }
  async addPayment(p: PaymentRow): Promise<boolean> {
    if (this.payments.has(p.chargeId)) return false;
    this.payments.set(p.chargeId, clone(p));
    return true;
  }
  async getPayment(chargeId: string): Promise<PaymentRow | null> {
    return clone(this.payments.get(chargeId) ?? null);
  }
  async patchPayment(chargeId: string, patch: Partial<PaymentRow>): Promise<void> {
    const p = this.payments.get(chargeId);
    if (p) Object.assign(p, patch);
  }
  async addWishlist(userId: number, characterId: number): Promise<void> {
    const list = this.wishlist.get(String(userId)) ?? [];
    if (!list.includes(characterId)) list.push(characterId);
    this.wishlist.set(String(userId), list);
  }
  async removeWishlist(userId: number, characterId: number): Promise<void> {
    const list = (this.wishlist.get(String(userId)) ?? []).filter((id) => id !== characterId);
    this.wishlist.set(String(userId), list);
  }
  async wishlistOf(userId: number): Promise<number[]> {
    return [...(this.wishlist.get(String(userId)) ?? [])];
  }
  async addTrade(t: Omit<TradeRow, "id">): Promise<TradeRow> {
    const trade = { ...clone(t), id: this.nextId() };
    this.trades.set(trade.id, trade);
    return clone(trade);
  }
  async getTrade(id: number): Promise<TradeRow | null> {
    return clone(this.trades.get(id) ?? null);
  }
  async patchTrade(id: number, patch: Partial<TradeRow>): Promise<TradeRow | null> {
    const t = this.trades.get(id);
    if (!t) return null;
    Object.assign(t, patch);
    return clone(t);
  }
  async getState(userId: number, chatId: number): Promise<StateRow | null> {
    return clone(this.states.get(`${userId}:${chatId}`) ?? null);
  }
  async setState(state: StateRow): Promise<void> {
    this.states.set(`${state.userId}:${state.chatId}`, clone(state));
  }
  async deleteState(userId: number, chatId: number): Promise<void> {
    this.states.delete(`${userId}:${chatId}`);
  }
  async purgeStaleStates(now: number): Promise<void> {
    for (const [k, s] of this.states) if (s.expiresAt <= now) this.states.delete(k);
  }
  async exportAll(): Promise<Record<string, unknown>> {
    return {
      exportedAt: new Date().toISOString(),
      users: [...this.users.values()],
      groups: [...this.groups.values()],
      characters: [...this.characters.values()],
      cards: [...this.cards.values()],
      listings: [...this.listings.values()],
      auctions: [...this.auctions.values()],
      codes: [...this.codes.values()],
      sudos: [...this.sudos.values()],
      payments: [...this.payments.values()],
      trades: [...this.trades.values()],
    };
  }
}
