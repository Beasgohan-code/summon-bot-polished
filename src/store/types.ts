// Storage contract. The bot logic (services + handlers) only ever talks to
// this interface, so the production D1 store and the in-memory test store
// share one implementation of the game. Swap D1 for Turso/Postgres later by
// writing one more adapter — no handler changes needed.

export interface User {
  id: number;
  username: string | null;
  firstName: string;
  balance: number;
  premiumUntil: number;
  premiumTier: string;
  streak: number;
  bestStreak: number;
  lastDaily: number;
  lastSpin: number;
  claims: number;
  favCardId: number | null;
  hmode: string;
  banned: boolean;
  createdAt: number;
  lastSeen: number;
  questDay: string;
  questCatch: number;
  questMsgs: number;
  questCatchClaimed: boolean;
  questMsgsClaimed: boolean;
  questDailyClaimed: boolean;
  lastHclaim: number;
  marketDeals: number;
}

export interface Group {
  chatId: number;
  title: string;
  spawnEvery: number;
  msgCount: number;
  enabled: boolean;
  welcome: string;
  warnLimit: number;
  spawnSeconds: number;
  locked: boolean;
}

export interface Character {
  id: number;
  name: string;
  nameKey: string;
  series: string;
  rarity: string;
  /** Telegram file_id or https URL of the artwork; null = placeholder art. */
  photo: string | null;
  catchCount: number;
  art: string;
}

export interface Card {
  id: number;
  userId: number;
  characterId: number;
  source: string;
  locked: boolean;
  obtainedAt: number;
}

export interface Spawn {
  chatId: number;
  characterId: number;
  messageId: number;
  expiresAt: number;
  hintUsed: boolean;
}

export interface Listing {
  id: number;
  sellerId: number;
  cardId: number;
  price: number;
  createdAt: number;
}

export interface Auction {
  id: number;
  sellerId: number;
  cardId: number;
  startPrice: number;
  currentBid: number;
  bidderId: number | null;
  endsAt: number;
  status: string; // open | settled | cancelled
  createdAt: number;
}

export interface RedeemCode {
  code: string;
  coins: number;
  characterId: number | null;
  usesLeft: number;
}

export interface SudoEntry {
  userId: number;
  moderate: boolean;
  spawn: boolean;
  chars: boolean;
  economy: boolean;
}

export interface WarningRow {
  id: number;
  chatId: number;
  userId: number;
  reason: string;
  at: number;
}

export interface QuizRow {
  pollId: string;
  userId: number;
  correctIndex: number;
  reward: number;
  claimed: boolean;
}

export interface PaymentRow {
  chargeId: string;
  userId: number;
  payload: string;
  amount: number;
  at: number;
  refunded: boolean;
}

export interface TradeRow {
  id: number;
  fromUser: number;
  toUser: number;
  fromCard: number;
  toCard: number;
  status: string; // pending | accepted | rejected | cancelled
  createdAt: number;
  expiresAt: number;
}

export interface StateRow {
  userId: number;
  chatId: number;
  action: string;
  data: string;
  expiresAt: number;
}

export interface Store {
  // idempotency (webhook retries deliver the same update twice)
  markUpdate(updateId: number): Promise<boolean>;
  metaGet(key: string): Promise<string | null>;
  metaSet(key: string, value: string): Promise<void>;
  metaList(prefix: string): Promise<{ key: string; value: string }[]>;

  getUser(id: number): Promise<User | null>;
  getUserByUsername(username: string): Promise<User | null>;
  upsertUser(user: User): Promise<User>;
  patchUser(id: number, patch: Partial<User>): Promise<User | null>;
  countUsers(): Promise<number>;
  premiumCount(now: number): Promise<number>;
  topUsers(by: "balance" | "claims", limit: number): Promise<User[]>;
  listUsers(limit: number): Promise<User[]>;

  getGroup(chatId: number): Promise<Group | null>;
  upsertGroup(group: Group): Promise<Group>;
  patchGroup(chatId: number, patch: Partial<Group>): Promise<Group | null>;
  listGroups(): Promise<Group[]>;
  trackMember(chatId: number, userId: number, username: string | null, firstName: string, now: number): Promise<void>;
  memberCount(chatId: number): Promise<number>;
  listMembers(chatId: number, limit: number): Promise<{ userId: number; firstName: string }[]>;

  addCharacter(c: Omit<Character, "id">): Promise<Character>;
  getCharacter(id: number): Promise<Character | null>;
  getCharacterByKey(nameKey: string): Promise<Character | null>;
  listCharacters(): Promise<Character[]>;
  patchCharacter(id: number, patch: Partial<Character>): Promise<Character | null>;
  deleteCharacter(id: number): Promise<void>;
  /** Fiona /kill f + /removeall: wipe every gameplay row owned by a user. */
  deleteUserFull(userId: number): Promise<void>;
  countCharacters(): Promise<number>;

  addCard(c: Omit<Card, "id">): Promise<Card>;
  getCard(id: number): Promise<Card | null>;
  patchCard(id: number, patch: Partial<Card>): Promise<Card | null>;
  deleteCard(id: number): Promise<void>;
  cardsByUser(userId: number): Promise<Card[]>;
  countCards(): Promise<number>;

