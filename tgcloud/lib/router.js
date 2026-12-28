// Message router: group spawn/catch engine + every text command.
// Runs on Telegram's own serverless runtime (tgcloud): payload is the
// unwrapped Message, ctx.update is the full update.
import { api, InputFile } from 'sdk';
import { store, prepare, freshUser, say, getUserLang, sendRich, sendTextSafe, audit, react, resolveTarget, hasPerm, isOwner, parseCommand, badgeRich, now, clearFlash, loadingSequence, sendCharacterPhoto, getBotUsername, setUserLang } from './core.js';
import { getOwnerId, metaInvalidate, getSupportUrl, getUpdatesUrl, getWebappUrl } from './config.js';
import { nowMs, memoryUsage, processUptimeSec, processVersion, cpuPercent } from './runtime.js';
import { deleteEmojiId, setEmojiId } from './emoji.js';
import { ACHIEVEMENTS, BIO_BONUS_COINS, BIO_BONUS_STARS, CATCH_REWARD, EXCHANGE_MIN_STARS, EXCHANGE_RATE, JACKPOT_DAILY_LIMIT, JACKPOT_MIN_SCORE, JACKPOT_REWARD, LUCKY_BONUS_COINS, MAGNET_BONUS, MARKET_ITEMS, PIN_CAP, PREMIUM_TIER_BY_KEY, QUESTS, RARITY_BY_KEY, RARITIES, REFERRAL_COINS, REFERRAL_STARS, WISHLIST_CAP, formatCoins, formatDuration, normalizeName, parsePrice, premiumActive, rarityFromText, seasonalMultiplier, tierOf, XP_MULTIPLIER } from './game.js';
import { GRANT_DURATIONS, addStars, bioBonusClaimed, bombTarget, cancelAuction, cancelListing, claimBioBonus, claimDaily, claimSetBonus, claimWeekly, collectionValue, consumeItem, createAuction, createListing, ensureGroup, eventMultiplier, exchangeStars, findCharacterByGuess, grantItem, generateCodeValue, getClaimWeights, getStars, giftCard, grantPremium, hclaim, jackpotPlaysLeft, newCodeRow, noteGroupMessage, ownedUses, payCoins, pickSpawnCharacter, pinCharacter, pinnedOf, proposeTrade, recordReferral, referralCount, redeemCode, registerAlias, rollJackpot, rollQuestDay, sellAllDuplicates, sellAllPreview, sellDuplicate, setClaimWeight, setFavorite, setsProgress, stealCoins, syncAchievements, tryCatch, unpinCharacter, useSkipTicket } from './services.js';
import { staffChangePromptRich, staffChangeKeyboard, pingHealthHtml, startPrivateCaption, startGroupCaption, startKeyboard, inspectPromptRich, userSnapshotRich, adjustPickRich, adjustPromptRich, adjustConfirmRich, submissionCancelledRich, giftCancelledRich, grantStepRich, premiumGrantDoneRich, uploadStepRich, uploadCancelKeyboard, uploadReviewRich, sudoPowersKeyboard } from './ui.js';
import { UPDATE_FIELDS, FIELD_TITLES, parseRarityInput, fieldPatch } from './charUpdate.js';
import { requireCharacterMediaUrl, hostsForKind, hostKeys } from './hosts.js';
import { languageName } from './i18n.js';
import { uploadHostPromptHtml, uploadHostKeyboard, nextIdRich } from './ui.js';
import { updateWizardRich, updatePreviewRich, bulkConfirmRich, editCollectorPowersRich, adminCreditRich, runtimeHealthRich, characterUpdatedRich, updateCancelledRich, deleteCharacterPromptRich, premiumRevokePromptRich, premiumStatusRich, premiumStatsRich, broadcastProgressRich, targetNotFoundRich, premiumGrantedRich, staffRosterRich, sudoNotFoundRich, collectionResetPreviewRich, collectionResetCancelledRich, collectionResetDoneRich, collectorNotFoundRich, spawnWeightRich, claimWeightRich, claimGroupRich, broadcastDoneRich, unavailableRich, settingsRich, settingsKeyboard, collectionValueRich, duplicateSaleRich, sellReviewRich, tradeOfferRich, wishlistAlertRich } from './ui.js';
import { SETTINGS, SETTING_BY_KEY, readSettings, saveSetting } from './settings.js';
import { helpModuleCaption, helpMenuKeyboard, helpModuleKeyboard, helpCaption, walletCaption, dailyGiftCaption, weeklyGiftCaption, HELP_HOME, backKeyboard, btn, characterInfoRich, incorrectGuessHtml, captureCaption, claimEmptyRich, claimQuotaRich, wishlistRich, wishlistAddedRich, yourBidsRich, weeklyClaimedRich, exchangeCompleteRich, pinnedRich, favoriteConfirmKeyboard, favoriteConfirmRich, checkspawnRich, esc, groupInfoText, helpKeyboard, helpRich, homeKeyboard, homeText, mention, pinfoRich, premiumKeyboard, premiumRich, premiumText, profileRich, profileText, questKeyboard, questsRich, rankCaptionRich, rarityFilterKeyboard, rarityLabel, rarityRich, shopKeyboard, spawnCaption, spawnKeyboard, tourKeyboard, tourRich, tourText, walletKeyboard, walletText, achievementsRich } from './ui.js';
import { renderCollectionPanel, renderLeaderboardPanel, renderMarketPanel, renderSetsPanel, renderAuctionsPanel, renderOwnerPanel, renderOwnerRich, renderGearPanel, renderInventoryPanel, renderSipsPanel, deleteRarityCharacters, performXfer, performSpin, doBuyListing, doPlaceBid } from './panels.js';
import { cardHeading, heading, mdEscape, table as mdTable } from './rich.js';
import {
  handleGroupAutomation, handleGroupChatbot, handlePostComposerStep, handleSecretaryDm,
  handleSecretaryQuickInput, handleWaifuCommand, handleWordseekGuess, plainCommandName,
} from './waifuCommands.js';

const PRIVATE = (chat) => chat?.type === 'private';

export const BOT_COMMANDS = [
  { command: 'start', description: '✨ Open Summon Bot — menu & wallet' },
  { command: 'help', description: '❓ How to play' },
  { command: 'collection', description: '🎒 Your character album' },
  { command: 'profile', description: '👤 Your collector profile' },
  { command: 'daily', description: '📅 Daily coins + streak' },
  { command: 'spin', description: '🎲 Free spin every day' },
  { command: 'balance', description: '💰 Wallet' },
  { command: 'quests', description: '🎯 Daily quests' },
  { command: 'shop', description: '🛍️ Buy characters by rarity' },
  { command: 'market', description: '🏷️ Player market' },
  { command: 'sell', description: '💸 Sell a card back' },
  { command: 'auction', description: '🔨 Auctions — start or browse' },
  { command: 'bid', description: '💸 Bid on an auction' },
  { command: 'gift', description: '🎁 Gift a card to a player' },
  { command: 'pay', description: '💸 Pay coins to a player' },
  { command: 'trade', description: '🔁 Propose a card trade' },
  { command: 'top', description: '🏆 Leaderboards' },
  { command: 'check', description: '🔎 Look up a character' },
  { command: 'nguess', description: '🎲 Name-that-character quiz' },
  { command: 'hclaim', description: '🎁 Free claim every 24h' },
  { command: 'premium', description: '👑 Premium tiers (Stars)' },
  { command: 'jackpot', description: '🎰 Jackpot — 1,000🪙 ticket' },
  { command: 'sets', description: '🗂️ Series sets & bonuses' },
  { command: 'wishlist', description: '⭐ Your wishlist' },
  { command: 'redeem', description: '🎁 Redeem a code' },
  { command: 'checkspawn', description: '🎴 Is a character alive?' },
  { command: 'stats', description: '📊 Global stats' },
  { command: 'addchar', description: '🛡️ Add a character (reply to photo)' },
  { command: 'spawn', description: '🛡️ Force a spawn here' },
  { command: 'ginfo', description: '💬 Group overview' },
  { command: 'warn', description: '🛡️ Warn a member' },
  { command: 'ban', description: '🛡️ Ban a member' },
  { command: 'mute', description: '🛡️ Mute a member' },
  { command: 'lock', description: '🛡️ Lock the chat' },
  { command: 'owner', description: '🕹️ Owner panel' },
  { command: 'weekly', description: '📅 Weekly coin payout' },
  { command: 'exchange', description: '💱 Exchange Telegram Stars for coins' },
  { command: 'bio', description: '💫 Bio bonus reward' },
  { command: 'inv', description: '🎒 Your gear inventory' },
  { command: 'bomb', description: '💣 Bomb a player to steal a card' },
  { command: 'steal', description: '🦹 Steal coins from a player' },
  { command: 'skipticket', description: '🎟️ Use a skip ticket (1 daily · 2 bomb shield · 3 steal shield)' },
  { command: 'pincharacter', description: '📌 Pin a showcase character' },
  { command: 'wlang', description: '🌐 Set your language' },
  { command: 'tour', description: '🎓 Guided tour' },
  { command: 'rarity', description: '🎴 Rarity catalogue & prices' },
  { command: 'kill', description: '💀 Admin: remove character / deduct / wipe (reply)' },
  { command: 'setclaim', description: '🎁 Owner: set /hclaim rarity weight' },
  { command: 'claimweights', description: '🎁 /hclaim rarity weights' },
  { command: 'sips', description: '🔎 Paginated catalogue search' },
  { command: 'rank', description: '🏅 Your leaderboard positions' },
  { command: 'ctop', description: '🏆 Top catchers in this group' },
  { command: 'topgroups', description: '🏆 Top groups leaderboard' },
  { command: 'auctionstats', description: '📊 Your auction profit stats' },
  { command: 'wordseek', description: '🔍 WordSeek — group word puzzle' },
  { command: 'new', description: '🔍 Start a WordSeek puzzle' },
  { command: 'hint', description: '🔍 Reveal a WordSeek letter (−5 pts)' },
  { command: 'leaderboard', description: '🏆 WordSeek scores' },
  { command: 'myscore', description: '🏆 Your WordSeek score' },
  { command: 'suggestword', description: '📝 Suggest a WordSeek word' },
  { command: 'couple', description: '💞 Couple of the day' },
  { command: 'mycouple', description: '💞 Your daily partner' },
  { command: 'hug', description: '🤗 Send a hug invitation' },
  { command: 'pat', description: '🤗 Pat a group member' },
  { command: 'wave', description: '👋 Wave at a group member' },
  { command: 'font', description: '🔤 Preview Unicode font styles' },
  { command: 'style', description: '🔤 Apply a font style' },
  { command: 'stickerinfo', description: '🏷️ Sticker details and IDs' },
  { command: 'getsticker', description: '🏷️ Export a sticker file' },
  { command: 'q', description: '💬 Quote a message' },
  { command: 'mmf', description: '✍️ Caption a photo or sticker' },
  { command: 'ask', description: '🤖 Ask the assistant' },
  { command: 'tginfo', description: '🪪 Telegram identity info' },
  { command: 'aimemory', description: '🧠 Assistant memory controls' },
  { command: 'chatbot', description: '🤖 Toggle group assistant replies' },
  { command: 'plugins', description: '🧩 Waifu plugin switches (owner)' },
  { command: 'kiss', description: '💞 Send a kiss invitation' },
  { command: 'cuddle', description: '🥰 Send a cuddle invitation' },
  { command: 'highfive', description: '🙌 High-five a group member' },
  { command: 'slap', description: '👋 Playfully slap a group member' },
  { command: 'bonk', description: '🔨 Bonk a group member' },
  { command: 'kickk', description: '🦵 Kick a group member' },
  { command: 'poke', description: '👉 Poke a group member' },
  { command: 'wordend', description: '🔍 End the WordSeek puzzle' },
  { command: 'new4', description: '🔍 New 4-letter puzzle' },
  { command: 'new5', description: '🔍 New 5-letter puzzle' },
  { command: 'new6', description: '🔍 New 6-letter puzzle' },
  { command: 'stickerid', description: '🏷️ Sticker file IDs' },
  { command: 'stickerfile', description: '🏷️ Export the original sticker file' },
  { command: 'getvidsticker', description: '🏷️ Export a video sticker' },
  { command: 'chat', description: '🤖 Chat with the assistant' },
  { command: 'agent', description: '🤖 Read-only research mode' },
  { command: 'secretary', description: '🤖 Personal assistant controls' },
  { command: 'aiapi', description: '🤖 Assistant provider setup (owner)' },
  { command: 'doctor', description: '🩺 Runtime diagnostics' },
  { command: 'prefixcontrol', description: '⌨️ Prefix-free commands (owner)' },
  { command: 'automation', description: '⚡ Group automation (admin)' },
  { command: 'post', description: '📝 Compose and publish a post' },
  { command: 'waifus', description: '🌸 Random SFW anime image' },
  { command: 'getvideo', description: '🏷️ Export a video sticker' },
];

// ------------------------------------------------------------------ helpers
/** The uploadable media in a message: a photo, GIF/animation, or video. */
function mediaFromMessage(msg) {
  if (!msg) return null;
  if (msg.photo?.length) return { fileId: msg.photo.at(-1).file_id, kind: 'photo' };
  if (msg.animation) return { fileId: msg.animation.file_id, kind: 'animation' };
  if (msg.video) return { fileId: msg.video.file_id, kind: 'video' };
  if (msg.document && String(msg.document.mime_type ?? '').startsWith('video/')) return { fileId: msg.document.file_id, kind: 'video' };
  return null;
}

async function celebrate(result, guesser, chatId, spawnMessageId, guessMessageId, reactionText = 'Unknown time') {
  const { character } = result;
  if (guessMessageId) await react(chatId, guessMessageId, '❤️');
  // Fiona's captured card. The bounty includes the duplicate and milestone bonuses.
  const reward = (result.catchPay ?? 0) + (result.duplicateBonus ?? 0) + (result.milestoneBonus ?? 0);
  const fresh = (await store.getUser(guesser.id)) ?? guesser;
  const caption = captureCaption({
    catcherId: guesser.id,
    catcherName: guesser.firstName || guesser.name || 'collector',
    name: character.name,
    anime: character.series,
    rarity: rarityLabel(character.rarity),
    reactionText,
    bounty: reward,
    balance: fresh.balance,
  });
  let edited = false;
  if (spawnMessageId) {
    for (const edit of [
      () => api.editMessageCaption({ chat_id: chatId, message_id: spawnMessageId, caption, parse_mode: 'HTML' }),
      () => api.editMessageText({ chat_id: chatId, message_id: spawnMessageId, text: caption, parse_mode: 'HTML' }),
    ]) {
      try { await edit(); edited = true; break; } catch { /* wrong kind/old — fresh msg */ }
    }
  }
  if (!edited) await sendTextSafe(chatId, caption).catch(() => undefined);
}

async function afterCatch(user, character, card) {
  const wish = await store.wishlistOf(user.id);
  if (wish.includes(character.id)) {
    await store.removeWishlist(user.id, character.id);
    await sendRich(user.id, wishlistAlertRich(character.name)).catch(() => undefined);
  }
  // Fiona gear effects on catch: lucky ticket (+coins & an extra copy),
  // xp boost (double catch coins). Magnet pays out on the next /daily.
  const at = now();
  const notes = [];
  if ((await ownedUses(store, user.id, 'lucky', at)) > 0 && (await consumeItem(store, user.id, 'lucky', at)) > 0) {
    const freshU = (await store.getUser(user.id)) ?? user;
    await store.patchUser(user.id, { balance: freshU.balance + LUCKY_BONUS_COINS });
    if (card) await store.addCard({ userId: user.id, characterId: character.id, source: 'item', locked: false, obtainedAt: at });
    notes.push(`🍀 Lucky ticket: +${formatCoins(LUCKY_BONUS_COINS)}🪙 and a bonus copy!`);
  }
  if ((await ownedUses(store, user.id, 'xp', at)) > 0 && (await consumeItem(store, user.id, 'xp', at)) > 0) {
    const freshU = (await store.getUser(user.id)) ?? user;
    await store.patchUser(user.id, { balance: freshU.balance + CATCH_REWARD * (XP_MULTIPLIER - 1) });
    notes.push(`⚡ XP boost: catch coins ×${XP_MULTIPLIER}!`);
  }
  // Catch combo: rapid consecutive catches (within 10 min) pay a growing bonus.
  try {
    const comboRaw = await store.metaGet(`catchcombo:${user.id}`).catch(() => null);
    let combo = null;
    try { combo = comboRaw ? JSON.parse(comboRaw) : null; } catch { combo = null; }
    const comboN = combo && at - combo.at < 600 ? combo.n + 1 : 1;
    await store.metaSet(`catchcombo:${user.id}`, JSON.stringify({ n: comboN, at }));
    if (comboN >= 2) {
      const bonus = Math.min((comboN - 1) * 10, 100);
      const freshC = (await store.getUser(user.id)) ?? user;
      await store.patchUser(user.id, { balance: freshC.balance + bonus });
      notes.push(`🔥 Catch combo ×${comboN}: +${formatCoins(bonus)}🪙 bonus!`);
    }
  } catch { /* non-fatal */ }
  if (notes.length) {
    await sendTextSafe(user.id, `🎒 <b>${esc(character.name)}</b> caught!\n${notes.join('\n')}`).catch(() => undefined);
  }
}

/** Lifetime per-group catch counters for /ctop + /TopGroups (meta keys). */
async function bumpGroupScores(chatId, userId) {
  if (!Number.isFinite(chatId) || chatId >= 0) return;
  const g = await store.metaGet(`gscore:${chatId}`).catch(() => null);
  await store.metaSet(`gscore:${chatId}`, String((Number(g) || 0) + 1));
  const k = `gcatch:${chatId}:${userId}`;
  const cur = await store.metaGet(k).catch(() => null);
  await store.metaSet(k, String((Number(cur) || 0) + 1));
}

/** Resolve a user token (card id, character id, or name) to an owned character id. */
async function resolveOwnedCharacterId(userId, token) {
  const raw = String(token ?? '').trim();
  if (!raw) return null;
  if (/^\d+$/.test(raw)) {
    const n = Number(raw);
    const card = await store.getCard(n);
    if (card && card.userId === userId) return card.characterId;
    const mine = await store.cardsByUser(userId);
    if (mine.some((c) => c.characterId === n)) return n;
  }
  const found = await findCharacterByGuess(store, raw);
  return found ? found.id : null;
}

async function doSpawnNow(chatId, group) {
  const character = await pickSpawnCharacter(store, chatId);
  if (!character) return null;
  const t = now();
  const expiresAt = t + group.spawnSeconds;
  await store.putSpawn({ chatId, characterId: character.id, messageId: 0, expiresAt, hintUsed: false });
  const sent = await sendCharacterPhoto(chatId, character, spawnCaption(character, group, group.spawnSeconds), spawnKeyboard(false));
  await store.putSpawn({ chatId, characterId: character.id, messageId: sent.messageId, expiresAt, hintUsed: false });
  return character;
}

async function requirePerm(chatId, userId, perm, denied) {
  if (await hasPerm(userId, perm, chatId)) return true;
  await say(chatId, `⛔ ${denied ?? "You don't have permission for that."}`);
  return false;
}

function parseTwoArgs(args) {
  const parts = String(args).trim().split(/\s+/).filter(Boolean);
  return [parts[0] ?? '', parts.slice(1).join(' ')];
}

async function parseTarget(message, args) {
  const replied = message?.reply_to_message?.from;
  if (replied && !replied.is_bot) {
    const target = await resolveTarget(message, '');
    return { target, rest: args, rawTarget: String(replied.id) };
  }
  const [first, ...rest] = String(args).split(/\s+/).filter(Boolean);
  const target = first ? await resolveTarget(message, first) : null;
  return { target, rest: rest.join(' '), rawTarget: first ?? '' };
}

function parseDurationMinutes(raw, fallback = 10) {
  const m = /^(\d+)\s*([smhd])?$/.exec(String(raw ?? '').trim().toLowerCase());
  if (!m) return fallback;
  const value = Number(m[1]);
  const unit = m[2] ?? 'm';
  const mult = unit === 's' ? 1 / 60 : unit === 'h' ? 60 : unit === 'd' ? 1440 : 1;
  return Math.max(1, Math.round(value * mult));
}

// ------------------------------------------------------------------ FSM
const BOT_STARTED_AT = Date.now();
// CPU% is measured since the previous call, like Fiona's psutil cpu_percent(interval=None).
function processHealth() {
  const mem = memoryUsage();
  return { uptime: formatUptime(), rssMb: mem ? mem.rss / (1024 * 1024) : 0, cpuPct: cpuPercent() ?? 0 };
}
/** Fiona's uptime label: "2h 5m 3s". */
function formatUptime() {
  const total = Math.floor((Date.now() - BOT_STARTED_AT) / 1000);
  return `${Math.floor(total / 3600)}h ${Math.floor((total % 3600) / 60)}m ${total % 60}s`;
}

/** Buttons for /start: Add to Group, Support, Updates, Help and Owner, in Fiona's order. */
async function startButtons(store, userId) {
  return startKeyboard({
    botUsername: await getBotUsername(),
    supportUrl: await getSupportUrl(store),
    updatesUrl: await getUpdatesUrl(store),
    ownerId: await getOwnerId(store),
    languageLabel: languageName(await getUserLang(userId)),
  });
}

/** Owner snapshot of one user's wallet and premium (Fiona's User snapshot). */
async function snapshotCard(target) {
  const tier = tierOf(target.premiumTier, target.premiumUntil, now());
  const premiumLine = tier ? `${PREMIUM_TIER_BY_KEY[tier]?.label ?? tier} · until ${new Date(target.premiumUntil * 1000).toISOString().slice(0, 10)}` : 'None (free)';
  const cards = await store.cardsByUser(target.id);
  return userSnapshotRich({
    id: target.id, name: target.firstName || String(target.id), coins: formatCoins(target.balance),
    stars: await getStars(store, target.id), characters: cards.length, premiumLine,
  });
}

