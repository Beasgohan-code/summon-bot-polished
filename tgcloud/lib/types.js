// Storage contract. The bot logic (services + handlers) only ever talks to
// this interface, so the production D1 store and the in-memory test store
// share one implementation of the game. Swap D1 for Turso/Postgres later by
// writing one more adapter — no handler changes needed.
export function newUser(partial, now) {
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
export function newGroup(partial) {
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