  getSpawn(chatId: number): Promise<Spawn | null>;
  putSpawn(spawn: Spawn): Promise<void>;
  deleteSpawn(chatId: number): Promise<void>;

  getWeights(chatId: number): Promise<Record<string, number>>;
  setWeight(chatId: number, rarity: string, weight: number): Promise<void>;

  addListing(l: Omit<Listing, "id">): Promise<Listing>;
  getListing(id: number): Promise<Listing | null>;
  getListingByCard(cardId: number): Promise<Listing | null>;
  deleteListing(id: number): Promise<void>;
  listListings(limit: number): Promise<Listing[]>;

  addAuction(a: Omit<Auction, "id">): Promise<Auction>;
  getAuction(id: number): Promise<Auction | null>;
  patchAuction(id: number, patch: Partial<Auction>): Promise<Auction | null>;
  listOpenAuctions(limit: number): Promise<Auction[]>;
  auctionsBySeller(userId: number): Promise<Auction[]>;
  auctionsByBidder(userId: number): Promise<Auction[]>;
  dueAuctions(now: number): Promise<Auction[]>;

  addCode(code: RedeemCode): Promise<void>;
  getCode(code: string): Promise<RedeemCode | null>;
  /** Returns true when this user successfully consumed one use. */
  tryUseCode(code: string, userId: number): Promise<boolean>;

  listSudos(): Promise<SudoEntry[]>;
  getSudo(userId: number): Promise<SudoEntry | null>;
  putSudo(sudo: SudoEntry): Promise<void>;
  deleteSudo(userId: number): Promise<void>;

  addWarning(w: Omit<WarningRow, "id">): Promise<WarningRow>;
  warningsFor(chatId: number, userId: number): Promise<WarningRow[]>;
  clearWarnings(chatId: number, userId: number): Promise<void>;

  grantAchievement(userId: number, key: string, at: number): Promise<boolean>;
  achievementsOf(userId: number): Promise<string[]>;

  addQuiz(q: QuizRow): Promise<void>;
  getQuiz(pollId: string): Promise<QuizRow | null>;
  patchQuiz(pollId: string, patch: Partial<QuizRow>): Promise<void>;

  /** Returns true only the first time a charge id is recorded. */
  addPayment(p: PaymentRow): Promise<boolean>;
  getPayment(chargeId: string): Promise<PaymentRow | null>;
  patchPayment(chargeId: string, patch: Partial<PaymentRow>): Promise<void>;

  addWishlist(userId: number, characterId: number): Promise<void>;
  removeWishlist(userId: number, characterId: number): Promise<void>;
  wishlistOf(userId: number): Promise<number[]>;

  addTrade(t: Omit<TradeRow, "id">): Promise<TradeRow>;
  getTrade(id: number): Promise<TradeRow | null>;
  patchTrade(id: number, patch: Partial<TradeRow>): Promise<TradeRow | null>;

  getState(userId: number, chatId: number): Promise<StateRow | null>;
  setState(state: StateRow): Promise<void>;
  deleteState(userId: number, chatId: number): Promise<void>;
  purgeStaleStates(now: number): Promise<void>;

  exportAll(): Promise<Record<string, unknown>>;
}

export function newUser(partial: Partial<User> & { id: number }, now: number): User {
  return {
    id: partial.id,
    username: partial.username ?? null,
    firstName: partial.firstName ?? "",
    balance: partial.balance ?? 0,
    premiumUntil: partial.premiumUntil ?? 0,
    premiumTier: partial.premiumTier ?? "",
    streak: partial.streak ?? 0,
    bestStreak: partial.bestStreak ?? 0,
    lastDaily: partial.lastDaily ?? 0,
    lastSpin: partial.lastSpin ?? 0,
    claims: partial.claims ?? 0,
    favCardId: partial.favCardId ?? null,
    hmode: partial.hmode ?? "all",
    banned: partial.banned ?? false,
    createdAt: partial.createdAt ?? now,
    lastSeen: partial.lastSeen ?? now,
    questDay: partial.questDay ?? "",
    questCatch: partial.questCatch ?? 0,
    questMsgs: partial.questMsgs ?? 0,
    questCatchClaimed: partial.questCatchClaimed ?? false,
    questMsgsClaimed: partial.questMsgsClaimed ?? false,
    questDailyClaimed: partial.questDailyClaimed ?? false,
    lastHclaim: partial.lastHclaim ?? 0,
    marketDeals: partial.marketDeals ?? 0,
  };
}

export function newGroup(partial: Partial<Group> & { chatId: number }): Group {
  return {
    chatId: partial.chatId,
    title: partial.title ?? "",
    spawnEvery: partial.spawnEvery ?? 100,
    msgCount: partial.msgCount ?? 0,
    enabled: partial.enabled ?? true,
    welcome: partial.welcome ?? "",
    warnLimit: partial.warnLimit ?? 3,
    spawnSeconds: partial.spawnSeconds ?? 120,
    locked: partial.locked ?? false,
  };
}