async function processFsm(message, user, chatId) {
  const text = message.text;
  if (!user || !chatId || !text || text.startsWith('/')) return false;
  const state = await store.getState(user.id, chatId);
  if (!state) return false;
  if (state.expiresAt <= now()) { await store.deleteState(user.id, chatId); return false; }
  const clear = () => store.deleteState(user.id, chatId);

  // Pending update/bulk/grant states wait for a button tap; let text pass through.
  if (state.action.startsWith('upd:pending:') || state.action === 'bulk:pending' || state.action === 'gp:tier' || state.action === 'up:review' || state.action.startsWith('adj:confirm:')) return false;

  if (state.action === 'inspect:target' || state.action.startsWith('adj:target:') || state.action.startsWith('adj:amount:')) {
    await clear();
    if (!(await isOwner(store, user.id))) { await say(chatId, '⛔ Owner only.'); return true; }
    const token = text.trim().split(/\s+/)[0] ?? '';
    const resolveUser = async () => (/^-?\d+$/.test(token) ? store.getUser(Number(token)) : store.getUserByUsername(token.replace(/^@/, '')));
    if (state.action === 'inspect:target') {
      const target = await resolveUser();
      if (!target) { await sendRich(chatId, targetNotFoundRich(token)); return true; }
      await sendRich(chatId, await snapshotCard(target));
      return true;
    }
    if (state.action.startsWith('adj:target:')) {
      const kind = state.action.slice('adj:target:'.length);
      const target = await resolveUser();
      if (!target) { await sendRich(chatId, targetNotFoundRich(token)); return true; }
      await store.setState({ userId: user.id, chatId, action: `adj:amount:${kind}:${target.id}`, data: '', expiresAt: now() + 120 });
      await sendRich(chatId, adjustPromptRich('amount', kind), { inline_keyboard: [[{ text: '✖ Cancel', callback_data: 'adj:x' }]] });
      return true;
    }
    const [, , kind, idRaw] = state.action.split(':');
    const raw = text.trim();
    const negative = raw.startsWith('-');
    const parsed = parsePrice(negative ? raw.slice(1) : raw);
    if (parsed === null || parsed === 0) { await say(chatId, '❌ Invalid amount — e.g. `25k` or `-500`.'); return true; }
    const amount = negative ? -parsed : parsed;
    const target = await store.getUser(Number(idRaw));
    if (!target) { await sendRich(chatId, targetNotFoundRich(idRaw)); return true; }
    await store.setState({ userId: user.id, chatId, action: `adj:confirm:${kind}:${target.id}:${amount}`, data: '', expiresAt: now() + 120 });
    await sendRich(chatId, adjustConfirmRich({ kind, targetName: target.firstName || String(target.id), amount }), {
      inline_keyboard: [[{ text: '✅ Confirm', callback_data: 'adj:ok', style: 'danger' }, { text: '✖ Cancel', callback_data: 'adj:x' }]],
    });
    return true;
  }

  if (state.action.startsWith('up:')) {
    const step = state.action.slice('up:'.length);
    const draft = JSON.parse(state.data || '{}');
    const value = text.trim();
    const keep = (action) => store.setState({ userId: user.id, chatId, action, data: JSON.stringify(draft), expiresAt: now() + 300 });
    if (step === 'name') {
      if (!value) { await say(chatId, 'Send a name for the character.'); return true; }
      if (await store.getCharacterByKey(normalizeName(value))) { await say(chatId, '❌ A character with that name already exists.'); return true; }
      draft.name = value;
      await keep('up:series');
      await sendRich(chatId, uploadStepRich(2, 'Send the series, or `-` to leave it blank.'), uploadCancelKeyboard());
      return true;
    }
    if (step === 'series') {
      draft.series = value === '-' ? '' : value;
      await keep('up:rarity');
      await sendRich(chatId, uploadStepRich(3, 'Send the rarity: a number from 1 to 18, or a rarity name.'), uploadCancelKeyboard());
      return true;
    }
    if (step === 'host') { await say(chatId, 'Pick a host with the buttons above, or cancel with /cancel.'); return true; }
    if (step === 'rarity') {
      const key = parseRarityInput(value);
      if (!key) { await say(chatId, '❌ Invalid rarity — use 1–18 or a rarity name.'); return true; }
      draft.rarity = key;
      await keep('up:review');
      await sendRich(chatId, uploadReviewRich({ name: draft.name, series: draft.series || '—', rarity: rarityLabel(key) }), {
        inline_keyboard: [[{ text: '✅ Add character', callback_data: 'up:ok', style: 'success' }, { text: '✖ Cancel', callback_data: 'up:x' }]],
      });
      return true;
    }
    return false;
  }

  if (state.action === 'gp:target') {
    await clear();
    if (!(await isOwner(store, user.id))) { await say(chatId, '⛔ Owner only.'); return true; }
    const [durKey, tierKey] = String(state.data ?? '').split('|');
    const dur = GRANT_DURATIONS[durKey];
    const tier = PREMIUM_TIER_BY_KEY[tierKey];
    if (!dur || !tier) { await say(chatId, '❌ This grant expired. Run /grantpremium again.'); return true; }
    const token = text.trim().split(/\s+/)[0] ?? '';
    const target = /^-?\d+$/.test(token) ? await store.getUser(Number(token)) : await store.getUserByUsername(token.replace(/^@/, ''));
    if (!target) { await sendRich(chatId, targetNotFoundRich(token)); return true; }
    const granted = await grantPremium(store, target.id, tier.key, now(), dur.days);
    if (!granted) { await say(chatId, '❌ Grant failed.'); return true; }
    await syncAchievements(store, granted, now());
    const until = new Date(granted.premiumUntil * 1000).toISOString().slice(0, 16).replace('T', ' ') + ' UTC';
    const active = PREMIUM_TIER_BY_KEY[granted.premiumTier]?.label ?? tier.label;
    await audit('Premium granted', `${target.id} · ${tier.key} · ${durKey} by ${user.id}`);
    await sendRich(chatId, premiumGrantDoneRich({ tierLabel: active, name: target.firstName || String(target.id), until }));
    return true;
  }

  if (state.action.startsWith('upd:field:')) {
    await clear();
    const [, , idRaw, field] = state.action.split(':');
    const character = await store.getCharacter(Number(idRaw));
    if (!character || !UPDATE_FIELDS.includes(field)) { await say(chatId, '❌ Character not found.'); return true; }
    const raw = text.trim();
    let rarityKey = null;
    if (field === 'rarity') {
      rarityKey = parseRarityInput(raw);
      if (!rarityKey) { await say(chatId, '❌ Invalid rarity — use 1–18 or a rarity name.'); return true; }
    }
    if (!fieldPatch(field, raw, rarityKey)) { await say(chatId, '❌ That value is empty.'); return true; }
    const oldValue = field === 'name' ? character.name : field === 'series' ? (character.series || '—') : rarityLabel(character.rarity);
    const newValue = field === 'rarity' ? rarityLabel(rarityKey) : raw;
    await store.setState({ userId: user.id, chatId, action: `upd:pending:${character.id}:${field}`, data: raw, expiresAt: now() + 120 });
    await sendRich(chatId, updatePreviewRich({ id: character.id, field: FIELD_TITLES[field], oldValue, newValue }), {
      inline_keyboard: [[{ text: '✅ Confirm', callback_data: 'upd:ok', style: 'success' }, { text: '✖ Cancel', callback_data: 'upd:x' }]],
    });
    return true;
  }

  if (state.action.startsWith('cfg:')) {
    await clear();
    const key = state.action.slice('cfg:'.length);
    const setting = SETTING_BY_KEY[key];
    if (!setting || !(await isOwner(store, user.id))) { await say(chatId, '⛔ Owner only.'); return true; }
    // Secrets never stay in the chat: remove the owner's message first.
    if (setting.kind === 'secret' && message.message_id) {
      await api.deleteMessage({ chat_id: chatId, message_id: message.message_id }).catch(() => undefined);
    }
    const result = await saveSetting(store, key, text);
    await say(chatId, result.message);
    if (result.ok) {
      await audit('Setting changed', `${key} by ${user.id}`);
      const rows = await readSettings(store);
      await sendRich(chatId, settingsRich(rows), settingsKeyboard(rows));
    }
    return true;
  }
  if (state.action === 'post_composer') {
    return handlePostComposerStep(message, user, message.chat);
  }
  if (state.action === 'auction_bid') {
    const amount = parsePrice(text);
    if (amount === null) {
      await say(chatId, "✏️ That doesn't look like an amount — try <code>25k</code> or <code>1.5m</code>…");
      return true;
    }
    await clear();
    await doPlaceBid(null, chatId, user, Number(state.data), amount);
    return true;
  }
  if (state.action === 'sellall_confirm') {
    await clear();
    if (text.trim().toLowerCase() !== 'yes') { await say(chatId, 'Cancelled — nothing sold.'); return true; }
    const { count, total } = await sellAllDuplicates(store, user);
    if (count) await sendRich(chatId, duplicateSaleRich({ count, total }));
    else await say(chatId, 'No duplicates to sell.');
    return true;
  }
  if (state.action.startsWith('gift:')) {
    await clear();
    const cardId = Number(state.action.slice('gift:'.length));
    const token = text.trim().split(/\s+/)[0];
    const target = /^-?\d+$/.test(token) ? await store.getUser(Number(token)) : await store.getUserByUsername(token);
    if (!target) { await sendRich(chatId, targetNotFoundRich(token)); return true; }
    const result = await giftCard(store, user, target.id, cardId);
    if (result.status === 'ok') {
      await say(chatId, `🎁 Gifted card <code>#${cardId}</code>!`);
      await sendTextSafe(target.id, `🎁 ${esc(user.firstName || 'Someone')} gifted you a card! Check /collection.`).catch(() => undefined);
    } else {
      await say(chatId, `❌ Can't gift (${result.status}).`);
    }
    return true;
  }
  if (state.action === 'broadcast') {
    await clear();
    const users = await store.listUsers(100_000);
    await sendRich(chatId, broadcastProgressRich(users.length)).catch(() => undefined);
    let sent = 0; let failed = 0;
    for (const recipient of users) {
      try { await sendTextSafe(recipient.id, text); sent += 1; } catch { failed += 1; }
    }
    await sendRich(chatId, broadcastDoneRich(sent, failed));
    return true;
  }
  if (state.action.startsWith('rdelete:')) {
    const rarityKey = state.action.slice('rdelete:'.length);
    await clear();
    if (text.trim().toLowerCase() !== 'yes') { await say(chatId, 'Rarity deletion cancelled — nothing deleted.'); return true; }
    const res = await deleteRarityCharacters(rarityKey);
    await say(chatId, `🧹 Deleted ${res.characters} character(s) of rarity <b>${esc(rarityKey)}</b> and every owned copy.`);
    await audit('Rarity delete', `${rarityKey} (${res.characters} chars) by ${user.id}`);
    return true;
  }
  if (state.action.startsWith('xfer:')) {
    const xid = state.action.slice('xfer:'.length);
    await clear();
    if (text.trim().toLowerCase() !== 'yes') { await say(chatId, 'Transfer cancelled — nothing moved.'); return true; }
    const res = await performXfer(xid);
    await say(chatId, res.ok ? `✅ Transfer complete: ${res.moved} card(s) moved. Revert within 1h with <code>/backtransfer ${xid}</code>.` : '❌ Transfer could not be completed (already done or expired).');
    return true;
  }
  if (state.action.startsWith('removeall:')) {
    const targetId = Number(state.action.slice('removeall:'.length));
    await clear();
    if (text.trim().toLowerCase() !== 'yes') { await sendRich(chatId, collectionResetCancelledRich()); return true; }
    await store.deleteUserFull(targetId);
    await sendRich(chatId, collectionResetDoneRich(targetId));
    await audit('Removeall', `${targetId} by ${user.id}`);
    return true;
  }
  await clear();
  return false;
}

// ------------------------------------------------------------------ premium


async function handleSuccessfulPayment(message, _user) {
  const payment = message.successful_payment;
  if (!payment) return;
  const [kind, tierKey, userIdRaw] = String(payment.invoice_payload).split(':');
  if (kind !== 'premium') return;
  const userId = Number(userIdRaw);
  const tier = PREMIUM_TIER_BY_KEY[tierKey];
  if (!tier || !Number.isFinite(userId)) return;
  const isNew = await store.addPayment({
    chargeId: payment.telegram_payment_charge_id, userId,
    payload: payment.invoice_payload, amount: payment.total_amount, at: now(), refunded: false,
  });
  if (!isNew) return; // Telegram retry — already fulfilled
  const granted = await grantPremium(store, userId, tier.key, now());
  if (granted) {
    await syncAchievements(store, granted, now());
    const until = granted.premiumUntil ? new Date(granted.premiumUntil * 1000).toISOString().slice(0, 16).replace('T', ' ') + ' UTC' : '';
    await sendRich(message.chat.id, premiumGrantedRich({ tierLabel: tier.label, emoji: tier.emoji, until, perks: tier.perks }));
    await audit('Premium purchase', `${userId} · ${tier.label} · ${payment.total_amount} XTR`);
  }
}

// ------------------------------------------------------------ typo rescue
function editDistance(a, b) {
  const m = a.length, n = b.length;
  if (!m) return n;
  if (!n) return m;
  let prev = Array.from({ length: n + 1 }, (_, i) => i);
  for (let i = 1; i <= m; i += 1) {
    const cur = [i];
    for (let j = 1; j <= n; j += 1) {
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    }
    prev = cur;
  }
  return prev[n];
}

const COMMAND_CANDIDATES = [
  ...BOT_COMMANDS.map((c) => c.command),
  'bal', 'wallet', 'harem', 'album', 'coll', 'me', 'pinfo', 'ach', 'badges', 'dailygift',
  'ref', 'net', 'wish', 'unwish', 'vip', 'buypremium', 'exchange', 'exch', 'biobonus',
  'summon', 'guess', 'grab', 'hunt', 'claim', 'search', 'find', 'info', 'charinfo',
  'sellcard', 'listcard', 'sellall', 'sellchar', 'mybids', 'myauctions', 'cancelauction',
  'auctionlist', 'auctionhistory', 'ginfo', 'groupinfo', 'savegroup', 'tour',
  'rarities', 'rarity', 'checkspawn', 'claimlist', 'chances', 'warns', 'unwarn', 'pin',
  'purge', 'lock', 'unlock', 'mute', 'unmute', 'kick', 'ban', 'unban', 'setwelcome',
  'tagall', 'owner', 'panel', 'backup', 'export', 'blocklist', 'synccommands',
  // Waifu plugins
  'wordseek', 'new', 'new4', 'new5', 'new6', 'hint', 'wordend', 'leaderboard', 'myscore',
  'suggestword', 'couple', 'mycouple', 'hug', 'kiss', 'cuddle', 'pat', 'highfive', 'slap',
  'bonk', 'kickk', 'poke', 'wave', 'waifus', 'neko', 'shinobu', 'megumin', 'bully', 'cry',
  'awoo', 'lick', 'smug', 'yeet', 'blush', 'smile', 'handhold', 'nom', 'bite', 'glomp',
  'happy', 'wink', 'dance', 'cringe', 'font', 'fonts', 'style', 'stickerid', 'stickerinfo',
  'stinfo', 'getsticker', 'stickerfile', 'getvidsticker', 'getvideo', 'q', 'qr', 'mmf',
  'ask', 'chat', 'agent', 'tginfo', 'aimemory', 'secretary', 'chatbot', 'automation',
  'aiapi', 'post', 'doctor', 'plugins', 'plugin', 'prefixcontrol', 'eval', 'musiccontrol',
];

function suggestCommand(name) {
  let best = null;
  let bestDist = Infinity;
  for (const cand of COMMAND_CANDIDATES) {
    const d = editDistance(name, cand);
    if (d < bestDist || (d === bestDist && cand.length < (best?.length ?? Infinity))) {
      best = cand;
      bestDist = d;
    }
  }
  const limit = Math.max(2, Math.floor(name.length / 3));
  return bestDist <= limit || best?.startsWith(name) || name.startsWith(best ?? '') ? best : null;
}

// ------------------------------------------------------------------ main
export async function handleMessage(message, ctx) {
  const chat = message.chat;
  const from = message.from;
  const chatId = chat?.id;
  const boot = await prepare(ctx.update, from, chat);
  if (!boot) return; // duplicate update — already handled
  const { user, group } = boot;
  if (boot.banned) return;
  if (group && chat?.type !== 'private') {
    const gcBlocked = await store.metaGet(`gcblock:${chatId}`).catch(() => null);
    if (gcBlocked === '1') {
      await api.leaveChat({ chat_id: chatId }).catch(() => undefined);
      return;
    }
  }

  try {
    // Payments ride inside message updates.
    if (message.successful_payment) { await handleSuccessfulPayment(message, user); return; }

    // Welcome for new members.
    if (message.new_chat_members?.length && group) {
      const botUsername = await getBotUsername().catch(() => null);
      for (const member of message.new_chat_members) {
        if (botUsername && member.username?.toLowerCase() === String(botUsername).toLowerCase()) {
          await audit('Bot added to group', `${chatId} · ${chat.title ?? ''}`);
          const intro = `${heading(2, '👋 Summon Bot joined!')}\n\n> Chat here — every **${group.spawnEvery}** messages a character spawns. Type its exact name to catch it!\n\n- 🎴 /collection — your album\n- 📅 /daily + /spin — free coins\n- 🛠️ /ginfo — group dashboard · /checkspawn — what's alive`;
          await sendRich(chatId, intro).catch(() => undefined);
          continue;
        }
        const text = (group.welcome || '')
          .replaceAll('{name}', mention({ id: member.id, firstName: member.first_name ?? 'collector' }));
        if (text) await say(chatId, text).catch(() => undefined);
      }
      return;
    }

    const text = message.text ?? message.caption ?? '';

    // Pending reply flows first (non-command text).
    if (user && chatId && text && !text.startsWith('/')) {
      if (await processFsm(message, user, chatId)) return;
    }

    // Prefix-free commands (owner toggle): "balance" without the slash.
    if (user && chat?.type === 'private' && text && !text.startsWith('/')) {
      const plain = await plainCommandName(text).catch(() => null);
      if (plain) {
        const rest = text.trim().slice(plain.length).trim();
        await handleCommand(plain, rest, message, user, group, ctx);
        return;
      }
    }

    // Private-DM secretary: quick replies first, then the opt-in AI answer.
    if (user && chat?.type === 'private' && text && !text.startsWith('/')) {
      if (await handleSecretaryQuickInput(message, user)) return;
      if (await handleSecretaryDm(message, user)) return;
    }

    const cmd = parseCommand(message.text ?? '');
    if (cmd) {
      // Soft anti-spam throttle: drop double-taps / scripted command floods
      // (owner exempt). Plain chat is never throttled — spawns need it.
      if (user && !(await isOwner(store, user.id).catch(() => false))) {
        const msNow = Date.now();
        const lastCmdMs = Number((await store.metaGet(`cmdcd:${user.id}`).catch(() => null)) ?? '0') || 0;
        if (lastCmdMs > 0 && msNow - lastCmdMs < 700) return; // double-tap / flood — drop quietly
        await store.metaSet(`cmdcd:${user.id}`, String(msNow)).catch(() => undefined);
      }
      try {
        await handleCommand(cmd.name, cmd.args, message, user, group, ctx);
      } catch (err) {
        // Read-only lookups get Fiona's specific "could not load" card.
        const card = unavailableRich(cmd.name);
        if (!card) throw err;
        console.error('[summon] command failed:', cmd.name, err?.message ?? err);
        await sendRich(chatId, card).catch(() => undefined);
      }
      return;
    }

    // Plain chat in groups: catches first, then spawn counting.
    if (!PRIVATE(chat) && user && group && (text || message.animation || message.video || message.video_note || message.photo || message.document)) {
      const t = now();
      const spawn = await store.getSpawn(chatId);
      const alive = spawn && spawn.expiresAt > t ? spawn : null;
      if (alive) {
        const character = await store.getCharacter(alive.characterId);
        const guessed = character ? await findCharacterByGuess(store, text) : null;
        if (character && guessed?.id === character.id) {
          const result = await tryCatch(store, chatId, user, text, t);
          if (result.status === 'caught') {
            const reactionSec = Math.max(0, t - (alive.expiresAt - (group.spawnSeconds ?? 0)));
            await celebrate(result, user, chatId, alive.messageId, message.message_id, `${reactionSec} seconds`);
            await afterCatch(user, result.character, result.card);
            await bumpGroupScores(chatId, user.id);
            return;
          }
        }
      }
      // WordSeek puzzles swallow matching-length dictionary words first.
      if (await handleWordseekGuess(message, user, chat)) return;
      // Group automation ("change group name to …") runs before spawn counting.
      if (await handleGroupAutomation(message, user, chat)) return;
      // Group chatbot: answer a mention or a reply to the bot.
      if (await handleGroupChatbot(message, user, chat)) return;
      if (!group.enabled) return;
      const { spawnReady } = await noteGroupMessage(store, group, user.id, t);
      if (spawnReady && !alive) await doSpawnNow(chatId, group);
    }
  } catch (err) {
    console.error('[summon] message failed:', err?.message ?? err);
    if (chatId) {
      await sendTextSafe(chatId, '⚠️ Something went wrong on my side — try again in a moment.').catch(() => undefined);
    }
  }
}

async function handleCommand(name, args, message, user, group, _ctx) {
  const chat = message.chat;
  const chatId = chat.id;
  const isPriv = PRIVATE(chat);
  const from = message.from;
  const needUser = () => { if (!user) throw new Error('no user'); return user; };

  // Fiona / Waifu plugin commands (WordSeek, fun, fonts, stickers, AI, owner).
  if (await handleWaifuCommand(name, args, message, user, group)) return;

  switch (name) {
    // ------------------------------------------------------------ home
    case 'start': {
      const u = needUser();
      const payload = args.trim();
      // Fiona's secretary deep link (https://t.me/<bot>?start=secretary) opens
      // the personal control panel instead of the home screen.
      if (isPriv && payload.toLowerCase() === 'secretary') {
        if (await handleWaifuCommand('secretary', '', message, user, group)) return;
      }
      if (isPriv && /^-?\d+$/.test(payload)) {
        const referrerId = Number(payload);
        const credited = await recordReferral(store, referrerId, u.id).catch(() => false);
        if (credited) {
          const me = (await store.getUser(u.id)) ?? u;
          const ref = await store.getUser(referrerId);
          if (ref) {
            await store.patchUser(u.id, { balance: me.balance + REFERRAL_COINS });
            await addStars(store, u.id, REFERRAL_STARS);
            await store.patchUser(referrerId, { balance: ref.balance + REFERRAL_COINS });
            await addStars(store, referrerId, REFERRAL_STARS);
          }
        }
      }
      // Fiona's /start: a group gets the group caption, a private chat gets
      // the How To Play card with latency and uptime.
      if (!isPriv) {
        await sendTextSafe(chatId, startGroupCaption({ botName: 'Summon Bot', groupTitle: chat.title || 'your group' }), { reply_markup: await startButtons(store, from.id) })
          .catch(async () => { await say(chatId, `Summon Bot is active in ${esc(chat.title || 'this group')}. Use /harem or /help.`); });
        return;
      }
      const sentAt = Number(message.date) * 1000;
      const pingMs = Number.isFinite(sentAt) && sentAt > 0 ? Math.max(1, Date.now() - sentAt) : 0;
      await sendTextSafe(chatId, startPrivateCaption({ botName: 'Summon Bot', botUsername: await getBotUsername(), pingMs, uptime: formatUptime() }), { reply_markup: await startButtons(store, from.id) })
        .catch(async () => { await say(chatId, '<b>Summon Bot</b> — use /harem, /profile, /grab or /help.'); });
      await audit('Start', `${from.id} · ${from.username ? '@' + from.username : from.first_name ?? ''}`);
      return;
    }
    case 'ping': {
      // Fiona's /ping: time the Telegram round trip, then edit the placeholder into a health table.
      const t0 = nowMs();
      const probe = await api.sendMessage({ chat_id: chatId, text: '🏓 Pinging…' });
      const responseMs = nowMs() - t0;
      const health = processHealth();
      await api.editMessageText({ chat_id: chatId, message_id: probe.message_id, text: pingHealthHtml({ responseMs, ...health }), parse_mode: 'HTML' })
        .catch(() => undefined);
      return;
    }
    case 'help': case 'menu': case 'commands': {
      const topicArg = args.trim().toLowerCase().split(/\s+/)[0];
      const moduleBody = topicArg ? helpModuleCaption(topicArg) : null;
      if (moduleBody) {
        await sendTextSafe(chatId, moduleBody, { reply_markup: helpModuleKeyboard() })
          .catch(async () => { await say(chatId, HELP_HOME, helpKeyboard('home', from?.language_code)); });
        return;
      }
      const topic = ['play', 'trade', 'staff', 'waifu'].includes(topicArg) ? topicArg : 'home';
      if (topic === 'home') {
        await sendTextSafe(chatId, helpCaption('Summon Bot'), { reply_markup: helpMenuKeyboard() })
          .catch(async () => { await say(chatId, HELP_HOME, helpKeyboard('home', from?.language_code)); });
        return;
      }
      await sendRich(chatId, helpRich(topic), helpKeyboard(topic, from?.language_code))
        .catch(async () => { await say(chatId, HELP_HOME, helpKeyboard('home', from?.language_code)); });
      return;
    }
    case 'cancel': {
      const pending = user ? await store.getState(user.id, chatId) : null;
      if (user) await store.deleteState(user.id, chatId);
      if (pending?.action.startsWith('up:')) { await sendRich(chatId, submissionCancelledRich()); return; }
      if (pending?.action.startsWith('gift:')) { await sendRich(chatId, giftCancelledRich()); return; }
      await say(chatId, 'Cancelled.');
      return;
    }

    // ------------------------------------------------------------ economy
    case 'balance': case 'bal': case 'wallet': {
      const u = needUser();
      const fresh = (await freshUser(u)) ?? u;
      await sendTextSafe(chatId, walletCaption({
        name: fresh.firstName || 'collector', coins: fresh.balance, stars: await getStars(store, u.id),
      }), { reply_markup: walletKeyboard() })
        .catch(async () => { await say(chatId, walletText(fresh, now()), walletKeyboard()); });
      return;
    }
    case 'daily': case 'dailygift': {
      const u = needUser();
      const result = await claimDaily(store, u, now());
      if (result.status === 'wait') {
        await say(chatId, `📅 Daily is ready in <b>${formatDuration(result.waitSeconds)}</b>.`);
        return;
      }
      let magnetNote = '';
      if ((await ownedUses(store, u.id, 'magnet', now())) > 0 && (await consumeItem(store, u.id, 'magnet', now())) > 0) {
        const withMagnet = (await store.getUser(u.id)) ?? u;
        await store.patchUser(u.id, { balance: withMagnet.balance + MAGNET_BONUS });
        magnetNote = `\n🧲 Magnet bonus: +${formatCoins(MAGNET_BONUS)}🪙`;
      }
      let surpriseNote = '';
      if (Math.random() < 0.10) {
        const dropKeys = ['magnet', 'lucky', 'xp', 'sshield', 'bshield', 'skip', 'freeze'];
        const dropKey = dropKeys[Math.floor(Math.random() * dropKeys.length)];
        if (await grantItem(store, u.id, dropKey, now())) {
          const dropItem = MARKET_ITEMS.find((m) => m.key === dropKey);
          surpriseNote = `\n🎁 Daily surprise: you found a <b>${dropItem ? esc(dropItem.name) : dropKey}</b>! Check /inv`;
        }
      }
      const freezeNote = result.freezeUsed ? '\n> ❄️ **Streak freeze used!** Your streak was saved.' : '';
      await sendTextSafe(chatId, dailyGiftCaption({ name: u.firstName || 'collector', amount: result.payout, total: result.balance }));
      await say(chatId, [
        cardHeading('Daily claimed', '📅'),
        `> **+${formatCoins(result.payout)}🪙**`,
        `> 🔥 Streak ${result.streak} · Balance ${formatCoins(result.balance)}${freezeNote}${magnetNote.replace(/\n/g, ' ')}${surpriseNote.replace(/\n/g, ' ')}`,
        ...(await badgeRich(u)),
      ].join('\n'), walletKeyboard());
      return;
    }
    case 'streak': {
      const u = needUser();
      const fresh = (await freshUser(u)) ?? u;
      const freezes = await ownedUses(store, u.id, 'freeze', now()).catch(() => 0);
      const dailyLeft = fresh.lastDaily > 0 ? Math.max(0, fresh.lastDaily + 86400 - now()) : 0;
      const dailyLine = fresh.lastDaily <= 0
        ? '📅 `/daily` is ready now!'
        : dailyLeft > 0
          ? `📅 Next \`/daily\` in **${formatDuration(dailyLeft)}**`
          : '📅 `/daily` is ready now — claim it to grow the streak!';
      await say(chatId, [
        cardHeading('Streak', '🔥'),
        `> **${fresh.streak}** days · best **${fresh.bestStreak}**`,
        `> ${dailyLine}`,
        `> ❄️ Streak freezes held: **${freezes}** — one is spent automatically if a day is ever missed. Get more in \`/market\`.`,
      ].join('\n'));
      return;
    }
    case 'spin': {
      const u = needUser();
      const result = await performSpin(u);
      await say(chatId, result.text, result.wait ? undefined : walletKeyboard());
      return;
    }
    case 'quests': {
      const u = needUser();
      const rolled = rollQuestDay(u, now());
      await sendRich(chatId, questsRich(rolled), questKeyboard(rolled, now()))
        .catch(async () => { await say(chatId, `<blockquote><b>🎯 Today's quests</b></blockquote>\n🎴 Catch — ${Math.min(rolled.questCatch, QUESTS.catch.goal)}/${QUESTS.catch.goal}\n💬 Messages — ${Math.min(rolled.questMsgs, QUESTS.msgs.goal)}/${QUESTS.msgs.goal}\nClaim rewards with the buttons.`, questKeyboard(rolled, now())); });
      return;
    }
    case 'achievements': case 'ach': case 'badges': {
      const u = needUser();
      const have = new Set(await store.achievementsOf(u.id));
      const lines = ACHIEVEMENTS.map(([key, label]) => `${have.has(key) ? '✅' : '▫️'} ${label}`);
      await sendRich(chatId, achievementsRich(have))
        .catch(async () => { await say(chatId, `<blockquote><b>🏅 Badges</b> (${have.size}/${ACHIEVEMENTS.length})</blockquote>\n${lines.join('\n')}\n🎁 Claim coin rewards for unlocked badges in the Mini App (🎮 Games tab).`); });
      return;
    }
    case 'redeem': {
      const u = needUser();
      if (!args.trim()) { await say(chatId, 'Usage: <code>/redeem SUMMON-XXXXXX</code>'); return; }
      const result = await redeemCode(store, u, args.trim(), now());
      if (result.status === 'ok') {
        const bonus = result.character ? `\n🎴 You got <b>${esc(result.character.name)}</b>!` : '';
        await say(chatId, `🎁 Code redeemed: <b>+${formatCoins(result.coins)} 🪙</b>${bonus}`);
      } else if (result.status === 'invalid') await say(chatId, "❌ That code doesn't exist.");
      else if (result.status === 'already') await say(chatId, "❌ You've already used this code.");
      else await say(chatId, '❌ This code has no uses left.');
      return;
    }
    case 'jackpot': {
      const u = needUser();
      const sub = args.trim().toLowerCase();
      if (sub === '' || sub === 'info' || sub === 'help') {
        const left = await jackpotPlaysLeft(store, u.id, now());
        await say(chatId, `🎰 <b>Dice jackpot</b>\nRoll 3 dice: total <b>${JACKPOT_MIN_SCORE}+</b> wins <b>${formatCoins(JACKPOT_REWARD)}🪙</b>; anything else pays 5× your score.\n🎟️ ${JACKPOT_DAILY_LIMIT} plays/day · ${left} left today.\nSend <code>/jackpot roll</code> to play!`);
        return;
      }
      const faces = [];
      for (let i = 0; i < 3; i += 1) {
        try { const d = await api.sendDice({ chat_id: chatId, emoji: '🎲' }); faces.push(d.dice?.value ?? 1); }
        catch { faces.push(1 + Math.floor(Math.random() * 6)); }
      }
      const result = await rollJackpot(store, u, faces, now());
      if (result.status === 'limit') {
        await say(chatId, `🎰 Daily limit reached (${JACKPOT_DAILY_LIMIT} plays/day). Next plays in <b>${formatDuration(result.waitSeconds)}</b>.`);
        return;
      }
      await say(chatId, `${result.jackpot ? '🎉 <b>JACKPOT!</b>' : '🎲'} You rolled <b>${faces.join(' + ')} = ${result.score}</b>\n+<b>${formatCoins(result.payout)}🪙</b>${result.jackpot ? '' : ' (5× score)'} · Balance ${formatCoins(result.balance)}\n🎟️ ${result.playsLeft} play(s) left today.`, walletKeyboard());
      return;
    }
    case 'drawjackpot': {
      await say(chatId, `🎰 The jackpot is dice-based now: /jackpot roll — 3 dice, ${JACKPOT_MIN_SCORE}+ wins ${formatCoins(JACKPOT_REWARD)}🪙, ${JACKPOT_DAILY_LIMIT} plays/day.`);
      return;
    }
    case 'referrals': case 'referral': case 'ref': case 'refer': {
      const u = needUser();
      const count = await referralCount(store, u.id);
      await say(chatId, `👥 <b>Your referrals:</b> ${count}\nYou and each friend who starts with your link both earn <b>${formatCoins(REFERRAL_COINS)}🪙 + ${REFERRAL_STARS}⭐</b>:\n<code>https://t.me/${(await getBotUsername()) ?? 'YOUR_BOT'}?start=${u.id}</code>`);
      return;
    }
    case 'sets': case 'setbonus': case 'setlist': {
      const u = needUser();
      const arg = args.trim();
      if (arg) {
        const claimed = await claimSetBonus(store, u, arg, now());
        if (claimed.status === 'ok') {
          await say(chatId, `🗂️ Set bonus claimed: <b>+${formatCoins(claimed.bonus)}🪙</b> for completing <b>${esc(arg)}</b>!`);
        } else if (claimed.status === 'incomplete') {
          await say(chatId, `🗂️ <b>${esc(arg)}</b> — ${claimed.owned}/${claimed.total} owned. Collect the rest to claim ${formatCoins(claimed.total * 2500)}🪙.`);
        } else if (claimed.status === 'unknown_series') {
          await say(chatId, '❌ Unknown series. Try <code>/sets</code> to list them.');
        } else {
          await say(chatId, '✅ Set bonus already claimed for that series.');
        }
        return;
      }
      const progress = await setsProgress(store, u.id);
      // Fiona's sets dashboard: her card plus her view tabs.
      const panel = renderSetsPanel(progress, 'progress');
      await say(chatId, panel.text, panel.keyboard);
      return;
    }
    case 'value': case 'networth': case 'net': case 'collectionvalue': case 'colvalue': case 'haremvalue': {
      const u = needUser();
      const value = await collectionValue(store, u.id);
      const cards = await store.cardsByUser(u.id);
      await sendRich(chatId, collectionValueRich({ value, cards: cards.length }));
      return;
    }

    // ------------------------------------------------------------ Fiona wallet & gear
    case 'weekly': {
      const u = needUser();
      const result = await claimWeekly(store, u, now());
      if (result.status === 'ok') {
        const tier = tierOf(u.premiumTier, u.premiumUntil, now());
        await sendTextSafe(chatId, weeklyGiftCaption({ name: u.firstName || 'collector', amount: result.amount, total: result.balance }));
        await say(chatId, `📅 <b>Weekly payout claimed!</b> +${formatCoins(result.amount)}🪙${tier ? ' (👑 premium boosted)' : ''}\nBalance ${formatCoins(result.balance)} · Come back next week!`, walletKeyboard());
      } else {
        // Days until the next Monday (UTC), never below one.
        const day = new Date(now() * 1000).getUTCDay();
        const daysLeft = Math.max(1, ((8 - day) % 7) || 7);
        await sendRich(chatId, weeklyClaimedRich(daysLeft));
      }
      return;
    }
    case 'exchange': case 'exch': {
      const u = needUser();
      const starsNow = await getStars(store, u.id);
      const balance = (await store.getUser(u.id))?.balance ?? u.balance;
      const raw = args.trim().split(/\s+/)[0];
      const stars = Number(raw);
      if (!Number.isFinite(stars) || stars <= 0) {
        await say(chatId, `💱 <b>Stars wallet</b>\n⭐ Stars: <b>${starsNow}</b> · 🪙 Coins: <b>${formatCoins(balance)}</b>\nRate: 1⭐ = ${formatCoins(EXCHANGE_RATE)}🪙 · minimum ${EXCHANGE_MIN_STARS}⭐ per exchange.\nUsage: <code>/exchange 100</code>`, walletKeyboard());
        return;
      }
      const result = await exchangeStars(store, u, Math.floor(stars));
      if (result.status === 'ok') {
        const starsLeft = await getStars(store, u.id);
        await sendRich(chatId, exchangeCompleteRich({
          stars: Math.floor(stars), coins: result.coins, starsLeft, coinsLeft: result.balance,
        }), walletKeyboard());
      } else if (result.status === 'min') {
        await say(chatId, `💱 Minimum exchange is ${EXCHANGE_MIN_STARS}⭐ (1⭐ = ${formatCoins(EXCHANGE_RATE)}🪙).`);
      } else {
        await say(chatId, `❌ Not enough stars — you have ${starsNow}⭐. Earn more with /referrals and /bio.`);
      }
      return;
    }
    case 'bio': case 'biobonus': {
      const u = needUser();
      if (await bioBonusClaimed(store, u.id)) {
        await say(chatId, '💫 Bio bonus already claimed — thanks for repping Summon Bot!');
        return;
      }
      const botUsername = await getBotUsername();
      let bio = '';
      try { const full = await api.getChat({ chat_id: u.id }); bio = full?.bio ?? ''; } catch { bio = ''; }
      if (!botUsername || !bio.includes('@' + botUsername)) {
        await say(chatId, `💫 Put <b>@${esc(botUsername ?? 'YOUR_BOT')}</b> in your Telegram bio, then run /bio again for +${BIO_BONUS_STARS}⭐ and +${formatCoins(BIO_BONUS_COINS)}🪙.`);
        return;
      }
      const result = await claimBioBonus(store, u, now());
      if (result.status === 'claimed') {
        await say(chatId, `💫 <b>Bio bonus claimed!</b> +${BIO_BONUS_STARS}⭐ and +${formatCoins(BIO_BONUS_COINS)}🪙 — thank you for repping Summon Bot!`, walletKeyboard());
      } else {
        await say(chatId, '💫 Bio bonus already claimed.');
      }
      return;
    }
    case 'inv': case 'inventory': {
      const u = needUser();
      const panel = await renderInventoryPanel(u);
      await say(chatId, panel.text, panel.keyboard);
      return;
    }
    case 'bomb': {
      const u = needUser();
      const target = await resolveTarget(message, args);
      if (!target || target.id === u.id) {
        await say(chatId, '💣 Usage: reply to someone (or <code>/bomb @user</code>) to bomb them and steal one unlocked card. Bomb costs 100,000🪙 in /market (free for 👑 premium), 24h cooldown. Shields block it.');
        return;
      }
      const result = await bombTarget(store, u, target.id, now(), () => Math.random());
      if (result.status === 'ok') {
        await say(chatId, `💣 <b>Boom!</b> ${mention(u)} bombed ${mention(target)} and stole ${result.character ? `${result.character.art} <b>${esc(result.character.name)}</b>` : 'a card'}!`);
        await sendTextSafe(target.id, `💣 You were bombed by ${esc(u.firstName || 'someone')} — one card was stolen. Bomb shields (/market) block future bombs.`).catch(() => undefined);
      } else if (result.status === 'blocked_shield') {
        await say(chatId, `🛡️ ${mention(target)}'s <b>bomb shield</b> blocked the attack (their shield was consumed).`);
      } else if (result.status === 'cooldown') {
        await say(chatId, `💣 Bomb recharges in <b>${formatDuration(result.waitSeconds)}</b>.`);
      } else if (result.status === 'no_item') {
        await say(chatId, '💣 You need a bomb first — buy one in /market (100,000🪙, free for 👑 premium).');
      } else if (result.status === 'empty') {
        await say(chatId, `💣 ${mention(target)} has no unlocked cards to steal.`);
      } else if (result.status === 'no_target') {
        await say(chatId, '❌ That user has not started the bot yet.');
      } else {
        await say(chatId, '❌ Bomb failed.');
      }
      return;
    }
    case 'steal': {
      const u = needUser();
      const target = await resolveTarget(message, args);
      if (!target || target.id === u.id) {
        await say(chatId, '🦹 Usage: reply to someone (or <code>/steal @user</code>) to steal some of their coins. 1h cooldown; richer players are safer. Steal shields (/market) block thieves.');
        return;
      }
      const result = await stealCoins(store, u, target.id, now(), () => Math.random());
      if (result.status === 'ok') {
        await say(chatId, `🦹 ${mention(u)} stole <b>+${formatCoins(result.amount)}🪙</b> from ${mention(target)}!`);
        await sendTextSafe(target.id, `🦹 ${esc(u.firstName || 'Someone')} stole ${formatCoins(result.amount)}🪙 from you! A steal shield (/market) blocks the next thief.`).catch(() => undefined);
      } else if (result.status === 'blocked_shield') {
        await say(chatId, `🔒 ${mention(target)}'s <b>steal shield</b> blocked the theft (their shield was consumed).`);
      } else if (result.status === 'cooldown') {
        await say(chatId, `🦹 Steal again in <b>${formatDuration(result.waitSeconds)}</b>.`);
      } else if (result.status === 'broke') {
        await say(chatId, `💸 ${mention(target)} has no coins to steal.`);
      } else if (result.status === 'no_target') {
        await say(chatId, '❌ That user has not started the bot yet.');
      } else {
        await say(chatId, '❌ Steal failed.');
      }
      return;
    }
    case 'skipticket': {
      const u = needUser();
      const mode = Number(args.trim().split(/\s+/)[0]);
      if (mode !== 1 && mode !== 2 && mode !== 3) {
        await say(chatId, '🎟️ Usage: <code>/skipticket 1</code> — reset today\'s daily · <code>2</code> — load a bomb shield · <code>3</code> — load a steal shield. Buy tickets in /market (25,000🪙, free for 👑 premium).');
        return;
      }
      const result = await useSkipTicket(store, u, mode, now());
      if (result.status === 'ok') {
        await say(chatId, mode === 1
          ? '⏰ <b>Daily reset!</b> Claim /daily again right away.'
          : mode === 2
            ? '🛡️ <b>Bomb shield loaded</b> — the next bomb against you will fizzle.'
            : '🔒 <b>Steal shield loaded</b> — the next thief leaves empty-handed.');
      } else if (result.status === 'no_item') {
        await say(chatId, '🎟️ No skip ticket held — buy one in /market (25,000🪙 middle tier, free for 👑 premium).');
      } else {
        await say(chatId, '❌ Could not use that ticket.');
      }
      return;
    }
    case 'pincharacter': case 'hpin': {
      const u = needUser();
      const token = args.trim();
      if (!token) { await say(chatId, `📌 Usage: <code>/pincharacter &lt;character name | card id&gt;</code> — pin up to ${PIN_CAP} owned characters to your showcase. /pinlist views them.`); return; }
      const characterId = await resolveOwnedCharacterId(u.id, token);
      if (characterId === null) { await say(chatId, `❌ No owned character matching “${esc(token)}”. Catch or buy it first.`); return; }
      const result = await pinCharacter(store, u, characterId);
      const ch = await store.getCharacter(characterId);
      const label = ch ? `${ch.art} <b>${esc(ch.name)}</b>` : token;
      if (result.status === 'ok') await say(chatId, `📌 Pinned ${label} (${result.pinned.length}/${PIN_CAP}). View with /pinlist.`);
      else if (result.status === 'already') await say(chatId, `📌 ${label} is already pinned.`);
      else if (result.status === 'cap') await say(chatId, `📌 Pin limit reached (${PIN_CAP}). Remove one with /hunpin first.`);
      else await say(chatId, "❌ You don't own that character yet.");
      return;
    }
    case 'hunpin': case 'unpincharacter': {
      const u = needUser();
      const token = args.trim();
      if (!token) { await say(chatId, 'Usage: <code>/hunpin &lt;character name | card id&gt;</code>'); return; }
      const pinnedBefore = await pinnedOf(store, u.id);
      let characterId = null;
      if (/^\d+$/.test(token) && pinnedBefore.includes(Number(token))) characterId = Number(token);
      if (characterId === null) characterId = await resolveOwnedCharacterId(u.id, token);
      if (characterId === null) { await say(chatId, `❌ Nothing pinned matching “${esc(token)}”.`); return; }
      const after = await unpinCharacter(store, u.id, characterId);
      const ch = await store.getCharacter(characterId);
      await say(chatId, after.length < pinnedBefore.length
        ? `📌 Unpinned ${ch ? `${ch.art} <b>${esc(ch.name)}</b>` : token}.`
        : `📌 ${ch ? esc(ch.name) : token} was not pinned.`);
      return;
    }
    case 'pinlist': case 'pinnedcharacters': {
      const u = needUser();
      const target = (await resolveTarget(message, '')) ?? u;
      const pinned = await pinnedOf(store, target.id);
      if (pinned.length === 0) { await say(chatId, `📌 ${target.id === u.id ? 'You have' : mention(target) + ' has'} no pinned characters yet.`); return; }
      const entries = [];
      for (const cid of pinned) {
        const ch = await store.getCharacter(cid);
        if (ch) entries.push({ art: ch.art, name: ch.name, rarity: ch.rarity, series: ch.series });
      }
      const title = target.id === u.id ? 'Your pinned characters' : `${target.firstName || 'Collector'}'s pinned characters`;
      await sendRich(chatId, pinnedRich(title, entries, PIN_CAP));
      return;
    }
    case 'wlang': case 'wlanguage': case 'wsetlang': {
      const u = needUser();
      const lang = args.trim().toLowerCase().split(/\s+/)[0];
      if (!/^[a-z]{2}(-[a-z]{2})?$/.test(lang)) {
        await say(chatId, '🌐 Usage: <code>/wlang en</code> — set your language (e.g. en, hi, es, pt, ar, ru).');
        return;
      }
      await setUserLang(u.id, lang);
      await say(chatId, `🌐 Language set to <b>${esc(lang.toUpperCase())}</b>. Panels and replies will honour it where translations exist.`);
      return;
    }
    case 'tour': {
      await sendRich(chatId, tourRich(0), tourKeyboard(0))
        .catch(async () => { await say(chatId, tourText(0), tourKeyboard(0)); });
      return;
    }
    case 'rarity': case 'rarities': {
      const chars = await store.listCharacters();
      const counts = {};
      for (const c of chars) counts[c.rarity] = (counts[c.rarity] ?? 0) + 1;
      const weights = await store.getWeights(0);
      const lines = ['<blockquote><b>🎴 Rarity catalogue</b></blockquote>', '<i>Shop price · spawn weight · characters in catalogue</i>'];
      const richRows = [];
      for (const r of RARITIES) {
        const sm = seasonalMultiplier(r.key, new Date());
        richRows.push({ emoji: r.emoji, label: r.label, price: r.price, weight: weights[r.key] ?? r.weight, count: counts[r.key] ?? 0, seasonal: sm });
        lines.push(`${rarityLabel(r.key)} <b>${esc(r.label)}</b> — ${formatCoins(r.price)}🪙 · weight ${weights[r.key] ?? r.weight} · ${counts[r.key] ?? 0} 🎴${sm > 1 ? ` · 🎉 <b>in season ×${sm}</b>` : ''}`);
      }
      await sendRich(chatId, rarityRich(richRows))
        .catch(async () => { await say(chatId, lines.join('\n')); });
      return;
    }

    case 'st': case 'server': {
      const t0 = Date.now();
      const [users, groups, characters, cards] = await Promise.all([
        store.countUsers().catch(() => 0),
        store.listGroups().then((g) => g.length).catch(() => 0),
        store.countCharacters().catch(() => 0),
        store.countCards().catch(() => 0),
      ]);
      await say(chatId, `<blockquote><b>🖥️ Server status</b></blockquote>🏓 Ping: <b>${Date.now() - t0} ms</b>\n👥 Users: <b>${users}</b> · 💬 Groups: <b>${groups}</b>\n🎴 Characters: <b>${characters}</b> · 🃏 Cards: <b>${cards}</b>\n⏰ ${new Date().toISOString().replace('T', ' ').slice(0, 19)} UTC`);
      return;
    }

    // ------------------------------------------------------------ round 4: Fiona leftovers+
    case 'waifu': {
      const u = needUser();
      const fresh = (await freshUser(u)) ?? u;
      const kb = homeKeyboard({
        lang: from?.language_code, botUsername: await getBotUsername(), privateChat: isPriv,
        supportUrl: await getSupportUrl(store), webappUrl: await getWebappUrl(store),
      });
      await say(chatId, homeText(fresh, isPriv), kb);
      return;
    }
    case 'sips': {
      const u = needUser();
      const query = args.trim();
      if (!query) { await say(chatId, '🔎 Usage: <code>/sips &lt;search text&gt;</code> — paginated catalogue search (try a name fragment or series).'); return; }
      const page = Math.max(0, Number(args.trim().split(/\s+/).pop()) || 0);
      const panel = await renderSipsPanel(page > 0 ? query.replace(/\s+\d+$/, '') : query, page, u.id);
      await say(chatId, panel.text, panel.keyboard);
      return;
    }
    case 'ctop': {
      if (isPriv) { await say(chatId, '🏆 /ctop shows this group\'s top catchers — run it inside a group.'); return; }
      const rows = (await store.metaList(`gcatch:${chatId}:`).catch(() => []))
        .map((r) => ({ uid: Number(r.key.split(':').pop()), n: Number(r.value) || 0 }))
        .filter((r) => Number.isInteger(r.uid) && r.n > 0)
        .sort((a, b) => b.n - a.n)
        .slice(0, 10);
      const medal = (i) => (i === 0 ? '🥇' : i === 1 ? '🥈' : i === 2 ? '🥉' : `<code>${String(i + 1).padStart(2, '0')}</code>`);
      const table = [];
      for (let i = 0; i < rows.length; i += 1) {
        const u = await store.getUser(rows[i].uid);
        const label = u ? mention(u) : `<code>${rows[i].uid}</code>`;
        table.push([medal(i), label, `<b>${rows[i].n.toLocaleString('en-US')}</b>`]);
      }
      // Fiona's rank caption: heading, italic eyebrow, real table, italic footer.
      const card = rankCaptionRich({
        title: 'GROUP CHALLENGERS',
        eyebrow: 'Most characters guessed in this group',
        rows: table,
        empty: 'No guesses in this group yet. Be the first!',
        footer: 'Every guess sharpens your eye — climb this group\'s board.',
      });
      await sendRich(chatId, card, backKeyboard('nav:home'))
        .catch(async () => { await say(chatId, card, backKeyboard('nav:home')); });
      return;
    }
    case 'topgroups': {
      const rows = (await store.metaList('gscore:').catch(() => []))
        .map((r) => ({ cid: Number(r.key.slice('gscore:'.length)), n: Number(r.value) || 0 }))
        .filter((r) => Number.isFinite(r.cid) && r.n > 0)
        .sort((a, b) => b.n - a.n)
        .slice(0, 10);
      const medal = (i) => (i === 0 ? '🥇' : i === 1 ? '🥈' : i === 2 ? '🥉' : `<code>${String(i + 1).padStart(2, '0')}</code>`);
      const table = [];
      for (let i = 0; i < rows.length; i += 1) {
        const g = await store.getGroup(rows[i].cid).catch(() => null);
        table.push([medal(i), `<b>${esc(g?.title || `Group ${rows[i].cid}`)}</b>`, `<b>${rows[i].n.toLocaleString('en-US')}</b>`]);
      }
      const card = rankCaptionRich({
        title: 'TOP 10 GROUPS',
        eyebrow: 'Communities that caught the most characters',
        rows: table,
        empty: 'No group rankings yet. Be the first community on the board!',
        footer: 'Keep playing together — every correct guess lifts the group.',
      });
      await sendRich(chatId, card, backKeyboard('nav:home'))
        .catch(async () => { await say(chatId, card, backKeyboard('nav:home')); });
      return;
    }
    case 'rank': {
      const u = needUser();
      const target = (await resolveTarget(message, '')) ?? u;
      const fresh = (await freshUser(target)) ?? target;
      const [byCoins, byClaims] = await Promise.all([
        store.topUsers('balance', 1000), store.topUsers('claims', 1000),
      ]);
      const cards = await store.cardsByUser(target.id);
      const unique = new Set(cards.map((c) => c.characterId)).size;
      const rankLine = (list, label, valueOf, unit) => {
        const idx = list.findIndex((x) => x.id === target.id);
        if (idx < 0) return `${label}: <b>beyond #1000</b>`;
        const above = idx > 0 ? list[idx - 1] : null;
        const gap = above ? Math.max(0, valueOf(above) - valueOf(fresh)) : 0;
        return `${label}: <b>#${idx + 1}</b>${above ? ` · ${formatCoins(gap)}${unit} behind #${idx} (${esc(above.firstName || 'collector')})` : ' · 👑 top of the board!'}`;
      };
      await say(chatId, [
        `<blockquote><b>🏅 ${esc(fresh.firstName || 'Collector')}'s rank</b></blockquote>`,
        `💰 Balance: <b>${formatCoins(fresh.balance)}🪙</b>`,
        `🎴 Cards: <b>${cards.length}</b> (${unique} unique) · 🎁 Claims: <b>${fresh.claims}</b>`,
        rankLine(byCoins, '💰 Coins rank', (x) => x.balance, '🪙'),
        rankLine(byClaims, '🎴 Catches rank', (x) => x.claims, '🎴'),
      ].join('\n'));
      return;
    }
    case 'add': {
      const parts = args.trim().split(/\s+/).filter(Boolean);
      const kind = (parts[0] ?? '').toLowerCase();
      const usage = '⚡ <b>/add</b>\n• <code>/add c &lt;amount&gt; [target]</code> — credit coins (negative deducts)\n• <code>/add b &lt;amount&gt; [target]</code> — credit Stars ⭐\n• <code>/add &lt;name&gt; &lt;series&gt; &lt;rarity 1-18&gt; &lt;image-url&gt;</code> — add a character\nTarget: reply to their message, or pass <code>@user</code> / id.';
      if (kind === 'c' || kind === 'coin' || kind === 'coins' || kind === 'b' || kind === 'star' || kind === 'stars') {
        if (!(await requirePerm(chatId, from.id, 'economy'))) return;
        const rawAmount = parts[1] ?? '';
        const negative = rawAmount.startsWith('-');
        const parsed = parsePrice(negative ? rawAmount.slice(1) : rawAmount);
        if (parsed === null || parsed === 0) { await say(chatId, '❌ Invalid amount — e.g. <code>/add c 25k</code> or <code>/add b 500</code>.'); return; }
        const amount = negative ? -parsed : parsed;
        const target = (await resolveTarget(message, parts.slice(2).join(' '))) ?? user;
        if (!target) { await say(chatId, usage); return; }
        if (kind === 'c' || kind === 'coin' || kind === 'coins') {
          const next = Math.max(0, target.balance + amount);
          await store.patchUser(target.id, { balance: next });
          await sendRich(chatId, adminCreditRich({ amount: formatCoins(Math.abs(amount)), unit: '🪙', targetName: target.firstName || String(target.id), newBalance: formatCoins(next), negative: amount < 0 }));
        } else {
          const before = await getStars(store, target.id);
          const after = Math.max(0, before + amount);
          await addStars(store, target.id, after - before);
          await sendRich(chatId, adminCreditRich({ amount: Math.abs(amount), unit: '⭐', targetName: target.firstName || String(target.id), newBalance: `${after}⭐`, negative: amount < 0 }));
        }
        await audit('Admin /add', `${kind} ${amount} -> ${target.id} by ${from.id}`);
        return;
      }
      // character form: /add <name> <series...> <rarity> <direct host link>
      if (!(await requirePerm(chatId, from.id, 'chars', 'Only character admins can add characters.'))) return;
      const rawUrl = parts[parts.length - 1] ?? '';
      const rarityToken = parts[parts.length - 2] ?? '';
      const rarity = /^\d+$/.test(rarityToken) ? RARITIES[Number(rarityToken) - 1] : rarityFromText(rarityToken);
      if (parts.length < 4 || !/^https?:\/\//.test(rawUrl) || !rarity) { await say(chatId, usage); return; }
      let media;
      try { media = requireCharacterMediaUrl(rawUrl); } catch (err) { await say(chatId, `❌ ${esc(err.message)}`); return; }
      const url = media.url;
      const charName = parts[0];
      const series = parts.slice(1, -2).join(' ') || 'Summon Originals';
      const nameKey = normalizeName(charName);
      if (await store.getCharacterByKey(nameKey)) { await say(chatId, `❌ “${esc(charName)}” already exists (#${(await store.getCharacterByKey(nameKey))?.id}).`); return; }
      const created = await store.addCharacter({ name: charName, nameKey, series, rarity: rarity.key, photo: url, catchCount: 0, art: '🎴' });
      await say(chatId, `🎴 Character added: <b>${esc(created.name)}</b> · ${esc(created.series)} · ${rarityLabel(created.rarity)} · <code>#${created.id}</code>`);
      return;
    }
    case 'findani': {
      if (!(await requirePerm(chatId, from.id, 'chars'))) return;
      const series = args.trim();
      if (!series) { await say(chatId, 'Usage: <code>/findani &lt;series name&gt;</code> — lists matching character ids for /maxupdate.'); return; }
      const hits = (await store.listCharacters()).filter((c) => c.series.toLowerCase() === series.toLowerCase());
      if (!hits.length) { await say(chatId, `No characters found for series “${esc(series)}”.`); return; }
      const ids = hits.map((c) => c.id).join(',');
      await say(chatId, `Found <b>${hits.length}</b> character(s) for “${esc(series)}”:\n<code>${esc(ids)}</code>\n\nFeed it into /maxupdate, e.g. <code>/maxupdate ${esc(ids)} rarity 4</code>`);
      return;
    }
    case 'maxupdate': {
      if (!(await requirePerm(chatId, from.id, 'chars'))) return;
      const parts = args.trim().split(/\s+/).filter(Boolean);
      const ids = (parts[0] ?? '').split(',').map((x) => x.trim()).filter(Boolean);
      const fieldRaw = (parts[1] ?? '').toLowerCase();
      const value = parts.slice(2).join(' ').trim();
      const fieldMap = { name: 'name', anime: 'series', series: 'series', rarity: 'rarity', image: 'photo', photo: 'photo' };
      const field = fieldMap[fieldRaw];
      if (!ids.length || !field || !value) {
        await say(chatId, 'Usage: <code>/maxupdate id1,id2,id3 &lt;name|series|rarity|image&gt; &lt;new value&gt;</code> (ids from /findani).');
        return;
      }
      let rarityKey = null;
      if (field === 'rarity') {
        rarityKey = parseRarityInput(value);
        if (!rarityKey) { await say(chatId, '❌ Invalid rarity — use 1–18 or a rarity name.'); return; }
      }
      const targets = [];
      let skipped = 0;
      for (const rawId of ids) {
        const ch = /^\d+$/.test(rawId) ? await store.getCharacter(Number(rawId)) : null;
        if (ch) targets.push(ch.id); else skipped += 1;
      }
      if (!targets.length) { await say(chatId, '❌ No matching characters found.'); return; }
      await store.setState({ userId: from.id, chatId, action: 'bulk:pending', data: JSON.stringify({ ids: targets, field, value, rarityKey }), expiresAt: now() + 120 });
      await sendRich(chatId, bulkConfirmRich({ count: targets.length, skipped, field: FIELD_TITLES[field], value }), {
        inline_keyboard: [[{ text: '📦 Confirm bulk update', callback_data: 'bulk:ok', style: 'danger' }, { text: '✖ Cancel', callback_data: 'bulk:x' }]],
      });
      return;
    }
    case 'rdelete': {
      if (!(await isOwner(store, from.id))) { await say(chatId, '⛔ Owner only.'); return; }
      const token = args.trim().split(/\s+/)[0] ?? '';
      const rarity = /^\d+$/.test(token) ? RARITIES[Number(token) - 1] : rarityFromText(token);
      if (!rarity) { await say(chatId, 'Usage: <code>/rdelete &lt;rarity number 1-18 | name&gt;</code> — deletes ALL characters of that rarity and every owned copy.'); return; }
      const victims = (await store.listCharacters()).filter((c) => c.rarity === rarity.key);
      if (!victims.length) { await say(chatId, `No characters found for rarity: ${rarityLabel(rarity.key)}.`); return; }
      await store.setState({ userId: from.id, chatId, action: `rdelete:${rarity.key}`, data: '', expiresAt: now() + 60 });
      await say(chatId, `⚠️ <b>PERMANENT BULK DELETE</b>\n🎴 Rarity: ${rarityLabel(rarity.key)}\n📦 Characters: <b>${victims.length}</b> (plus every collector's copies)\nThis cannot be undone. Reply <code>yes</code> within 60s or tap below.`, {
        inline_keyboard: [[
          { text: '🗑️ Confirm delete', callback_data: `rdelete:confirm:${rarity.key}`, style: 'danger' },
          { text: 'Cancel', callback_data: 'rdelete:cancel' },
        ]],
      });
      return;
    }
    case 'transferall': {
      if (!(await isOwner(store, from.id))) { await say(chatId, '⛔ Owner only.'); return; }
      const [fromRaw, toRaw] = args.trim().split(/\s+/);
      const fromId = Number(fromRaw), toId = Number(toRaw);
      if (!Number.isInteger(fromId) || !Number.isInteger(toId) || fromId === toId) {
        await say(chatId, 'Usage: <code>/transferall &lt;from user id&gt; &lt;to user id&gt;</code> — moves a whole collection (unlocked cards).');
        return;
      }
      const fromUser = await store.getUser(fromId);
      const toUser = await store.getUser(toId);
      if (!fromUser || !toUser) { await say(chatId, '❌ Both users must have started the bot.'); return; }
      const mine = (await store.cardsByUser(fromId)).filter((c) => !c.locked);
      if (!mine.length) { await say(chatId, `❌ ${mention(fromUser)} has no unlocked cards to transfer.`); return; }
      const xid = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
      await store.metaSet(`xfer:${xid}`, JSON.stringify({ from: fromId, to: toId, cards: mine.map((c) => c.id), at: now(), status: 'pending' }));
      await store.setState({ userId: from.id, chatId, action: `xfer:${xid}`, data: '', expiresAt: now() + 60 });
      await say(chatId, `⚠️ <b>Confirm whole-collection transfer</b>\n👤 From: ${mention(fromUser)} (<b>${mine.length}</b> unlocked card(s))\n➡️ To: ${mention(toUser)}\n🆔 Transfer ID: <code>${xid}</code>\nReply <code>yes</code> within 60s or tap below. Revertible for 1h via <code>/backtransfer ${xid}</code>.`, {
        inline_keyboard: [[{ text: '✅ Confirm transfer', callback_data: `xfer:confirm:${xid}`, style: 'success' }]],
      });
      return;
    }
    case 'backtransfer': case 'trback': case 'untransfer': {
      if (!(await isOwner(store, from.id))) { await say(chatId, '⛔ Owner only.'); return; }
      const xid = args.trim().split(/\s+/)[0] ?? '';
      const raw = xid ? await store.metaGet(`xfer:${xid}`).catch(() => null) : null;
      if (!raw) { await say(chatId, `❌ Transfer \`${esc(xid)}\` not found.`); return; }
      let log;
      try { log = JSON.parse(raw); } catch { await say(chatId, '❌ Corrupt transfer log.'); return; }
      if (log.status === 'reverted') { await say(chatId, `❌ Transfer \`${esc(xid)}\` was already reverted.`); return; }
      if (log.status !== 'done') { await say(chatId, `❌ Transfer \`${esc(xid)}\` was never completed.`); return; }
      if (now() - log.at > 3600) { await say(chatId, `❌ Transfer \`${esc(xid)}\` is older than 1 hour — rollback window closed.`); return; }
      let back = 0;
      const returned = [];
      for (const cid of log.cards ?? []) {
        const card = await store.getCard(cid);
        if (card && card.userId === log.to) {
          await store.patchCard(cid, { userId: log.from, source: 'backtransfer' });
          returned.push(cid);
          back += 1;
        }
      }
      const toUser = await store.getUser(log.to);
      if (toUser?.favCardId && returned.includes(toUser.favCardId)) {
        await store.patchUser(log.to, { favCardId: null });
      }
      log.status = 'reverted';
      await store.metaSet(`xfer:${xid}`, JSON.stringify(log));
      await say(chatId, `✅ <b>Transfer reverted.</b> Returned <b>${back}</b> card(s) to user <code>${log.from}</code>.`);
      await audit('Backtransfer', `${xid} (${back} cards) by ${from.id}`);
      return;
    }
    case 'event': {
      if (!(await isOwner(store, from.id))) { await say(chatId, '⛔ Owner only.'); return; }
      const arg = args.trim().toLowerCase();
      if (!arg || arg === 'status') {
        const mult = await eventMultiplier(store);
        await say(chatId, mult > 1
          ? `🎉 <b>Event active:</b> all coin payouts ×<b>${mult}</b> (catch, daily, spin).\n<code>/event off</code> ends it.`
          : '🎉 No event running. Start one with <code>/event 2</code> (1–10× coin payouts).');
        return;
      }
      if (arg === 'off' || arg === 'clear' || arg === '0' || arg === '1') {
        await store.metaSet('event_mult', '');
        await say(chatId, '🎉 Event ended — payouts back to normal ×1.');
        return;
      }
      const mult = Number(arg);
      if (!Number.isFinite(mult) || mult < 1 || mult > 10) { await say(chatId, 'Usage: <code>/event &lt;1-10&gt;</code> or <code>/event off</code>.'); return; }
      await store.metaSet('event_mult', String(mult));
      await say(chatId, `🎉 <b>Event started:</b> catch, daily and spin payouts ×<b>${mult}</b> for everyone!\n<code>/event off</code> ends it.`);
      await audit('Event mode', `x${mult} by ${from.id}`);
      return;
    }
    case 'listbackups': {
      if (!(await isOwner(store, from.id))) { await say(chatId, '⛔ Owner only.'); return; }
      let entries = [];
      try { entries = JSON.parse((await store.metaGet('backup_log').catch(() => null)) ?? '[]'); } catch { entries = []; }
      if (!entries.length) {
        const last = Number((await store.metaGet('backup_lastrun').catch(() => null)) ?? '0') || 0;
        await say(chatId, last ? `💾 Last auto-backup: <b>${new Date(last * 1000).toISOString().replace('T', ' ').slice(0, 19)} UTC</b> (history tracking starts now).` : '💾 No backups recorded yet. Run /backup or wait for the daily 04:00 UTC backup.');
        return;
      }
      const lines = ['<blockquote><b>💾 Backup history</b></blockquote>'];
      for (const e of [...entries].reverse()) {
        lines.push(`• ${new Date(e.at * 1000).toISOString().replace('T', ' ').slice(0, 19)} UTC · ${e.kind === 'auto' ? '🤖 auto' : '🧑 manual'} · ${((e.size ?? 0) / 1024).toFixed(1)} KiB`);
      }
      await say(chatId, lines.join('\n'));
      return;
    }
    case 'blocklistgc': {
      if (!(await isOwner(store, from.id))) { await say(chatId, '⛔ Owner only.'); return; }
      const gcs = (await store.metaList('gcblock:').catch(() => [])).filter((g) => g.value === '1');
      if (!gcs.length) { await say(chatId, '🚫 No groups are blocklisted. Add one with <code>/addblocklistgc &lt;chat id&gt;</code>.'); return; }
      const lines = ['<blockquote><b>🚫 Blocklisted groups</b></blockquote>'];
      for (const g of gcs) {
        const cid = g.key.slice('gcblock:'.length);
        const grp = await store.getGroup(Number(cid)).catch(() => null);
        lines.push(`• <code>${esc(cid)}</code>${grp?.title ? ` — ${esc(grp.title)}` : ''}`);
      }
      lines.push('', 'Remove with <code>/removeblocklistgc &lt;chat id&gt;</code>.');
      await say(chatId, lines.join('\n'));
      return;
    }

    // ------------------------------------------------------------ play
    case 'collection': case 'harem': case 'album': case 'coll': {
      const u = needUser();
      const repliedTarget = await resolveTarget(message, '');
      const target = repliedTarget && repliedTarget.id !== u.id ? repliedTarget : u;
      let page = 0;
      let filter = target.id === u.id ? (u.hmode || 'all') : 'all';
      if (args) {
        if (/^\d+$/.test(args)) page = Number(args);
        else {
          const rarity = rarityFromText(args);
          filter = rarity ? rarity.key : args;
        }
      }
      const panel = await renderCollectionPanel(target, page, filter);
      await say(chatId, panel.text, panel.keyboard);
      return;
    }
    case 'pinfo': {
      const u = needUser();
      const target = (await resolveTarget(message, args)) ?? u;
      const fresh = (await freshUser(target)) ?? target;
      const on = fresh.premiumUntil > now();
      await sendRich(chatId, pinfoRich(fresh, now()), premiumKeyboard())
        .catch(async () => {
          await say(chatId, on
            ? `👑 <b>${esc(fresh.premiumTier || 'Premium')}</b> active · ${formatDuration(fresh.premiumUntil - now())} left (expires ${new Date(fresh.premiumUntil * 1000).toISOString().slice(0, 10)} UTC)`
            : '👑 No premium yet — tap a tier below or run /premium.', premiumKeyboard());
        });
      return;
    }
    case 'profile': case 'me': {
      const u = needUser();
      const target = (await resolveTarget(message, '')) ?? u;
      const fresh = (await freshUser(target)) ?? target;
      const cards = await store.cardsByUser(target.id);
      const unique = new Set(cards.map((c) => c.characterId)).size;
      const text = profileText(fresh, cards.length, unique, now());
      if (fresh.favCardId) {
        const favCard = await store.getCard(fresh.favCardId);
        const favChar = favCard ? await store.getCharacter(favCard.characterId) : null;
        if (favCard && favChar && favCard.userId === target.id) {
          await sendCharacterPhoto(chatId, favChar, `${text}\n❤️ Favourite: <b>${esc(favChar.name)}</b>`);
          return;
        }
      }
      await sendRich(chatId, profileRich(fresh, cards.length, unique, now()))
        .catch(async () => { await say(chatId, text); });
      return;
    }
    case 'fav': {
      const u = needUser();
      const arg = args.trim();
      if (!arg) {
        if (!u.favCardId) { await say(chatId, 'No favourite yet — <code>/fav &lt;card id&gt;</code> (ids are in /collection).'); return; }
        const card = await store.getCard(u.favCardId);
        const character = card ? await store.getCharacter(card.characterId) : null;
        await say(chatId, character ? `❤️ Favourite: <b>${esc(character.name)}</b> (card <code>#${card?.id}</code>)` : 'Favourite card is gone.');
        return;
      }
      if (arg === 'clear' || arg === 'none') { await setFavorite(store, u, null); await say(chatId, 'Favourite cleared.'); return; }
      const id = Number(arg.split(/\s+/)[0]);
      if (!Number.isInteger(id)) { await say(chatId, 'Usage: <code>/fav &lt;card id&gt;</code>'); return; }
      // Fiona asks before featuring a character: confirm with her card and buttons.
      const card = await store.getCard(id);
      if (!card || card.userId !== u.id) { await say(chatId, "❌ That card isn't yours."); return; }
      const character = await store.getCharacter(card.characterId);
      await sendRich(chatId, favoriteConfirmRich(character?.name ?? 'Unknown'), favoriteConfirmKeyboard(id));
      return;
    }
    case 'hmode': {
      const u = needUser();
      const arg = args.trim().toLowerCase();
      if (arg === 'all' || arg === 'clear') {
        await store.patchUser(u.id, { hmode: 'all' });
        await say(chatId, 'Collection filter: <b>all rarities</b>.', rarityFilterKeyboard('all'));
        return;
      }
      if (!arg) { await say(chatId, '🎛️ Pick a rarity filter for /collection:', rarityFilterKeyboard(u.hmode || 'all')); return; }
      const rarity = rarityFromText(arg);
      if (!rarity) { await say(chatId, 'Unknown rarity — try <code>/hmode legendary</code> or <code>/hmode all</code>.'); return; }
      await store.patchUser(u.id, { hmode: rarity.key });
      await say(chatId, `Collection filter set to ${rarityLabel(rarity.key)}.`, rarityFilterKeyboard(rarity.key));
      return;
    }
    case 'find': {
      // Fiona's /find: the next character ID. Character search lives in /search and /sips.
      if (!(await requirePerm(chatId, from.id, 'chars'))) return;
      const all = await store.listCharacters();
      const next = all.reduce((max, c) => Math.max(max, c.id), 0) + 1;
      await sendRich(chatId, nextIdRich(next));
      return;
    }
    case 'check': case 'search': case 'info': case 'charinfo': {
      if (!args) { await say(chatId, 'Usage: <code>/check &lt;character name&gt;</code>'); return; }
      const character = await findCharacterByGuess(store, args);
      if (!character) { await say(chatId, `No character matching “${esc(args)}”.`); return; }
      const mine = user ? (await store.cardsByUser(user.id)).filter((c) => c.characterId === character.id).length : 0;
      // Fiona's character card: heading, the label quote and her footer.
      const text = characterInfoRich({
        name: character.name,
        anime: character.series,
        rarity: rarityLabel(character.rarity),
        id: character.id,
        heading: 'Character Info',
        icon: '🔍',
        extra: [
          `🎴 <b>Caught</b> · ${character.catchCount} times globally${mine ? ` · you own ×${mine}` : ''}`,
        ],
        footer: '<p><i>Tap the button below to find collectors who own this character.</i></p>',
      });
      const kb = { inline_keyboard: [[
        btn('Find collectors', `whohaveit_${character.id}`, { style: 'primary', icon: 'USERS_GROUP' }),
      ]] };
      await sendCharacterPhoto(chatId, character, text, kb);
      return;
    }
    case 'summon': case 'guess': case 'grab': case 'collect': case 'hunt': case 'protecc': {
      const u = needUser();
      if (!args) { await say(chatId, "Usage: <code>/summon &lt;character name&gt;</code> — or just type the name in chat."); return; }
      const spawn = await store.getSpawn(chatId);
      const result = await tryCatch(store, chatId, u, args, now());
      if (result.status === 'caught') {
        const reactionSec = spawn && group ? Math.max(0, now() - (spawn.expiresAt - (group.spawnSeconds ?? 0))) : null;
        await celebrate(result, u, chatId, spawn?.messageId ?? 0, message.message_id, reactionSec === null ? 'Unknown time' : `${reactionSec} seconds`);
        await afterCatch(u, result.character, result.card);
        await bumpGroupScores(chatId, u.id);
      } else if (result.status === 'miss') {
        await sendTextSafe(chatId, incorrectGuessHtml());
      } else {
        await say(chatId, 'No character is alive right now. Chat to spawn one!');
      }
      return;
    }
    case 'checkspawn': {
      const spawn = await store.getSpawn(chatId);
      const left = spawn ? spawn.expiresAt - now() : 0;
      const alive = Boolean(spawn && left > 0);
      const kbRows = alive
        ? [...spawnKeyboard(spawn.hintUsed).inline_keyboard, [{ text: '🔄 Refresh', callback_data: 'spawn:refresh' }]]
        : [[{ text: '🔄 Refresh', callback_data: 'spawn:refresh' }]];
      const md = checkspawnRich({ spawn: alive ? spawn : null, left: Math.max(0, left), group, hintUsed: spawn?.hintUsed ?? false });
      await sendRich(chatId, md, { inline_keyboard: kbRows }).catch(async () => {
        if (!spawn) { await say(chatId, 'Nothing alive. Send messages to trigger a spawn.'); return; }
        if (left <= 0) { await say(chatId, 'It just ran away… chat to spawn another.'); return; }
        await say(chatId, `🎴 A character is alive for <b>${formatDuration(left)}</b>! Type its exact name to claim it.`, { inline_keyboard: kbRows });
      });
      return;
    }
    case 'claimlist': case 'chances': {
      const cid = isPriv ? 0 : chatId;
      const weights = await store.getWeights(cid);
      const total = Object.values(weights).reduce((sum, w) => sum + w, 0) || 1;
      const lines = ['<blockquote><b>🎲 Spawn chances</b></blockquote>'];
      for (const key of Object.keys(RARITY_BY_KEY)) {
        const w = weights[key] ?? 0;
        lines.push(`${rarityLabel(key)} — <b>${((w / total) * 100).toFixed(1)}%</b>`);
      }
      await say(chatId, lines.join('\n'));
      return;
    }
    case 'hclaim': case 'claim': {
      const u = needUser();
      const claimGroup = await store.metaGet('claim_group').catch(() => null);
      if (claimGroup && Number(claimGroup) > 0 && Number(claimGroup) !== chatId) {
        await say(chatId, `🎁 /hclaim only works in the official claim group${isPriv ? ' — join it and run /hclaim there.' : '.'}`);
        return;
      }
      const result = await hclaim(store, u, now());
      if (result.status === 'ok') {
        await syncAchievements(store, u, now());
        const left = result.quota - result.usedToday;
        // Fiona's claim card: the character quote, her claim counters and
        // her closing line.
        const badge = result.premium ? '👑 Premium' : '⭐ Free';
        const nextLine = left > 0 ? 'Another claim is ready — run /hclaim again!' : 'Your next claim unlocks tomorrow.';
        const text = characterInfoRich({
          name: result.character.name,
          anime: result.character.series,
          rarity: rarityLabel(result.character.rarity),
          id: result.character.id,
          heading: 'Daily character claimed',
          icon: '🎁',
          extra: [
            `${badge} · <b>Claims today</b> <code>${result.usedToday}/${result.quota}</code> · ❖ <b>Total claimed</b> <code>${result.lifetime}</code>`,
          ],
          footer: `<i>Congratulations, ${mention(u)}! ${nextLine}</i>`,
        });
        await sendCharacterPhoto(chatId, result.character, text, null);
      } else if (result.status === 'quota') {
        await sendRich(chatId, claimQuotaRich({
          waitText: formatDuration(result.waitSeconds), usedToday: result.usedToday,
          quota: result.quota, premium: Boolean(result.premium),
        }));
      } else {
        await sendRich(chatId, claimEmptyRich());
      }
      return;
    }
    case 'nguess': {
      const cdKey = `nguesscd:${chatId}`;
      const cdLast = Number((await store.metaGet(cdKey).catch(() => null)) ?? '0') || 0;
      const cdLeft = cdLast + 60 - now();
      if (cdLeft > 0) { await say(chatId, `🧠 Quiz is cooling down — next one in <b>${formatDuration(cdLeft)}</b>.`); return; }
      await store.metaSet(cdKey, String(now()));
      const all = await store.listCharacters();
      if (all.length < 4) { await say(chatId, 'Not enough characters for a quiz yet.'); return; }
      const correct = all[Math.floor(Math.random() * all.length)];
      const others = all.filter((c) => c.id !== correct.id).sort(() => Math.random() - 0.5).slice(0, 3);
      const options = [...others.map((c) => c.name), correct.name].sort(() => Math.random() - 0.5);
      const correctIndex = options.indexOf(correct.name);
      const poll = await api.sendPoll({
        chat_id: chatId,
        question: `${correct.art} Who is this character?`,
        options,
        type: 'quiz',
        correct_option_ids: [correctIndex],
        explanation: `${correct.name} · ${correct.series} · ${rarityLabel(correct.rarity)}`,
        is_anonymous: false,
      });
      if (poll.poll) {
        await store.addQuiz({ pollId: poll.poll.id, userId: from?.id ?? 0, correctIndex, reward: 1500, claimed: false });
      }
      return;
    }
    case 'stats': case 'globalstats': case 'total': case 'hstats': {
      const [users, groups, characters, cards] = await Promise.all([
        store.countUsers(), store.listGroups().then((g) => g.length),
        store.countCharacters(), store.countCards(),
      ]);
      let rank = '';
      let rankNum = 0;
      if (user) {
        const top = await store.topUsers('balance', 1000);
        const idx = top.findIndex((x) => x.id === user.id);
        if (idx >= 0) { rankNum = idx + 1; rank = `\n🏅 Your wealth rank: <b>#${rankNum}</b>`; }
      }
      const statRows = [
        ['👥 Collectors', String(users)],
        ['🌐 Active groups', String(groups)],
        ['🎴 Characters', String(characters)],
        ['🃏 Cards owned', String(cards)],
        ...(rankNum ? [['🏅 Your wealth rank', `#${rankNum}`]] : []),
      ];
      // Fiona's community card: her heading and her METRIC / TOTAL table.
      const md = `#### 📊 Summon community\n\n${mdTable(['METRIC', 'TOTAL'], statRows)}`;
      await sendRich(chatId, md).catch(async () => {
        await say(chatId, `<blockquote><b>📊 Summon Bot at a glance</b></blockquote>👥 Collectors: <b>${users}</b>\n💬 Groups: <b>${groups}</b>\n🎴 Characters: <b>${characters}</b>\n🃏 Cards owned: <b>${cards}</b>${rank}`);
      });
      return;
    }
    case 'top': {
      // Fiona's leaderboard: the rank card plus her tab buttons.
      const panel = await renderLeaderboardPanel('cards', user?.id ?? null);
      await sendRich(chatId, panel.text, panel.keyboard)
        .catch(async () => { await say(chatId, panel.text, panel.keyboard); });
      return;
    }

    // ------------------------------------------------------------ trading
    case 'shop': case 'sh': case 'hshop': case 'hshopmenu': {
      const u = needUser();
      const fresh = (await freshUser(u)) ?? u;
      const premium = premiumActive(fresh.premiumUntil, now());
      const available = new Set((await store.listCharacters()).map((c) => c.rarity));
      await say(chatId, `<blockquote><b>🛍️ Shop</b></blockquote>Balance ${formatCoins(fresh.balance)}🪙${premium ? ' · 👑 premium −10%' : ''}\nPick a rarity — you'll receive a random character of it. Event rarities only spawn in chat.`, shopKeyboard(premium, available));
      return;
    }
    case 'market': {
      const u = needUser();
      const panel = await renderGearPanel(u);
      await say(chatId, panel.text, panel.keyboard);
      return;
    }
    case 'marketlist': case 'plistings': {
      const panel = await renderMarketPanel();
      await say(chatId, panel.text, panel.keyboard);
      return;
    }
    case 'marketbuy': case 'buy': {
      const u = needUser();
      const id = Number(args.split(/\s+/)[0]);
      if (!Number.isInteger(id)) { await say(chatId, 'Usage: <code>/marketbuy &lt;listing id&gt;</code> (see /market).'); return; }
      await doBuyListing(null, chatId, u, id);
      return;
    }
    case 'sellcard': case 'listcard': {
      const u = needUser();
      const [idRaw, priceRaw] = parseTwoArgs(args);
      const price = parsePrice(priceRaw);
      if (!/^\d+$/.test(idRaw) || price === null) {
        await say(chatId, 'Usage: <code>/sellcard &lt;card id&gt; &lt;price&gt;</code> — e.g. <code>/sellcard 12 50k</code>. Find ids in /collection.');
        return;
      }
      const result = await createListing(store, u, Number(idRaw), price, now());
      await say(chatId, result.status === 'ok'
        ? `🏷️ Listed card <code>#${idRaw}</code> on the market for <b>${formatCoins(price)}🪙</b>. See /market.`
        : `❌ Can't list that (${result.status}). Locked/auction cards can't be listed.`);
      return;
    }
    case 'cancellisting': {
      const u = needUser();
      const id = Number(args.split(/\s+/)[0]);
      const res = await cancelListing(store, u.id, id);
      await say(chatId, res === 'ok' ? 'Listing removed — card unlocked.' : 'Listing not found or not yours.');
      return;
    }
    case 'sell': case 'sellchar': {
      const u = needUser();
      const token = args.trim();
      if (!token) {
        await say(chatId, 'Usage: <code>/sell &lt;character name | card id&gt;</code> — sells ONE spare copy at 10% of rarity value. Your last copy is always kept. (<code>/sellall</code> sells every duplicate; /marketlist pays better.)');
        return;
      }
      const result = await sellDuplicate(store, u, token);
      if (result.status === 'ok') {
        await say(chatId, `💸 Sold a spare <b>${esc(result.characterName)}</b> for <b>+${formatCoins(result.amount)}🪙</b> · ${result.copiesLeft} cop${result.copiesLeft === 1 ? 'y' : 'ies'} left.`);
      } else if (result.status === 'last_copy') {
        await say(chatId, '🔒 That is your <b>last copy</b> — last copies can never be sold.');
      } else if (result.status === 'not_owned') {
        await say(chatId, "❌ You don't own that character.");
      } else if (result.status === 'not_found') {
        await say(chatId, `❌ No character matching “${esc(token)}”. Try /check.`);
      } else {
        await say(chatId, '❌ Could not sell that (it may be locked in a listing, auction or trade).');
      }
      return;
    }
    case 'sellall': {
      const u = needUser();
      const preview = await sellAllPreview(store, u);
      if (preview.count === 0) { await say(chatId, '🎴 No duplicate copies to sell — every character is down to a single copy.'); return; }
      await store.setState({ userId: u.id, chatId, action: 'sellall_confirm', data: '', expiresAt: now() + 60 });
      await sendRich(chatId, sellReviewRich({ count: preview.count, total: preview.total }), {
        inline_keyboard: [[{ text: '💸 Yes, sell all duplicates', callback_data: 'sellall:confirm', style: 'danger' }]],
      });
      return;
    }
    case 'auction': {
      const u = needUser();
      if (!args) {
        const panel = await renderAuctionsPanel();
        await say(chatId, panel.text, panel.keyboard);
        return;
      }
      const [idRaw, priceRaw] = parseTwoArgs(args);
      const price = parsePrice(priceRaw);
      if (!/^\d+$/.test(idRaw) || price === null) {
        await say(chatId, 'Usage: <code>/auction &lt;card id&gt; &lt;start price&gt;</code> — e.g. <code>/auction 12 10k</code>. Auctions run 24h; late bids extend them.');
        return;
      }
      const result = await createAuction(store, u, Number(idRaw), price, now());
      if (result.status === 'ok') {
        const card = await store.getCard(result.auction.cardId);
        const character = card ? await store.getCharacter(card.characterId) : null;
        await say(chatId, `🔨 Auction #${result.auction.id} live${character ? ` for <b>${esc(character.name)}</b>` : ''} — starts at <b>${formatCoins(price)}🪙</b>, ends in 24h.\nShare it: bids are escrowed, late bids extend by 2m.`);
      } else {
        await say(chatId, `❌ Can't auction that (${result.status}).`);
      }
      return;
    }
    case 'bid': {
      const u = needUser();
      const parts = args.trim().split(/\s+/).filter(Boolean);
      if (parts.length === 0) {
        const panel = await renderAuctionsPanel();
        await say(chatId, panel.text, panel.keyboard);
        return;
      }
      const amount = parsePrice(parts[1] ?? '');
      if (!/^\d+$/.test(parts[0]) || amount === null) {
        await say(chatId, 'Usage: <code>/bid &lt;auction id&gt; &lt;amount&gt;</code> — e.g. <code>/bid 3 25k</code>.');
        return;
      }
      await doPlaceBid(null, chatId, u, Number(parts[0]), amount);
      return;
    }
    case 'auctionlist': case 'auction_list': case 'auctions': {
      const panel = await renderAuctionsPanel();
      await say(chatId, panel.text, panel.keyboard);
      return;
    }
    case 'mybids': {
      // Fiona's "Your bids": only live auctions you are bidding on.
      const u = needUser();
      const bidding = (await store.auctionsByBidder(u.id)).filter((x) => x.status === 'open').slice(0, 10);
      if (!bidding.length) { await say(chatId, '📭 You have not bid on any live auctions.'); return; }
      const entries = [];
      for (const a of bidding) {
        const card = await store.getCard(a.cardId);
        const character = card ? await store.getCharacter(card.characterId) : null;
        entries.push({
          id: a.id, name: character?.name ?? '?', currentBid: a.currentBid,
          leading: a.bidderId === u.id, left: Math.max(0, (a.endsAt ?? 0) - now()),
        });
      }
      await sendRich(chatId, yourBidsRich(entries));
      return;
    }
    case 'myauctions': {
      const u = needUser();
      const [mine, bidding] = await Promise.all([
        store.auctionsBySeller(u.id), store.auctionsByBidder(u.id),
      ]);
      const rows = [];
      const describe = async (a) => {
        const card = await store.getCard(a.cardId);
        const character = card ? await store.getCharacter(card.characterId) : null;
        const who = a.bidderId ? ` · top ${formatCoins(a.currentBid)}🪙` : ' · no bids yet';
        return `#${a.id} ${character ? esc(character.name) : '?'} (${a.status})${who}`;
      };
      const lines = ['<blockquote><b>🔨 Your auctions</b></blockquote>'];
      for (const a of mine.slice(0, 10)) {
        lines.push(await describe(a));
        if (a.status === 'open' && !a.bidderId) rows.push([{ text: `Cancel #${a.id}`, callback_data: `auc:cancel:${a.id}` }]);
      }
      lines.push('\n<blockquote><b>💸 Where you\'re winning</b></blockquote>');
      for (const a of bidding.filter((x) => x.status === 'open').slice(0, 10)) lines.push(await describe(a));
      if (mine.length === 0 && bidding.length === 0) lines.push('<i>None yet — /auction a card or /bid on one.</i>');
      await say(chatId, lines.join('\n'), rows.length ? { inline_keyboard: rows } : undefined);
      return;
    }
    case 'cancelauction': case 'auctioncancel': case 'cancel_auction': {
      const u = needUser();
      const id = Number(args.split(/\s+/)[0]);
      const res = await cancelAuction(store, u.id, id);
      await say(chatId, res === 'ok' ? 'Auction cancelled — card unlocked.' : `Can't cancel (${res}). Auctions with bids can't be pulled.`);
      return;
    }
    case 'auctionhistory': case 'ahistory': case 'auctionlog': {
      const u = needUser();
      const byId = new Map();
      for (const a of [...(await store.auctionsBySeller(u.id)), ...(await store.auctionsByBidder(u.id))]) byId.set(a.id, a);
      const closed = [...byId.values()]
        .filter((a) => a.status !== 'open')
        .sort((x, y) => ((y.endsAt ?? 0) - (x.endsAt ?? 0)) || (y.id - x.id))
        .slice(0, 8);
      if (closed.length === 0) { await say(chatId, '📭 No finished auctions yet.'); return; }
      const lines = ['<blockquote><b>🧾 Auction history</b></blockquote>'];
      for (const a of closed) {
        const card = await store.getCard(a.cardId);
        const character = card ? await store.getCharacter(card.characterId) : null;
        const price = a.currentBid || a.startPrice;
        let role;
        if (a.status === 'settled' && a.bidderId === u.id) role = `🏆 Won for <b>${formatCoins(price)}🪙</b>`;
        else if (a.status === 'settled' && a.sellerId === u.id && a.bidderId) role = `🪙 Sold for <b>${formatCoins(price)}🪙</b>`;
        else if (a.status === 'cancelled') role = '🚫 Cancelled';
        else if (a.sellerId === u.id) role = '📭 No bids · returned';
        else role = `🔨 ${esc(a.status)}`;
        lines.push(`#${a.id} ${character ? `${character.art} <b>${esc(character.name)}</b>` : '?'} — ${role}`);
      }
      await say(chatId, lines.join('\n'));
      return;
    }
    case 'auctionstats': case 'auctionsummary': {
      const u = needUser();
      const byId = new Map();
      for (const a of [...(await store.auctionsBySeller(u.id)), ...(await store.auctionsByBidder(u.id))]) byId.set(a.id, a);
      const all = [...byId.values()];
      const priceOf = (a) => a.currentBid || a.startPrice || 0;
      let wins = 0, spent = 0, sales = 0, earned = 0, returned = 0, cancelled = 0;
      for (const a of all) {
        if (a.status === 'settled' && a.bidderId === u.id) { wins += 1; spent += priceOf(a); }
        if (a.status === 'settled' && a.sellerId === u.id && a.bidderId) { sales += 1; earned += priceOf(a); }
        else if (a.status === 'settled' && a.sellerId === u.id) { returned += 1; }
        if (a.status === 'cancelled' && a.sellerId === u.id) { cancelled += 1; }
      }
      const leading = all.filter((a) => a.status === 'open' && a.bidderId === u.id);
      const escrow = leading.reduce((s, a) => s + (a.currentBid || 0), 0);
      const net = earned - spent;
      await say(chatId, [
        '<blockquote><b>📊 Auction stats</b></blockquote>',
        `🔴 Leading now: <b>${leading.length}</b> auction(s) · live escrow: <b>${formatCoins(escrow)}🪙</b>`,
        `🏆 Won: <b>${wins}</b> · spent <b>${formatCoins(spent)}🪙</b>`,
        `🪙 Sold: <b>${sales}</b> · earned <b>${formatCoins(earned)}🪙</b>`,
        `📭 No-bid returns: <b>${returned}</b> · 🚫 cancelled: <b>${cancelled}</b>`,
        `⚖️ Net auction profit: <b>${net >= 0 ? '+' : '−'}${formatCoins(Math.abs(net))}🪙</b>`,
      ].join('\n'));
      return;
    }
    case 'gift': case 'give': {
      const u = needUser();
      const parts = args.trim().split(/\s+/).filter(Boolean);
      const replied = message.reply_to_message?.from;
      let cardId = NaN; let targetArg = '';
      if (replied && parts.length === 1 && /^\d+$/.test(parts[0])) {
        cardId = Number(parts[0]); targetArg = String(replied.id);
      } else if (parts.length >= 2 && /^\d+$/.test(parts[0])) {
        cardId = Number(parts[0]); targetArg = parts[1];
      }
      if (!Number.isInteger(cardId)) {
        await say(chatId, 'Usage: <code>/gift &lt;card id&gt; &lt;@user|id&gt;</code> (or reply to them with <code>/gift &lt;card id&gt;</code>).');
        return;
      }
      const target = /^-?\d+$/.test(targetArg) ? await store.getUser(Number(targetArg)) : await store.getUserByUsername(targetArg);
      if (!target) { await sendRich(chatId, targetNotFoundRich(targetArg)); return; }
      const result = await giftCard(store, u, target.id, cardId);
      if (result.status === 'ok') {
        await say(chatId, `🎁 Gifted card <code>#${cardId}</code> to ${mention(target)}!`);
        await sendTextSafe(target.id, `🎁 ${esc(u.firstName || 'Someone')} gifted you a card! Check /collection.`).catch(() => undefined);
      } else {
        await say(chatId, `❌ Can't gift (${result.status}).`);
      }
      return;
    }
    case 'pay': {
      const u = needUser();
      const parts = args.trim().split(/\s+/).filter(Boolean);
      const amount = parsePrice(parts[0] ?? '');
      const target = await resolveTarget(message, parts[1] ?? '');
      if (amount === null || !target) {
        await say(chatId, 'Usage: <code>/pay &lt;amount&gt; &lt;@user|id&gt;</code> — e.g. <code>/pay 5k @name</code> (or reply).');
        return;
      }
      const result = await payCoins(store, u, target.id, amount);
      await say(chatId, result.status === 'ok' ? `💸 Paid ${formatCoins(amount)}🪙 to ${mention(target)}.` : `❌ Payment failed (${result.status}).`);
      return;
    }
    case 'trade': {
      const u = needUser();
      const parts = args.trim().split(/\s+/).filter(Boolean);
      if (parts.length !== 3 || !/^\d+$/.test(parts[0]) || !/^\d+$/.test(parts[2])) {
        await say(chatId, 'Usage: <code>/trade &lt;your card id&gt; &lt;@user|id&gt; &lt;their card id&gt;</code> — e.g. <code>/trade 12 @name 34</code>. Both cards lock until someone responds (24h).');
        return;
      }
      const target = /^-?\d+$/.test(parts[1]) ? await store.getUser(Number(parts[1])) : await store.getUserByUsername(parts[1]);
      if (!target) { await sendRich(chatId, targetNotFoundRich(parts[1])); return; }
      const result = await proposeTrade(store, u, target.id, Number(parts[0]), Number(parts[2]), now());
      if (result.status === 'ok') {
        const mine = await store.getCharacter((await store.getCard(Number(parts[0])))?.characterId ?? 0);
        const theirs = await store.getCharacter((await store.getCard(Number(parts[2])))?.characterId ?? 0);
        const text = tradeOfferRich({ from: `[${mdEscape(u.firstName || 'Collector')}](tg://user?id=${u.id})`, gives: mine?.name ?? '?', receives: theirs?.name ?? '?', to: `[${mdEscape(target.firstName || 'Collector')}](tg://user?id=${target.id})` });
        await sendRich(chatId, text, { inline_keyboard: [[
          { text: '✅ Accept trade', callback_data: `trade:accept:${result.trade.id}`, style: 'success' },
          { text: '❌ Reject', callback_data: `trade:reject:${result.trade.id}`, style: 'danger' },
        ]] });
        await sendTextSafe(target.id, `🔁 You have a trade offer from ${esc(u.firstName || 'someone')}. Open the bot chat to respond — /trade gives the buttons.`).catch(() => undefined);
      } else {
        await say(chatId, `❌ Trade failed (${result.status}).`);
      }
      return;
    }
    case 'wishlist': case 'wish': {
      const u = needUser();
      if (!args.trim()) {
        const ids = await store.wishlistOf(u.id);
        const entries = [];
        for (const id of ids) entries.push(await store.getCharacter(id));
        await sendRich(chatId, wishlistRich(ids.length ? entries.map((c) => c ? { name: c.name, series: c.series, id: c.id } : null) : [], WISHLIST_CAP));
        return;
      }
      const character = await findCharacterByGuess(store, args);
      if (!character) { await say(chatId, '❌ Character not found. Try <code>/check &lt;name&gt;</code>.'); return; }
      const existingWish = await store.wishlistOf(u.id);
      if (!existingWish.includes(character.id) && existingWish.length >= WISHLIST_CAP) {
        await say(chatId, `⭐ Wishlist is full (${WISHLIST_CAP}). Remove one with /unwish first.`);
        return;
      }
      await store.addWishlist(u.id, character.id);
      await sendRich(chatId, wishlistAddedRich(character.name, WISHLIST_CAP));
      return;
    }
    case 'unwish': case 'unwishlist': {
      const u = needUser();
      const character = await findCharacterByGuess(store, args);
      if (!character) { await say(chatId, '❌ Character not found.'); return; }
      await store.removeWishlist(u.id, character.id);
      await say(chatId, `Removed <b>${esc(character.name)}</b> from your wishlist.`);
      return;
    }
    case 'premium': case 'buypremium': case 'vip': {
      await sendRich(chatId, premiumRich(), premiumKeyboard())
        .catch(async () => { await say(chatId, premiumText(), premiumKeyboard()); });
      return;
    }

    // ------------------------------------------------------------ staff
    case 'addchar': case 'gupload': case 'upload': case 'u': {
      if (!(await requirePerm(chatId, from.id, 'chars', 'Only character admins (owner / sudo+chars) can add characters.'))) return;
      const reply = message.reply_to_message;
      const media = mediaFromMessage(reply);
      const photoFileId = media?.kind === 'photo' ? media.fileId : null;
      let spec = args;
      if (!spec && reply?.caption) spec = reply.caption.replace(/^\/addchar\s*/, '');
      if (media && !spec.includes('|')) {
        // Fiona's upload wizard: a media reply picks a host, then name, series, rarity, review.
        const name = spec.trim();
        if (name && (await store.getCharacterByKey(normalizeName(name)))) { await say(chatId, '❌ A character with that name already exists.'); return; }
        const draft = { photo: media.fileId, source: media.fileId, mediaKind: media.kind, host: 'telegram', name };
        // Every media reply asks where it lives: videos and GIFs can only go to a host.
        const offers = hostsForKind(media.kind, await hostKeys(store));
        await store.setState({ userId: from.id, chatId, action: 'up:host', data: JSON.stringify(draft), expiresAt: now() + 300 });
        await say(chatId, uploadHostPromptHtml(media.kind), uploadHostKeyboard(offers));
        return;
      }
      const parts = spec.split('|').map((x) => x.trim());
      let photo = photoFileId ?? null;
      if (parts[0]?.startsWith('http')) {
        try { photo = requireCharacterMediaUrl(parts.shift()).url; } catch (err) { await say(chatId, `❌ ${esc(err.message)}`); return; }
      }
      const [charName, series = '', rarityText = 'common', alias] = parts;
      if (!photo || !charName) {
        await say(chatId, 'Usage: reply to a <b>photo</b> with\n<code>/addchar Name | Series | Rarity | alias</code>\nRarities: common, rare, special, legendary, mythic, valentine, summer, halloween, christmas, celestial, limited.\n(Or first field = image URL.)');
        return;
      }
      const rarity = rarityFromText(rarityText);
      if (!rarity) { await say(chatId, `Unknown rarity “${esc(rarityText)}”.`); return; }
      const nameKey = normalizeName(charName);
      if (await store.getCharacterByKey(nameKey)) { await say(chatId, '❌ A character with that name already exists.'); return; }
      const character = await store.addCharacter({
        name: charName, nameKey, series, rarity: rarity.key, photo, catchCount: 0, art: '✨',
      });
      if (alias) await registerAlias(store, alias, character.id);
      await say(chatId, `✅ Added <b>${esc(character.name)}</b> · ${esc(character.series)} · ${rarityLabel(character.rarity)} (id <code>${character.id}</code>).`);
      await audit('Character added', `${character.name} · ${character.rarity} · by ${from.id}`);
      return;
    }
    case 'updatechar': case 'update': case 'gupdate': {
      if (!(await requirePerm(chatId, from.id, 'chars'))) return;
      if (args.trim() && !args.includes('|')) {
        const character = /^\d+$/.test(args.trim())
          ? await store.getCharacter(Number(args.trim()))
          : await findCharacterByGuess(store, args.trim());
        if (!character) { await say(chatId, 'Usage: <code>/updatechar &lt;name|id&gt;</code> to pick a field, or <code>/updatechar OldName | NewName | Series | Rarity | alias</code>.'); return; }
        const b = (field, label) => ({ text: label, callback_data: `upd:f:${character.id}:${field}` });
        await sendRich(chatId, updateWizardRich(character, rarityLabel(character.rarity)), {
          inline_keyboard: [[b('name', '✏️ Name'), b('series', '📚 Series'), b('rarity', '✨ Rarity')], [{ text: '✖ Cancel', callback_data: 'upd:x' }]],
        });
        return;
      }
      const parts = args.split('|').map((x) => x.trim());
      const [lookup, newName = '', series = '', rarityText = '', alias = ''] = parts;
      const character = lookup ? await findCharacterByGuess(store, lookup) : null;
      if (!character) { await say(chatId, 'Usage: <code>/updatechar OldName | NewName | Series | Rarity | alias</code> (empty field = keep).'); return; }
      const before = { name: character.name, series: character.series, rarity: character.rarity };
      const patch = {};
      if (newName) { patch.name = newName; patch.nameKey = normalizeName(newName); }
      if (series) patch.series = series;
      if (rarityText) {
        const rarity = rarityFromText(rarityText);
        if (!rarity) { await say(chatId, 'Unknown rarity.'); return; }
        patch.rarity = rarity.key;
      }
      if (Object.keys(patch).length === 0 && !alias) { await sendRich(chatId, updateCancelledRich(character.id)); return; }
      const updated = await store.patchCharacter(character.id, patch);
      if (alias && updated) await registerAlias(store, alias, updated.id);
      if (!updated) { await say(chatId, '❌ Update failed.'); return; }
      const changes = [];
      if (patch.name) changes.push({ label: 'name', old: before.name, new: updated.name });
      if (patch.series) changes.push({ label: 'series', old: before.series, new: updated.series });
      if (patch.rarity) changes.push({ label: 'rarity', old: rarityLabel(before.rarity), new: rarityLabel(updated.rarity) });
      if (alias) changes.push({ label: 'alias', old: '—', new: alias });
      await sendRich(chatId, characterUpdatedRich(updated.id, changes));
      return;
    }
    case 'delchar': case 'deletechar': case 'removechar': case 'gdelete': {
      if (!(await requirePerm(chatId, from.id, 'chars'))) return;
      const character = /^\d+$/.test(args.trim())
        ? await store.getCharacter(Number(args.trim()))
        : await findCharacterByGuess(store, args);
      if (!character) { await say(chatId, 'Usage: <code>/delchar &lt;name|id&gt;</code>'); return; }
      await sendRich(chatId, deleteCharacterPromptRich(character.name), {
        inline_keyboard: [[{ text: '🗑️ Yes, delete it', callback_data: `delchar:confirm:${character.id}`, style: 'danger' }, { text: '✖ Cancel', callback_data: 'delchar:cancel' }]],
      });
      return;
    }
    case 'revokepremium': case 'unpremium': {
      if (!(await isOwner(store, from.id))) { await say(chatId, '⛔ Owner only.'); return; }
      const target = await resolveTarget(message, args);
      if (!target) { await say(chatId, 'Usage: <code>/revokepremium &lt;@user|id&gt;</code>'); return; }
      const tier = tierOf(target.premiumTier, target.premiumUntil, now());
      if (!tier) { await sendRich(chatId, premiumStatusRich({ name: target.firstName || String(target.id), tierLabel: null })); return; }
      await sendRich(chatId, premiumRevokePromptRich(target.firstName || String(target.id), PREMIUM_TIER_BY_KEY[tier]?.label ?? tier), {
        inline_keyboard: [[{ text: '🚫 Yes, revoke premium', callback_data: `premium:revoke:${target.id}`, style: 'danger' }]],
      });
      return;
    }
    case 'premiumstatus': case 'pstatus': {
      if (!(await isOwner(store, from.id))) { await say(chatId, '⛔ Owner only.'); return; }
      const target = await resolveTarget(message, args);
      if (!target) { await say(chatId, 'Usage: <code>/premiumstatus &lt;@user|id&gt;</code>'); return; }
      const tier = tierOf(target.premiumTier, target.premiumUntil, now());
      const until = target.premiumUntil > now() ? new Date(target.premiumUntil * 1000).toISOString().slice(0, 16).replace('T', ' ') + ' UTC' : '';
      await sendRich(chatId, premiumStatusRich({
        name: target.firstName || String(target.id),
        tierLabel: tier ? (PREMIUM_TIER_BY_KEY[tier]?.label ?? tier) : null,
        until,
      }));
      return;
    }
    case 'health': {
      if (!(await isOwner(store, from.id))) { await say(chatId, '⛔ Owner only.'); return; }
      const mb = (n) => `${(n / 1024 / 1024).toFixed(1)} MiB`;
      const mem = memoryUsage() ?? { heapUsed: 0, rss: 0 };
      const uptime = processUptimeSec();
      const pairs = [
        ['Uptime', uptime === null ? formatUptime() : formatDuration(Math.floor(uptime))],
        ['Heap used', mb(mem.heapUsed)],
        ['Resident memory', mb(mem.rss)],
        ['Node', processVersion()],
        ['Users', String(await store.countUsers())],
        ['Characters', String(await store.countCharacters())],
        ['Cards', String(await store.countCards())],
      ];
      await sendRich(chatId, runtimeHealthRich(pairs));
      return;
    }
    case 'grantpremium': case 'gpremium': {
      if (!(await isOwner(store, from.id))) { await say(chatId, '⛔ Owner only.'); return; }
      await sendRich(chatId, grantStepRich(1, 'How long should the membership last?'), {
        inline_keyboard: [
          [{ text: '⏳ 12 hours', callback_data: 'gp:d:12h' }, { text: '⏳ 1 day', callback_data: 'gp:d:1d' }],
          [{ text: '⏳ 7 days', callback_data: 'gp:d:7d' }, { text: '⏳ 30 days', callback_data: 'gp:d:30d' }],
          [{ text: '✖ Cancel', callback_data: 'gp:x' }],
        ],
      });
      return;
    }
    case 'inspect': {
      if (!(await isOwner(store, from.id))) { await say(chatId, '⛔ Owner only.'); return; }
      const target = await resolveTarget(message, args);
      if (target) { await sendRich(chatId, await snapshotCard(target)); return; }
      await store.setState({ userId: from.id, chatId, action: 'inspect:target', data: '', expiresAt: now() + 120 });
      await sendRich(chatId, inspectPromptRich(), { inline_keyboard: [[{ text: '✖ Cancel', callback_data: 'adj:x' }]] });
      return;
    }
    case 'adjust': {
      if (!(await isOwner(store, from.id))) { await say(chatId, '⛔ Owner only.'); return; }
      await sendRich(chatId, adjustPickRich(), { inline_keyboard: [
        [{ text: '💰 Coins', callback_data: 'adj:k:c' }, { text: '⭐ Stars', callback_data: 'adj:k:b' }],
        [{ text: '✖ Cancel', callback_data: 'adj:x' }],
      ] });
      return;
    }
    case 'premiumstats': {
      if (!(await isOwner(store, from.id))) { await say(chatId, '⛔ Owner only.'); return; }
      const users = await store.listUsers(100_000);
      const counts = new Map();
      for (const u of users) {
        const tier = tierOf(u.premiumTier, u.premiumUntil, now());
        if (tier) counts.set(tier, (counts.get(tier) ?? 0) + 1);
      }
      const byTier = [...counts.entries()].map(([key, count]) => ({ label: PREMIUM_TIER_BY_KEY[key]?.label ?? key, count }));
      const total = byTier.reduce((sum, t) => sum + t.count, 0);
      await sendRich(chatId, premiumStatsRich(total, byTier));
      return;
    }
    case 'spawn': {
      if (isPriv) { await say(chatId, 'Spawns happen in groups — chat there and one will appear.'); return; }
      if (!(await requirePerm(chatId, from.id, 'spawn'))) return;
      const g = group ?? await ensureGroup(store, chatId, chat.title ?? '');
      const alive = await store.getSpawn(chatId);
      if (alive && alive.expiresAt > now()) { await say(chatId, '🎴 A character is already alive — catch it before it flees!'); return; }
      const character = await doSpawnNow(chatId, g);
      if (!character) await say(chatId, 'No characters in the catalogue yet.');
      return;
    }
    case 'chance': case 'setchance': {
      if (!(await requirePerm(chatId, from.id, 'spawn'))) return;
      const [rarityRaw, weightRaw] = args.split(/\s+/);
      const rarity = rarityRaw ? rarityFromText(rarityRaw) : null;
      const weight = Number(weightRaw);
      if (!rarity || !Number.isInteger(weight) || weight < 0) {
        await say(chatId, 'Usage: <code>/chance &lt;rarity&gt; &lt;weight&gt;</code> — e.g. <code>/chance legendary 12</code> (0 disables). Applies to this chat.');
        return;
      }
      await store.setWeight(isPriv ? 0 : chatId, rarity.key, weight);
      await sendRich(chatId, spawnWeightRich(rarityLabel(rarity.key), weight));
      return;
    }
    case 'chancelist': case 'clist': {
      const weights = await store.getWeights(isPriv ? 0 : chatId);
      const total = Object.values(weights).reduce((sum, w) => sum + w, 0) || 1;
      const lines = ['<blockquote><b>🎲 Spawn chances here</b></blockquote>'];
      for (const [key, w] of Object.entries(weights)) {
        lines.push(`${rarityLabel(key)} — ${((w / total) * 100).toFixed(1)}% (w=${w})`);
      }
      await say(chatId, lines.join('\n'));
      return;
    }
    case 'setclaim': {
      if (!(await isOwner(store, from.id))) { await say(chatId, '⛔ Owner only.'); return; }
      const [rarityRaw, weightRaw] = args.trim().split(/\s+/);
      const rarity = rarityRaw ? rarityFromText(rarityRaw) : null;
      const weight = Number(weightRaw);
      if (!rarity || !Number.isFinite(weight)) { await say(chatId, 'Usage: <code>/setclaim &lt;rarity&gt; &lt;weight&gt;</code> — weight 0.1–100 (0 disables that rarity in /hclaim).'); return; }
      const ok = await setClaimWeight(store, rarity.key, weight);
      if (ok) await sendRich(chatId, claimWeightRich(rarityLabel(rarity.key), weight));
      else await say(chatId, '❌ Weight must be between 0 and 100.');
      return;
    }
    case 'claimweights': {
      const weights = await getClaimWeights(store);
      const lines = ['<blockquote><b>🎁 /hclaim weights</b></blockquote>'];
      for (const r of RARITIES) lines.push(`${rarityLabel(r.key)} <b>${esc(r.label)}</b> — ${weights[r.key] ?? 0}`);
      lines.push('', 'Owner: <code>/setclaim &lt;rarity&gt; &lt;weight&gt;</code> (0 disables). Premium members draw high rarities only, with boosted odds.');
      await say(chatId, lines.join('\n'));
      return;
    }
    case 'allowclaim': {
      if (!(await isOwner(store, from.id))) { await say(chatId, '⛔ Owner only.'); return; }
      const arg = args.trim().toLowerCase();
      if (arg === 'off' || arg === 'none' || arg === 'clear') {
        await store.metaSet('claim_group', '');
        await sendRich(chatId, claimGroupRich(0));
        return;
      }
      if (isPriv) { await say(chatId, 'Run /allowclaim inside the official claim group to restrict /hclaim there.'); return; }
      await store.metaSet('claim_group', String(chatId));
      await sendRich(chatId, claimGroupRich(chatId));
      return;
    }
    case 'setspawn': {
      if (!(await requirePerm(chatId, from.id, 'spawn'))) return;
      if (isPriv) return;
      const every = Number(args.split(/\s+/)[0]);
      if (!Number.isInteger(every) || every < 5 || every > 100_000) {
        await say(chatId, 'Usage: <code>/setspawn &lt;messages between spawns&gt;</code> (5–100000).');
        return;
      }
      const g = await ensureGroup(store, chatId, chat.title ?? '');
      await store.patchGroup(g.chatId, { spawnEvery: every, msgCount: 0 });
      await say(chatId, `⏱️ Spawns every <b>${every}</b> messages in this group.`);
      return;
    }
    case 'changetime': case 'setspawntime': case 'ctime': {
      if (!(await requirePerm(chatId, from.id, 'spawn'))) return;
      if (isPriv) return;
      const secs = Number(args.split(/\s+/)[0]);
      if (!Number.isInteger(secs) || secs < 10 || secs > 3600) {
        await say(chatId, 'Usage: <code>/changetime &lt;seconds a spawn stays alive&gt;</code> (10–3600).');
        return;
      }
      const g = await ensureGroup(store, chatId, chat.title ?? '');
      await store.patchGroup(g.chatId, { spawnSeconds: secs });
      await say(chatId, `⏱️ New spawns stay for <b>${secs}s</b>.`);
      return;
    }
    case 'ginfo': case 'groupinfo': {
      if (isPriv) { await say(chatId, 'Group info lives in groups — run this inside one.'); return; }
      const g = await ensureGroup(store, chatId, chat.title ?? '');
      const members = await store.memberCount(chatId);
      const spawn = await store.getSpawn(chatId);
      const alive = spawn ? await store.getCharacter(spawn.characterId) : null;
      const left = spawn ? spawn.expiresAt - now() : 0;
      await say(chatId, groupInfoText(g, members, alive && left > 0 ? alive : null, left));
      return;
    }
    case 'savegroup': case 'reggroup': {
      if (isPriv) return;
      const g = await ensureGroup(store, chatId, chat.title ?? '');
      await say(chatId, `✅ Group registered: <b>${esc(g.title || 'group')}</b>\nSpawns every ${g.spawnEvery} messages. Tune with <code>/setspawn</code> and <code>/changetime</code>.`);
      return;
    }
    case 'sudopowers': {
      if (!(await isOwner(store, from.id))) { await say(chatId, '⛔ Owner only.'); return; }
      const target = await resolveTarget(message, args);
      if (!target) { await say(chatId, 'Usage: <code>/sudopowers &lt;@user|id&gt;</code>'); return; }
      const sudo = await store.getSudo(target.id);
      if (!sudo) { await say(chatId, 'ℹ️ Not a sudo user yet — add them with /addsudo first.'); return; }
      await sendRich(chatId, editCollectorPowersRich(target.firstName || String(target.id), sudo), sudoPowersKeyboard(target.id, sudo));
      return;
    }
    case 'sudolist': case 'waifusudolist': {
      const sudos = await store.listSudos();
      const entries = [];
      for (const entry of sudos) {
        const u = await store.getUser(entry.userId);
        const flags = [
          entry.moderate && 'moderate', entry.spawn && 'spawn', entry.chars && 'chars', entry.economy && 'economy',
        ].filter(Boolean).join(' · ');
        entries.push({ name: u?.firstName || String(entry.userId), flags });
      }
      await sendRich(chatId, staffRosterRich(entries));
      return;
    }
    case 'addsudo': case 'editsudo': case 'rmsudo': case 'delsudo': case 'saddsudo': case 'seditsudo': case 'sremovesudo': {
      if (!(await isOwner(store, from.id))) { await say(chatId, '⛔ Owner only.'); return; }
      const removing = name.startsWith('rm') || name.startsWith('del') || name.includes('remove');
      const { target } = await parseTarget(message, args);
      if (!target) {
        if (args.trim()) await sendRich(chatId, sudoNotFoundRich());
        else await say(chatId, `Usage: <code>/${name} &lt;@user|id&gt; [moderate spawn chars economy]</code>`);
        return;
      }
      if (removing) {
        await sendRich(chatId, staffChangePromptRich('remove', target.firstName || String(target.id)), staffChangeKeyboard(`sc:rm:${target.id}`));
        return;
      }
      const tokens = args.toLowerCase();
      const sudo = {
        userId: target.id,
        moderate: /moderate|mod/.test(tokens) || !/chars|economy|spawn/.test(tokens),
        spawn: /spawn/.test(tokens),
        chars: /chars/.test(tokens),
        economy: /economy/.test(tokens),
      };
      // Bare /addsudo @user defaults to moderate+spawn flags (Fiona behaviour).
      if (!/moderate|mod|spawn|chars|economy/.test(tokens)) { sudo.moderate = true; sudo.spawn = true; }
      if (name === 'editsudo' || name === 'seditsudo') {
        await store.putSudo(sudo);
        await sendRich(chatId, editCollectorPowersRich(target.firstName || String(target.id), sudo));
        return;
      }
      // Adding staff waits for a confirm tap. The code carries the flags as letters: m s c e.
      const flags = [sudo.moderate && 'moderate', sudo.spawn && 'spawn', sudo.chars && 'chars', sudo.economy && 'economy'].filter(Boolean);
      const code = `${sudo.moderate ? 'm' : ''}${sudo.spawn ? 's' : ''}${sudo.chars ? 'c' : ''}${sudo.economy ? 'e' : ''}`;
      await sendRich(chatId, staffChangePromptRich('add', target.firstName || String(target.id), flags), staffChangeKeyboard(`sc:add:${target.id}:${code}`));
      return;
    }
    case 'givemoney': case 'addmoney': case 'rmmoney': case 'takemoney': {
      if (!(await requirePerm(chatId, from.id, 'economy', 'Only economy admins can change balances.'))) return;
      const { target, rest } = await parseTarget(message, args);
      const amount = parsePrice(rest.split(/\s+/).find((tok) => parsePrice(tok) !== null) ?? '');
      if (!target || amount === null) {
        await say(chatId, `Usage: <code>/${name} &lt;@user|id&gt; &lt;amount&gt;</code>`);
        return;
      }
      const fresh = (await store.getUser(target.id)) ?? target;
      const delta = (name === 'rmmoney' || name === 'takemoney') ? -amount : amount;
      const balance = Math.max(0, fresh.balance + delta);
      await store.patchUser(target.id, { balance });
      await say(chatId, delta >= 0 ? `💸 +${amount.toLocaleString()}🪙 to ${mention(target)}.` : `💸 −${amount.toLocaleString()}🪙 from ${mention(target)}.`);
      await audit('Balance adjusted', `${target.id} ${delta >= 0 ? '+' : '-'}${amount} by ${from.id}`);
      return;
    }
    case 'ban': {
      if (!(await requirePerm(chatId, from.id, 'moderate'))) return;
      if (isPriv) {
        const { target, rest } = await parseTarget(message, args);
        if (!target) { await say(chatId, 'Usage: <code>/ban &lt;@user|id&gt; [reason]</code> — in a private chat this blocks the user from the bot entirely.'); return; }
        await store.patchUser(target.id, { banned: true });
        await say(chatId, `🔨 ${mention(target)} banned from Summon Bot.${rest ? `\nReason: ${esc(rest)}` : ''}`);
        await audit('User banned (bot-wide)', `${target.id} by ${from.id}`);
        return;
      }
      const { target, rest } = await parseTarget(message, args);
      if (!target) { await say(chatId, 'Usage: <code>/ban &lt;@user|id&gt; [reason]</code>'); return; }
      await api.banChatMember({ chat_id: chatId, user_id: target.id }).catch(() => undefined);
      await say(chatId, `🔨 ${mention(target)} banned.${rest ? `\nReason: ${esc(rest)}` : ''}`);
      return;
    }
    case 'unban': {
      if (!(await requirePerm(chatId, from.id, 'moderate'))) return;
      const { target } = await parseTarget(message, args);
      if (!target) { await say(chatId, 'Usage: <code>/unban &lt;@user|id&gt;</code>'); return; }
      await store.patchUser(target.id, { banned: false });
      if (!isPriv) await api.unbanChatMember({ chat_id: chatId, user_id: target.id, only_if_banned: true }).catch(() => undefined);
      await say(chatId, `✅ ${mention(target)} unbanned.`);
      return;
    }
    case 'kick': {
      if (!(await requirePerm(chatId, from.id, 'moderate'))) return;
      if (isPriv) { await say(chatId, 'Kick works inside groups.'); return; }
      const { target } = await parseTarget(message, args);
      if (!target) { await say(chatId, 'Usage: <code>/kick &lt;@user|id&gt;</code>'); return; }
      await api.banChatMember({ chat_id: chatId, user_id: target.id }).catch(() => undefined);
      await api.unbanChatMember({ chat_id: chatId, user_id: target.id, only_if_banned: true }).catch(() => undefined);
      await say(chatId, `👢 ${mention(target)} kicked (can rejoin via link).`);
      return;
    }
    case 'mute': {
      if (!(await requirePerm(chatId, from.id, 'moderate'))) return;
      if (isPriv) { await say(chatId, 'Mute works inside groups.'); return; }
      const { target, rest } = await parseTarget(message, args);
      if (!target) { await say(chatId, 'Usage: <code>/mute &lt;@user|id&gt; [10m|2h|1d]</code>'); return; }
      const minutes = parseDurationMinutes(rest.split(/\s+/)[0] ?? '10m');
      await api.restrictChatMember({
        chat_id: chatId, user_id: target.id,
        permissions: { can_send_messages: false },
        until_date: now() + minutes * 60,
      }).catch(() => undefined);
      await say(chatId, `🔇 ${mention(target)} muted for ${formatDuration(minutes * 60)}.`);
      return;
    }
    case 'unmute': {
      if (!(await requirePerm(chatId, from.id, 'moderate'))) return;
      if (isPriv) { await say(chatId, 'Unmute works inside groups.'); return; }
      const { target } = await parseTarget(message, args);
      if (!target) { await say(chatId, 'Usage: <code>/unmute &lt;@user|id&gt;</code>'); return; }
      await api.restrictChatMember({
        chat_id: chatId, user_id: target.id,
        permissions: { can_send_messages: true, can_send_audios: true, can_send_documents: true, can_send_photos: true, can_send_videos: true, can_send_video_notes: true, can_send_voice_notes: true, can_send_polls: true, can_send_other_messages: true },
      }).catch(() => undefined);
      await say(chatId, `🔊 ${mention(target)} unmuted.`);
      return;
    }
    case 'warn': {
      if (!(await requirePerm(chatId, from.id, 'moderate'))) return;
      if (isPriv) { await say(chatId, 'Warnings live in groups.'); return; }
      const { target, rest } = await parseTarget(message, args);
      if (!target) { await say(chatId, 'Usage: <code>/warn &lt;@user|id&gt; [reason]</code>'); return; }
      const g = await ensureGroup(store, chatId, chat.title ?? '');
      await store.addWarning({ chatId, userId: target.id, reason: rest, at: now() });
      const warnings = await store.warningsFor(chatId, target.id);
      if (warnings.length >= g.warnLimit) {
        await store.clearWarnings(chatId, target.id);
        await api.banChatMember({ chat_id: chatId, user_id: target.id }).catch(() => undefined);
        await say(chatId, `⚠️ ${mention(target)} hit ${g.warnLimit} warnings — banned automatically.`);
      } else {
        await say(chatId, `⚠️ ${mention(target)} warned (${warnings.length}/${g.warnLimit}).${rest ? `\nReason: ${esc(rest)}` : ''}`);
      }
      return;
    }
    case 'warns': case 'warnings': {
      const { target } = await parseTarget(message, args);
      const who = target ?? user;
      if (!who) { await say(chatId, 'Usage: <code>/warns [@user|id]</code>'); return; }
      const warnings = await store.warningsFor(chatId, who.id);
      if (warnings.length === 0) { await say(chatId, `${mention(who)} has no warnings here.`); return; }
      const lines = warnings.map((w, i) => `${i + 1}. ${esc(w.reason || 'no reason')} <i>(${new Date(w.at * 1000).toISOString().slice(0, 10)})</i>`);
      await say(chatId, `${mention(who)} — ${warnings.length} warning(s):\n${lines.join('\n')}`);
      return;
    }
    case 'unwarn': case 'clearwarns': {
      if (!(await requirePerm(chatId, from.id, 'moderate'))) return;
      const { target } = await parseTarget(message, args);
      if (!target) { await say(chatId, 'Usage: <code>/unwarn &lt;@user|id&gt;</code>'); return; }
      await store.clearWarnings(chatId, target.id);
      await say(chatId, `Warnings cleared for ${mention(target)}.`);
      return;
    }
    case 'setwarns': {
      if (!(await requirePerm(chatId, from.id, 'moderate'))) return;
      if (isPriv) return;
      const limit = Number(args.split(/\s+/)[0]);
      if (!Number.isInteger(limit) || limit < 1 || limit > 20) {
        await say(chatId, 'Usage: <code>/setwarns &lt;1-20&gt;</code>');
        return;
      }
      const g = await ensureGroup(store, chatId, chat.title ?? '');
      await store.patchGroup(g.chatId, { warnLimit: limit });
      await say(chatId, `⚠️ Warning limit set to ${limit} (auto-ban at limit).`);
      return;
    }
    case 'pin': {
      if (!(await requirePerm(chatId, from.id, 'moderate'))) return;
      if (isPriv) { await say(chatId, 'Pin works inside groups (reply to a message).'); return; }
      const targetMessageId = message.reply_to_message?.message_id;
      if (!targetMessageId) { await say(chatId, 'Reply to the message to pin with /pin.'); return; }
      await api.pinChatMessage({ chat_id: chatId, message_id: targetMessageId, disable_notification: false }).catch(() => undefined);
      await say(chatId, '📌 Pinned.');
      return;
    }
    case 'kill': {
      if (!(await requirePerm(chatId, from.id, 'moderate'))) return;
      const replied = message.reply_to_message?.from;
      if (!replied || replied.is_bot) {
        await say(chatId, 'Usage: reply to a user\'s message, then <code>/kill c &lt;character id&gt;</code> (remove that character) · <code>/kill b &lt;amount&gt;</code> (deduct coins) · <code>/kill f</code> (delete all their data, owner only).');
        return;
      }
      const target = await store.getUser(replied.id);
      if (!target) { await say(chatId, '❌ That user has not started the bot yet.'); return; }
      const parts = args.trim().split(/\s+/).filter(Boolean);
      const option = (parts[0] ?? '').toLowerCase();
      if (option === 'f') {
        if (!(await isOwner(store, from.id))) { await say(chatId, '⛔ /kill f (full data deletion) is owner-only.'); return; }
        await store.deleteUserFull(target.id);
        await say(chatId, `💀 Full data of ${mention(target)} deleted.`);
        await audit('Kill full data', `${target.id} by ${from.id}`);
        return;
      }
      if (option === 'c') {
        const charId = Number(parts[1]);
        if (!Number.isInteger(charId)) { await say(chatId, 'Usage: <code>/kill c &lt;character id&gt;</code>'); return; }
        const mine = (await store.cardsByUser(target.id)).filter((c) => c.characterId === charId);
        if (mine.length === 0) { await say(chatId, `❌ ${mention(target)} has no copies of character #${charId}.`); return; }
        for (const card of mine) await store.deleteCard(card.id);
        if (target.favCardId && mine.some((c) => c.id === target.favCardId)) await store.patchUser(target.id, { favCardId: null });
        const ch = await store.getCharacter(charId);
        await say(chatId, `💀 Removed ${mine.length}× ${ch ? `<b>${esc(ch.name)}</b>` : `character #${charId}`} from ${mention(target)}.`);
        await audit('Kill character', `${charId} from ${target.id} (${mine.length} copies) by ${from.id}`);
        return;
      }
      if (option === 'b') {
        const amount = parsePrice(parts[1] ?? '');
        if (amount === null || amount <= 0) { await say(chatId, 'Usage: <code>/kill b &lt;amount&gt;</code> (e.g. 25k).'); return; }
        const next = Math.max(0, target.balance - amount);
        await store.patchUser(target.id, { balance: next });
        await say(chatId, `💀 Deducted <b>${formatCoins(amount)}🪙</b> from ${mention(target)}. New balance: ${formatCoins(next)}🪙.`);
        return;
      }
      await say(chatId, 'Usage: reply + <code>/kill c &lt;character id&gt;</code> · <code>/kill b &lt;amount&gt;</code> · <code>/kill f</code> (owner only).');
      return;
    }
    case 'removeall': {
      if (!(await isOwner(store, from.id))) { await say(chatId, '⛔ Owner only.'); return; }
      const targetId = Number(args.trim().split(/\s+/)[0]);
      if (!Number.isInteger(targetId) || targetId <= 0) { await say(chatId, 'Usage: <code>/removeall &lt;user_id&gt;</code> — preview first, then confirm.'); return; }
      const target = await store.getUser(targetId);
      if (!target) { await sendRich(chatId, collectorNotFoundRich()); return; }
      const cards = await store.cardsByUser(targetId);
      await store.setState({ userId: from.id, chatId, action: `removeall:${targetId}`, data: '', expiresAt: now() + 60 });
      await sendRich(chatId, collectionResetPreviewRich({ cards: cards.length, coins: formatCoins(target.balance), claims: target.claims }), {
        inline_keyboard: [[{ text: '🧹 Yes, delete all their data', callback_data: `removeall:confirm:${targetId}`, style: 'danger' }]],
      });
      return;
    }
    case 'purge': {
      if (!(await requirePerm(chatId, from.id, 'moderate'))) return;
      if (isPriv) { await say(chatId, 'Purge works inside groups.'); return; }
      const count = Math.min(50, Math.max(1, Number(args.split(/\s+/)[0]) || 10));
      const ids = [];
      const fromId = message.reply_to_message?.message_id ?? message.message_id;
      for (let i = 0; i < count; i += 1) ids.push(fromId - i);
      let deleted = 0;
      try {
        await api.deleteMessages({ chat_id: chatId, message_ids: ids });
        deleted = ids.length;
      } catch {
        for (const id of ids) {
          try { await api.deleteMessage({ chat_id: chatId, message_id: id }); deleted += 1; } catch { /* old/foreign */ }
        }
      }
      await say(chatId, `🧹 Purged up to ${deleted} message(s).`).catch(() => undefined);
      return;
    }
    case 'lock': case 'unlock': {
      if (!(await requirePerm(chatId, from.id, 'moderate'))) return;
      if (isPriv) return;
      const g = await ensureGroup(store, chatId, chat.title ?? '');
      const locked = name === 'lock';
      await store.patchGroup(g.chatId, { locked });
      await api.setChatPermissions({ chat_id: chatId, permissions: { can_send_messages: !locked } }).catch(() => undefined);
      await say(chatId, locked ? '🔒 Chat locked — only admins can send messages.' : '🔓 Chat unlocked.');
      return;
    }
    case 'tagall': case 'all': case 'mentionall': {
      if (!(await requirePerm(chatId, from.id, 'moderate'))) return;
      if (isPriv) { await say(chatId, 'Tag-all works inside groups.'); return; }
      const cdKey = `tagallcd:${chatId}`;
      const last = Number((await store.metaGet(cdKey).catch(() => null)) ?? '0') || 0;
      if (now() - last < 60) { await say(chatId, `⏳ Tag-all cooldown — wait ${60 - (now() - last)}s.`); return; }
      await store.metaSet(cdKey, String(now()));
      const members = await store.listMembers(chatId, 100);
      if (members.length === 0) { await say(chatId, 'No tracked members yet — chat here first.'); return; }
      const mentions = members.map((m) => mention({ id: m.userId, firstName: m.firstName })).join(' ');
      await say(chatId, `📢 ${args ? esc(args) : 'Attention!'}\n${mentions}`);
      return;
    }
    case 'setwelcome': {
      if (!(await requirePerm(chatId, from.id, 'moderate'))) return;
      if (isPriv) return;
      const g = await ensureGroup(store, chatId, chat.title ?? '');
      const welcome = args.trim();
      await store.patchGroup(g.chatId, { welcome });
      await say(chatId, welcome ? `✅ Welcome set: ${esc(welcome)}` : 'Welcome cleared.');
      return;
    }

    // ------------------------------------------------------------ owner
    case 'owner': case 'panel': {
      if (!(await isOwner(store, from.id))) {
        const ownerId = await getOwnerId(store);
        await say(chatId, ownerId ? '⛔ Owner only.' : 'No owner configured yet — the first user to run /claimowner in a private chat with me becomes owner.');
        return;
      }
      const panel = await renderOwnerPanel();
      await sendRich(chatId, await renderOwnerRich().catch(() => panel.text), panel.keyboard)
        .catch(async () => { await say(chatId, panel.text, panel.keyboard); });
      return;
    }
    case 'claimowner': {
      if (!isPriv) { await say(chatId, 'Run /claimowner in a private chat with me.'); return; }
      const current = await getOwnerId(store);
      if (current) { await say(chatId, '⛔ An owner is already configured.'); return; }
      await store.metaSet('owner_id', String(from.id));
      metaInvalidate('owner_id');
      await say(chatId, '👑 You are now the owner of Summon Bot. Use /owner — and never share this power lightly.');
      await audit('Owner claimed', `${from.id}`);
      return;
    }
    case 'settings': case 'set': {
      // Owner settings: one card of every runtime setting. `/set <key> <value>`
      // saves a value in one message; `/settings` alone opens the tap-to-edit card.
      if (!(await isOwner(store, from.id))) { await say(chatId, '⛔ Owner only.'); return; }
      const [keyRaw, ...restWords] = args.trim().split(/\s+/);
      if (name === 'set' && keyRaw) {
        const result = await saveSetting(store, keyRaw.toLowerCase(), restWords.join(' '));
        await say(chatId, result.message);
        if (result.ok) await audit('Setting changed', `${keyRaw.toLowerCase()} by ${from.id}`);
        return;
      }
      if (name === 'set') {
        await say(chatId, `Usage: <code>/set &lt;key&gt; &lt;value&gt;</code> — keys: ${SETTINGS.map((x) => `<code>${x.key}</code>`).join(', ')}. Use <code>clear</code> to remove.`);
        return;
      }
      const rows = await readSettings(store);
      await sendRich(chatId, settingsRich(rows), settingsKeyboard(rows));
      return;
    }
    case 'setowner': {
      if (!(await isOwner(store, from.id))) { await say(chatId, '⛔ Owner only.'); return; }
      const id = Number(args.split(/\s+/)[0]);
      if (!Number.isInteger(id) || id <= 0) { await say(chatId, 'Usage: <code>/setowner &lt;numeric user id&gt;</code>'); return; }
      await store.metaSet('owner_id', String(id));
      metaInvalidate('owner_id');
      await say(chatId, `👑 Owner set to <code>${id}</code>.`);
      return;
    }
    case 'setlog': {
      if (!(await isOwner(store, from.id))) { await say(chatId, '⛔ Owner only.'); return; }
      const id = Number(args.split(/\s+/)[0]);
      await store.metaSet('log_channel_id', Number.isInteger(id) ? String(id) : '');
      metaInvalidate('log_channel_id');
      await say(chatId, id ? `✅ Audit log channel set to <code>${id}</code>.` : 'Audit log channel cleared.');
      return;
    }
    case 'setsupport': {
      if (!(await isOwner(store, from.id))) { await say(chatId, '⛔ Owner only.'); return; }
      const url = args.trim();
      await store.metaSet('support_url', url.startsWith('http') ? url : '');
      metaInvalidate('support_url');
      await say(chatId, url ? '✅ Support URL saved.' : 'Support URL cleared.');
      return;
    }
    case 'setwebapp': {
      if (!(await isOwner(store, from.id))) { await say(chatId, '⛔ Owner only.'); return; }
      const url = args.trim();
      await store.metaSet('webapp_url', url.startsWith('http') ? url.replace(/\/$/, '') : '');
      metaInvalidate('webapp_url');
      await say(chatId, url ? '✅ Mini App URL saved.' : 'Mini App URL cleared (home button hidden).');
      return;
    }
    case 'gencode': case 'gen': case 'cgen': {
      if (!(await isOwner(store, from.id))) { await say(chatId, '⛔ Owner only.'); return; }
      const parts = args.trim().split(/\s+/).filter(Boolean);
      const coins = Math.max(0, Number(parts[0]) || 0);
      const uses = Math.max(1, Number(parts[1]) || 1);
      let characterId = null;
      const spec = parts.slice(2).join(' ');
      if (spec) {
        const character = await findCharacterByGuess(store, spec);
        if (!character) { await say(chatId, `❌ Character “${esc(spec)}” not found.`); return; }
        characterId = character.id;
      }
      const code = generateCodeValue();
      await store.addCode(newCodeRow(code, coins, characterId, uses));
      await say(chatId, `🎁 Code <code>${code}</code> — ${formatCoins(coins)}🪙${characterId ? ' + a character' : ''} · ${uses} use(s).\nPlayers redeem with /redeem ${code}`);
      return;
    }
    case 'broadcast': case 'waifubcast': case 'waifubroadcast': {
      if (!(await isOwner(store, from.id))) { await say(chatId, '⛔ Owner only.'); return; }
      if (!args.trim()) { await say(chatId, 'Usage: <code>/broadcast &lt;message&gt;</code>'); return; }
      await store.setState({ userId: from.id, chatId, action: 'broadcast', data: '', expiresAt: now() + 120 });
      await say(chatId, '📣 Broadcast ready. Send the exact message now (within 2 min) and it will be delivered to every user who has started the bot.');
      return;
    }
    case 'export': case 'backup': {
      if (!(await isOwner(store, from.id))) { await say(chatId, '⛔ Owner only.'); return; }
      const flash = await loadingSequence(chatId);
      const dump = await store.exportAll();
      const bytes = new TextEncoder().encode(JSON.stringify(dump, null, 2));
      try {
        const rawLog = await store.metaGet('backup_log').catch(() => null);
        const blog = rawLog ? JSON.parse(rawLog) : [];
        blog.push({ at: now(), size: bytes.length, kind: 'manual' });
        await store.metaSet('backup_log', JSON.stringify(blog.slice(-12)));
      } catch { /* non-fatal */ }
      await api.sendDocument({
        chat_id: chatId,
        document: new InputFile(bytes, `summon-backup-${new Date().toISOString().slice(0, 10)}.json`),
        caption: '💾 Summon Bot data export (owner only).',
      }).catch(async () => {
        await say(chatId, `💾 Export ready (${(bytes.length / 1024).toFixed(1)} KiB) — document upload unavailable, ask in a serverless-capable client.`);
      });
      await clearFlash(flash, chatId);
      return;
    }
    case 'blocklist': {
      if (!(await isOwner(store, from.id))) { await say(chatId, '⛔ Owner only.'); return; }
      const users = await store.listUsers(100_000).catch(() => []);
      const banned = users.filter((x) => x.banned);
      const gcs = (await store.metaList('gcblock:').catch(() => [])).filter((g) => g.value === '1');
      const lines = ['<blockquote><b>🚫 Blocklists</b></blockquote>', `👤 Bot-banned users: <b>${banned.length}</b>`];
      for (const x of banned.slice(0, 30)) lines.push(`• ${mention(x)} (<code>${x.id}</code>)`);
      lines.push(`💬 Blocked groups: <b>${gcs.length}</b>`);
      for (const g of gcs.slice(0, 30)) lines.push(`• <code>${esc(g.key.slice('gcblock:'.length))}</code>`);
      lines.push('', 'Unban: <code>/removeblocklist &lt;@user|id&gt;</code> · Group: <code>/addblocklistgc &lt;chat id&gt;</code>');
      await say(chatId, lines.join('\n'));
      return;
    }
    case 'removeblocklist': {
      if (!(await isOwner(store, from.id))) { await say(chatId, '⛔ Owner only.'); return; }
      const { target } = await parseTarget(message, args);
      if (!target) { await say(chatId, 'Usage: <code>/removeblocklist &lt;@user|id&gt;</code>'); return; }
      await store.patchUser(target.id, { banned: false });
      await say(chatId, `✅ ${mention(target)} removed from the blocklist.`);
      return;
    }
    case 'addblocklistgc': {
      if (!(await isOwner(store, from.id))) { await say(chatId, '⛔ Owner only.'); return; }
      const gcId = Number(args.trim().split(/\s+/)[0]);
      if (!Number.isFinite(gcId) || gcId === 0) { await say(chatId, 'Usage: <code>/addblocklistgc &lt;chat id&gt;</code> — the bot will leave that group and ignore it afterwards.'); return; }
      await store.metaSet(`gcblock:${gcId}`, '1');
      await api.leaveChat({ chat_id: gcId }).catch(() => undefined);
      await say(chatId, `🚫 Group <code>${gcId}</code> blocklisted — bot left (if it was a member).`);
      return;
    }
    case 'removeblocklistgc': {
      if (!(await isOwner(store, from.id))) { await say(chatId, '⛔ Owner only.'); return; }
      const gcId = Number(args.trim().split(/\s+/)[0]);
      if (!Number.isFinite(gcId) || gcId === 0) { await say(chatId, 'Usage: <code>/removeblocklistgc &lt;chat id&gt;</code>'); return; }
      await store.metaSet(`gcblock:${gcId}`, '0');
      await say(chatId, `✅ Group <code>${gcId}</code> removed from the blocklist.`);
      return;
    }
    case 'list': {
      if (!(await isOwner(store, from.id))) { await say(chatId, '⛔ Owner only.'); return; }
      const users = await store.listUsers(100_000).catch(() => []);
      const bytes = new TextEncoder().encode(JSON.stringify(users, null, 2));
      await api.sendDocument({ chat_id: chatId, document: new InputFile(bytes, 'summon-users.json'), caption: `👥 ${users.length} user(s) (owner only).` })
        .catch(async () => { await say(chatId, `👥 ${users.length} user(s) registered.`); });
      return;
    }
    case 'groups': {
      if (!(await isOwner(store, from.id))) { await say(chatId, '⛔ Owner only.'); return; }
      const groups = await store.listGroups().catch(() => []);
      const bytes = new TextEncoder().encode(JSON.stringify(groups, null, 2));
      await api.sendDocument({ chat_id: chatId, document: new InputFile(bytes, 'summon-groups.json'), caption: `💬 ${groups.length} group(s) (owner only).` })
        .catch(async () => { await say(chatId, `💬 ${groups.length} group(s) registered.`); });
      return;
    }
    case 'backupstatus': {
      if (!(await isOwner(store, from.id))) { await say(chatId, '⛔ Owner only.'); return; }
      const enabled = (await store.metaGet('backup_enabled').catch(() => null)) !== '0';
      const last = Number((await store.metaGet('backup_lastrun').catch(() => null)) ?? '0') || 0;
      await say(chatId, `<blockquote><b>💾 Backup status</b></blockquote>🤖 Daily auto-backup: <b>${enabled ? 'ON' : 'OFF'}</b> (04:00 UTC → your DM)\n🕐 Last run: ${last ? `<b>${new Date(last * 1000).toISOString().replace('T', ' ').slice(0, 19)} UTC</b>` : '<i>never yet</i>'}\nManual: <code>/backup</code> · Toggle: <code>/startbackup</code> / <code>/stopbackup</code>`);
      return;
    }
    case 'startbackup': {
      if (!(await isOwner(store, from.id))) { await say(chatId, '⛔ Owner only.'); return; }
      await store.metaSet('backup_enabled', '1');
      await say(chatId, '💾 Daily auto-backup <b>enabled</b> — a full JSON export lands in your DM at 04:00 UTC.');
      return;
    }
    case 'stopbackup': {
      if (!(await isOwner(store, from.id))) { await say(chatId, '⛔ Owner only.'); return; }
      await store.metaSet('backup_enabled', '0');
      await say(chatId, '💾 Daily auto-backup <b>disabled</b>. Manual /backup still works.');
      return;
    }
    case 'transfer': {
      if (!(await isOwner(store, from.id))) { await say(chatId, '⛔ Owner only.'); return; }
      const parts = args.trim().split(/\s+/).filter(Boolean);
      const cardId = Number(parts[0]);
      const toId = Number(parts[1]);
      const card = Number.isInteger(cardId) ? await store.getCard(cardId) : null;
      const target = Number.isFinite(toId) ? await store.getUser(toId) : null;
      if (!card || !target) { await say(chatId, 'Usage: <code>/transfer &lt;card id&gt; &lt;user id&gt;</code>'); return; }
      await store.patchCard(card.id, { userId: target.id, source: 'owner-transfer' });
      await say(chatId, `✅ Card #${card.id} transferred to ${mention(target)}.`);
      return;
    }
    case 'unpremium': {
      if (!(await isOwner(store, from.id))) { await say(chatId, '⛔ Owner only.'); return; }
      const { target } = await parseTarget(message, args);
      if (!target) { await say(chatId, 'Usage: <code>/unpremium &lt;@user|id&gt;</code>'); return; }
      await store.patchUser(target.id, { premiumUntil: 0, premiumTier: '' });
      await say(chatId, `Premium removed from ${mention(target)}.`);
      return;
    }
    case 'refund': {
      if (!(await isOwner(store, from.id))) { await say(chatId, '⛔ Owner only.'); return; }
      const chargeId = args.trim();
      const payment = chargeId ? await store.getPayment(chargeId) : null;
      if (!payment) { await say(chatId, 'Usage: <code>/refund &lt;telegram_payment_charge_id&gt;</code>'); return; }
      if (payment.refunded) { await say(chatId, 'Already refunded.'); return; }
      await store.patchPayment(chargeId, { refunded: true });
      await say(chatId, `💸 Marked refunded: ${payment.amount} XTR to user ${payment.userId}.\nNote: also refund in Telegram Stars settings if needed.`);
      await audit('Refund marked', `${chargeId} · ${payment.userId}`);
      return;
    }
    case 'sublink': {
      if (!(await isOwner(store, from.id))) { await say(chatId, '⛔ Owner only.'); return; }
      if (isPriv) { await say(chatId, 'Run /sublink inside your premium chat.'); return; }
      try {
        const link = await api.createChatSubscriptionInviteLink({
          chat_id: chatId, subscription_period: 2592000, subscription_price: 100,
          name: 'Summon Bot Premium',
        });
        await say(chatId, `🔗 Subscription invite (100⭐/30d):\n${link.invite_link}`);
      } catch {
        await say(chatId, '❌ Could not create link — the bot must be admin with invite rights in a channel/supergroup.');
      }
      return;
    }
    case 'setemoji': {
      if (!(await isOwner(store, from.id))) { await say(chatId, '⛔ Owner only.'); return; }
      const [key, id] = args.trim().split(/\s+/);
      if (!key || !id) {
        await say(chatId, 'Usage: <code>/setemoji &lt;key&gt; &lt;custom_emoji_id&gt;</code>\nKeys: crown, gem, cards, wallet, hammer, dice, gift, star, wordseek, fun, font, sticker, ai, secretary, plugin, doctor.\nGet an id: forward a premium emoji from your own pack to a raw-data bot and copy custom_emoji_id. Your account must have Telegram Premium for the bot to display them.');
        return;
      }
      const ok = await setEmojiId(store, key, id);
      await say(chatId, ok ? `✅ Premium emoji for <b>${esc(key)}</b> saved. Invalid ids auto-fallback to normal emoji.` : '❌ Invalid key or id (ids are long digit strings).');
      return;
    }
    case 'delemoji': {
      if (!(await isOwner(store, from.id))) { await say(chatId, '⛔ Owner only.'); return; }
      const key = args.trim().split(/\s+/)[0];
      if (!key) { await say(chatId, 'Usage: <code>/delemoji &lt;key&gt;</code>'); return; }
      await deleteEmojiId(store, key);
      await say(chatId, `Premium emoji <b>${esc(key)}</b> removed — normal emoji fallback active.`);
      return;
    }
    case 'synccommands': {
      if (!(await isOwner(store, from.id))) { await say(chatId, '⛔ Owner only.'); return; }
      await api.setMyCommands({ commands: BOT_COMMANDS }).catch(() => undefined);
      await say(chatId, `✅ Bot command menu synced (${BOT_COMMANDS.length} commands).`);
      return;
    }
    default: {
      // Unknown command: suggest the closest real command (typo rescue).
      const suggestion = suggestCommand(name);
      if (isPriv) {
        await say(chatId, suggestion
          ? `Unknown command <code>/${esc(name)}</code> — did you mean <code>/${esc(suggestion)}</code>? All commands: /help`
          : `Unknown command <code>/${esc(name)}</code> — try /help.`);
      } else if (suggestion && editDistance(name, suggestion) <= 2) {
        await say(chatId, `Did you mean <code>/${esc(suggestion)}</code>?`);
      }
      return;
    }
  }
}

