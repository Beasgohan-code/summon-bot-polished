// Message router: group spawn/catch engine + every text command.
// Runs on Telegram's own serverless runtime (tgcloud): payload is the
// unwrapped Message, ctx.update is the full update.
import { api, InputFile } from 'sdk';
import { store, prepare, freshUser, say, sendRich, sendTextSafe, audit, react, resolveTarget, hasPerm, isOwner, parseCommand, badgeLine, now, clearFlash, loadingFlash, sendCharacterPhoto, getBotUsername } from './core.js';
import { getOwnerId, metaInvalidate, getSupportUrl, getWebappUrl } from './config.js';
import { deleteEmojiId, setEmojiId } from './emoji.js';
import {
  ACHIEVEMENTS, PREMIUM_TIER_BY_KEY, QUESTS, RARITY_BY_KEY, formatCoins, formatDuration,
  normalizeName, parsePrice, premiumActive, rarityFromText,
} from './game.js';
import {
  buyShop, cancelAuction, cancelListing, claimDaily, claimQuest, claimSetBonus,
  collectionValue, createAuction, createListing, drawJackpot, ensureGroup, findCharacterByGuess,
  generateCodeValue, getJackpot, giftCard, grantPremium, hclaim, joinJackpot, markSpin, newCodeRow,
  noteGroupMessage, payCoins, pickSpawnCharacter, proposeTrade, recordReferral, referralCount,
  redeemCode, registerAlias, rollQuestDay, searchCharacters, sellAllDuplicates, sellCard,
  setFavorite, setsProgress, syncAchievements, tryCatch,
} from './services.js';
import {
  HELP_HOME, HELP_TOPICS, backKeyboard, characterLine, esc, groupInfoText, helpKeyboard,
  homeKeyboard, homeText, mention, premiumKeyboard, premiumText, profileText, questKeyboard,
  rarityFilterKeyboard, rarityLabel, shopKeyboard, spawnCaption, spawnKeyboard, walletKeyboard, walletText,
} from './ui.js';
import { renderCollectionPanel, renderMarketPanel, renderAuctionsPanel, renderOwnerPanel, topText, doBuyListing, doPlaceBid } from './panels.js';
import { heading, table as mdTable, mdEscape } from './rich.js';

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
];

// ------------------------------------------------------------------ helpers
async function celebrate(result, guesser, chatId, spawnMessageId, guessMessageId) {
  const { character, card, isNew } = result;
  if (guessMessageId) await react(chatId, guessMessageId, '❤️');
  const badges = await badgeLine(guesser);
  const caption = `<blockquote><b>🎉 Caught!</b> ${mention(guesser)}</blockquote>\n${character.art} <b>${esc(character.name)}</b> · ${rarityLabel(character.rarity)}\n🎒 Card <code>#${card.id}</code>${isNew ? ' · ✨ New character!' : ''}${badges}\n<i>Type /collection to view your album.</i>`;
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

async function afterCatch(user, character) {
  const wish = await store.wishlistOf(user.id);
  if (wish.includes(character.id)) {
    await store.removeWishlist(user.id, character.id);
    await sendTextSafe(user.id, `⭐ You caught <b>${esc(character.name)}</b> from your wishlist!`).catch(() => undefined);
  }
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

const tagallCooldown = new Map();

// ------------------------------------------------------------------ FSM
async function processFsm(message, user, chatId) {
  const text = message.text;
  if (!user || !chatId || !text || text.startsWith('/')) return false;
  const state = await store.getState(user.id, chatId);
  if (!state) return false;
  if (state.expiresAt <= now()) { await store.deleteState(user.id, chatId); return false; }
  const clear = () => store.deleteState(user.id, chatId);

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
    await say(chatId, count ? `💸 Sold ${count} duplicate(s) for <b>+${formatCoins(total)}🪙</b>.` : 'No duplicates to sell.');
    return true;
  }
  if (state.action.startsWith('gift:')) {
    await clear();
    const cardId = Number(state.action.slice('gift:'.length));
    const token = text.trim().split(/\s+/)[0];
    const target = /^-?\d+$/.test(token) ? await store.getUser(Number(token)) : await store.getUserByUsername(token);
    if (!target) { await say(chatId, '❌ Receiver not found — they must /start the bot first. Gift cancelled.'); return true; }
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
    let sent = 0; let failed = 0;
    for (const recipient of users) {
      try { await sendTextSafe(recipient.id, text); sent += 1; } catch { failed += 1; }
    }
    await say(chatId, `📣 Broadcast done: <b>${sent}</b> delivered, ${failed} failed (blocked the bot?).`);
    return true;
  }
  await clear();
  return false;
}

// ------------------------------------------------------------------ premium
function premiumPayload(tierKey, userId) { return `premium:${tierKey}:${userId}`; }

async function sendPremiumInvoice(chatId, user, tier) {
  await api.sendInvoice({
    chat_id: chatId,
    title: `${tier.emoji} Summon Premium — ${tier.label}`,
    description: `${tier.perks}. Valid ${tier.days} days.`,
    payload: premiumPayload(tier.key, user.id),
    currency: 'XTR',
    prices: [{ label: `${tier.label} (${tier.days} days)`, amount: tier.stars }],
  });
}

async function handleSuccessfulPayment(message, user) {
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
    await say(message.chat.id, `👑 <b>${esc(tier.label)} Premium activated!</b> ${tier.emoji}\nEnjoy ${tier.perks}.`);
    await audit('Premium purchase', `${userId} · ${tier.label} · ${payment.total_amount} XTR`);
  }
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

  try {
    // Payments ride inside message updates.
    if (message.successful_payment) { await handleSuccessfulPayment(message, user); return; }

    // Welcome for new members.
    if (message.new_chat_members?.length && group) {
      for (const member of message.new_chat_members) {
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

    const cmd = parseCommand(message.text ?? '');
    if (cmd) {
      await handleCommand(cmd.name, cmd.args, message, user, group, ctx);
      return;
    }

    // Plain chat in groups: catches first, then spawn counting.
    if (!PRIVATE(chat) && user && group && text) {
      const t = now();
      const spawn = await store.getSpawn(chatId);
      const alive = spawn && spawn.expiresAt > t ? spawn : null;
      if (alive) {
        const character = await store.getCharacter(alive.characterId);
        const guessed = character ? await findCharacterByGuess(store, text) : null;
        if (character && guessed?.id === character.id) {
          const result = await tryCatch(store, chatId, user, text, t);
          if (result.status === 'caught') {
            await celebrate(result, user, chatId, alive.messageId, message.message_id);
            await afterCatch(user, result.character);
            return;
          }
        }
      }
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

async function handleCommand(name, args, message, user, group, ctx) {
  const chat = message.chat;
  const chatId = chat.id;
  const isPriv = PRIVATE(chat);
  const from = message.from;
  const needUser = () => { if (!user) throw new Error('no user'); return user; };

  switch (name) {
    // ------------------------------------------------------------ home
    case 'start': {
      const u = needUser();
      const payload = args.trim();
      if (isPriv && /^-?\d+$/.test(payload)) {
        const referrerId = Number(payload);
        const credited = await recordReferral(store, referrerId, u.id).catch(() => false);
        if (credited) {
          const me = (await store.getUser(u.id)) ?? u;
          const ref = await store.getUser(referrerId);
          if (ref) {
            await store.patchUser(u.id, { balance: me.balance + 500 });
            await store.patchUser(referrerId, { balance: ref.balance + 2_000 });
          }
        }
      }
      const fresh = (await freshUser(u)) ?? u;
      const kb = homeKeyboard({
        lang: from?.language_code, botUsername: await getBotUsername(), privateChat: isPriv,
        supportUrl: await getSupportUrl(store), webappUrl: await getWebappUrl(store),
      });
      if (isPriv && !payload) {
        // Rich home panel (Bot API 10.x) with automatic HTML fallback.
        const md = `${heading(2, `✨🌸 Summon Bot`)} ${mdEscape(fresh.firstName || 'collector')}\n\nYour waifu collection lives here. Catch characters in groups, grow your album, trade with friends, and chase the rarest cards.\n\n- Chat in a group — a character spawns every ~100 messages\n- Type its exact name to claim it\n- /daily + /spin keep your purse full`;
        await sendRich(chatId, md, kb).catch(async () => { await say(chatId, homeText(fresh, true), kb); });
      } else {
        await say(chatId, homeText(fresh, isPriv), kb);
      }
      await audit('Start', `${fresh.id} · ${fresh.username ? '@' + fresh.username : fresh.firstName}`);
      return;
    }
    case 'ping': {
      const t0 = Date.now();
      const probe = await api.sendMessage({ chat_id: chatId, text: '…' });
      await api.editMessageText({ chat_id: chatId, message_id: probe.message_id, text: `🏓 Pong — ${Date.now() - t0} ms`, parse_mode: 'HTML' }).catch(() => undefined);
      return;
    }
    case 'help': case 'menu': case 'commands':
      await say(chatId, HELP_HOME, helpKeyboard('home', from?.language_code));
      return;
    case 'cancel':
      if (user) await store.deleteState(user.id, chatId);
      await say(chatId, 'Cancelled.');
      return;

    // ------------------------------------------------------------ economy
    case 'balance': case 'bal': case 'wallet': {
      const u = needUser();
      const fresh = (await freshUser(u)) ?? u;
      await say(chatId, walletText(fresh, now()), walletKeyboard());
      return;
    }
    case 'daily': {
      const u = needUser();
      const result = await claimDaily(store, u, now());
      if (result.status === 'wait') {
        await say(chatId, `📅 Daily is ready in <b>${formatDuration(result.waitSeconds)}</b>.`);
        return;
      }
      await say(chatId, `📅 Daily claimed! <b>+${formatCoins(result.payout)}</b> 🪙\n🔥 Streak ${result.streak} · Balance ${formatCoins(result.balance)}${await badgeLine(u)}`, walletKeyboard());
      return;
    }
    case 'streak': {
      const u = needUser();
      const fresh = (await freshUser(u)) ?? u;
      await say(chatId, `🔥 Streak: <b>${fresh.streak}</b> days (best ${fresh.bestStreak})`);
      return;
    }
    case 'spin': {
      const u = needUser();
      const t = now();
      const fresh = (await freshUser(u)) ?? u;
      if (fresh.lastSpin > 0 && t - fresh.lastSpin < 24 * 60 * 60) {
        await say(chatId, `🎲 Spin is ready in <b>${formatDuration(fresh.lastSpin + 24 * 60 * 60 - t)}</b>.`);
        return;
      }
      let diceValue = 6;
      try {
        const dice = await api.sendDice({ chat_id: chatId, emoji: '🎲' });
        diceValue = dice.dice?.value ?? 6;
      } catch { diceValue = 1 + Math.floor(Math.random() * 6); }
      const result = await markSpin(store, fresh, diceValue, t);
      if (result.status === 'wait') return;
      await say(chatId, `🎲 You rolled a <b>${diceValue}</b>${result.lucky ? ' — lucky six! 🍀' : ''}\n+<b>${formatCoins(result.reward)}</b> 🪙 · Balance ${formatCoins(result.balance)}`, walletKeyboard());
      return;
    }
    case 'quests': {
      const u = needUser();
      const rolled = rollQuestDay(u, now());
      await say(chatId, `<blockquote><b>🎯 Today's quests</b></blockquote>\n🎴 Catch — ${rolled.questCatch}/1\n💬 Messages — ${rolled.questMsgs}/15\nClaim rewards with the buttons.`, questKeyboard(rolled, now()));
      return;
    }
    case 'achievements': case 'ach': case 'badges': {
      const u = needUser();
      const have = new Set(await store.achievementsOf(u.id));
      const lines = ACHIEVEMENTS.map(([key, label]) => `${have.has(key) ? '✅' : '▫️'} ${label}`);
      await say(chatId, `<blockquote><b>🏅 Badges</b> (${have.size}/${ACHIEVEMENTS.length})</blockquote>\n${lines.join('\n')}`);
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
      const state = await getJackpot(store);
      const sub = args.trim().toLowerCase();
      if (sub === 'join' || sub === 'enter') {
        const joined = await joinJackpot(store, u);
        if (joined.status === 'ok') {
          await say(chatId, `🎰 You're in round #${joined.state.round}! Pot: <b>${formatCoins(joined.state.pot)}🪙</b> · ${joined.state.entries.length} entr${joined.state.entries.length === 1 ? 'y' : 'ies'}. Draw happens when the owner runs /drawjackpot (min 2 entries).`);
        } else if (joined.status === 'already') await say(chatId, '🎰 Already entered this round.');
        else await say(chatId, '❌ Ticket is 1,000🪙 — earn more with /daily.');
        return;
      }
      await say(chatId, `🎰 <b>Jackpot round #${state.round}</b>\n🎟️ Ticket: 1,000🪙 · Entries: <b>${state.entries.length}</b>\n🏆 Pot: <b>${formatCoins(state.pot)}🪙</b>\n\nSend <code>/jackpot join</code> to enter.`);
      return;
    }
    case 'drawjackpot': {
      if (!(await isOwner(store, from.id))) { await say(chatId, '⛔ Owner only.'); return; }
      const result = await drawJackpot(store);
      if (result.status === 'ok') {
        const winner = await store.getUser(result.winnerId);
        await say(chatId, `🎰 Jackpot round #${result.round} drawn! ${winner ? mention(winner) : 'A player'} won <b>${formatCoins(result.pot)}🪙</b>. Next round is open — /jackpot join.`);
      } else {
        await say(chatId, `🎰 Not enough entries yet (${result.entries}).`);
      }
      return;
    }
    case 'referrals': case 'referral': case 'ref': {
      const u = needUser();
      const count = await referralCount(store, u.id);
      await say(chatId, `👥 <b>Your referrals:</b> ${count}\nYou earn <b>2,000🪙</b> for each friend who starts with your link (they get 500🪙):\n<code>https://t.me/${(await getBotUsername()) ?? 'YOUR_BOT'}?start=${u.id}</code>`);
      return;
    }
    case 'sets': case 'setbonus': {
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
      const lines = progress.map((p) => `${p.complete ? '✅' : '▫️'} <b>${esc(p.series)}</b> — ${p.owned}/${p.total}${p.complete ? ` · bonus ${formatCoins(p.bonus)}🪙 (/sets ${esc(p.series)})` : ''}`);
      await say(chatId, `<blockquote><b>🗂️ Series sets</b></blockquote>\n${lines.join('\n') || '<i>No series yet.</i>'}`);
      return;
    }
    case 'value': case 'networth': case 'net': {
      const u = needUser();
      const value = await collectionValue(store, u.id);
      const cards = await store.cardsByUser(u.id);
      await say(chatId, `💎 Your album's buy-back value: <b>${formatCoins(value)}🪙</b>\n🎴 ${cards.length} card(s) · at 40% sell-back rates.`);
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
    case 'profile': case 'me': case 'pinfo': {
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
      await say(chatId, text);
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
      const result = await setFavorite(store, u, id);
      await say(chatId, result.status === 'ok' ? '❤️ Favourite set.' : "❌ That card isn't yours.");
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
    case 'check': case 'search': case 'find': case 'info': case 'charinfo': {
      if (!args) { await say(chatId, 'Usage: <code>/check &lt;character name&gt;</code>'); return; }
      const character = await findCharacterByGuess(store, args);
      if (!character) { await say(chatId, `No character matching “${esc(args)}”.`); return; }
      const mine = user ? (await store.cardsByUser(user.id)).filter((c) => c.characterId === character.id).length : 0;
      const text = `${characterLine(character)}\n🎴 Caught ${character.catchCount} times globally${mine ? ` · you own ×${mine}` : ''}`;
      await sendCharacterPhoto(chatId, character, text);
      return;
    }
    case 'summon': case 'guess': case 'grab': case 'collect': case 'hunt': {
      const u = needUser();
      if (!args) { await say(chatId, "Usage: <code>/summon &lt;character name&gt;</code> — or just type the name in chat."); return; }
      const spawn = await store.getSpawn(chatId);
      const result = await tryCatch(store, chatId, u, args, now());
      if (result.status === 'caught') {
        await celebrate(result, u, chatId, spawn?.messageId ?? 0, message.message_id);
        await afterCatch(u, result.character);
      } else if (result.status === 'miss') {
        await say(chatId, '❌ Not that one — keep chatting or use the Hint button.');
      } else {
        await say(chatId, 'No character is alive right now. Chat to spawn one!');
      }
      return;
    }
    case 'checkspawn': {
      const spawn = await store.getSpawn(chatId);
      if (!spawn) { await say(chatId, 'Nothing alive. Send messages to trigger a spawn.'); return; }
      const left = spawn.expiresAt - now();
      if (left <= 0) { await say(chatId, 'It just ran away… chat to spawn another.'); return; }
      await say(chatId, `🎴 A character is alive for <b>${formatDuration(left)}</b>! Type its exact name to claim it.`, spawnKeyboard(spawn.hintUsed));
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
      const result = await hclaim(store, u, now());
      if (result.status === 'ok') {
        await syncAchievements(store, u, now());
        await say(chatId, `🎁 Free claim: ${result.character.art} <b>${esc(result.character.name)}</b> · ${rarityLabel(result.character.rarity)}${await badgeLine(u)}`);
      } else if (result.status === 'wait') {
        await say(chatId, `🎁 Next free claim in <b>${formatDuration(result.waitSeconds)}</b>.`);
      } else {
        await say(chatId, 'No characters in the catalogue yet.');
      }
      return;
    }
    case 'nguess': {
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
    case 'stats': case 'globalstats': case 'total': {
      const [users, groups, characters, cards] = await Promise.all([
        store.countUsers(), store.listGroups().then((g) => g.length),
        store.countCharacters(), store.countCards(),
      ]);
      let rank = '';
      if (user) {
        const top = await store.topUsers('balance', 1000);
        const idx = top.findIndex((x) => x.id === user.id);
        if (idx >= 0) rank = `\n🏅 Your wealth rank: <b>#${idx + 1}</b>`;
      }
      if (isPriv) {
        const md = `## 📊 Summon Bot at a glance\n\n- Collectors: **${users}**\n- Groups: **${groups}**\n- Characters: **${characters}**\n- Cards owned: **${cards}**${rank ? `\n- Your wealth rank: **#${rank.match(/#(\d+)/)?.[1]}**` : ''}`;
        await sendRich(chatId, md).catch(async () => {
          await say(chatId, `<blockquote><b>📊 Summon Bot at a glance</b></blockquote>👥 Collectors: <b>${users}</b>\n💬 Groups: <b>${groups}</b>\n🎴 Characters: <b>${characters}</b>\n🃏 Cards owned: <b>${cards}</b>${rank}`);
        });
        return;
      }
      await say(chatId, `<blockquote><b>📊 Summon Bot at a glance</b></blockquote>👥 Collectors: <b>${users}</b>\n💬 Groups: <b>${groups}</b>\n🎴 Characters: <b>${characters}</b>\n🃏 Cards owned: <b>${cards}</b>${rank}`);
      return;
    }
    case 'top': {
      if (isPriv) {
        const [richUsers, collectors] = await Promise.all([
          store.topUsers('balance', 10), store.topUsers('claims', 5),
        ]);
        const medal = (i) => (i === 0 ? '🥇' : i === 1 ? '🥈' : i === 2 ? '🥉' : `${i + 1}.`);
        const rows = richUsers.map((u, i) => [medal(i), mdEscape(u.firstName || 'collector'), formatCoins(u.balance)]);
        const md = `## 🏆 Richest collectors\n\n${mdTable(['#', 'Player', 'Coins'], rows)}\n\n**🎴 Top catchers**\n\n${collectors.map((u, i) => `${medal(i)} ${mdEscape(u.firstName || 'collector')} — ${u.claims}`).join('\n')}`;
        await sendRich(chatId, md, backKeyboard('nav:home')).catch(async () => { await say(chatId, await topText(), backKeyboard('nav:home')); });
        return;
      }
      await say(chatId, await topText(), backKeyboard('nav:home'));
      return;
    }

    // ------------------------------------------------------------ trading
    case 'shop': {
      const u = needUser();
      const fresh = (await freshUser(u)) ?? u;
      const premium = premiumActive(fresh.premiumUntil, now());
      await say(chatId, `<blockquote><b>🛍️ Shop</b></blockquote>Balance ${formatCoins(fresh.balance)}🪙${premium ? ' · 👑 premium −10%' : ''}\nPick a rarity — you'll receive a random character of it. Event rarities only spawn in chat.`, shopKeyboard(premium));
      return;
    }
    case 'market': case 'marketlist': {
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
      const id = Number(args.split(/\s+/)[0]);
      if (!Number.isInteger(id) || id <= 0) {
        await say(chatId, 'Usage: <code>/sell &lt;card id&gt;</code> — sells back at 40% of rarity value. Sell a duplicate, keep your album tidy. (List on /market for a better price.)');
        return;
      }
      const result = await sellCard(store, u, id);
      await say(chatId, result.status === 'ok'
        ? `💸 Sold <b>${esc(result.characterName)}</b> for <b>+${formatCoins(result.amount)}🪙</b>.`
        : `❌ ${result.status === 'locked' ? 'Card is locked (in a listing/auction/trade).' : 'Card not found or not yours.'}`);
      return;
    }
    case 'sellall': {
      const u = needUser();
      await store.setState({ userId: u.id, chatId, action: 'sellall_confirm', data: '', expiresAt: now() + 60 });
      await say(chatId, '⚠️ Sell <b>every duplicate copy</b> (keeps 1 of each character) at 40% value? Tap below or reply <code>yes</code> within 60s.', {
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
    case 'auctionlist': {
      const panel = await renderAuctionsPanel();
      await say(chatId, panel.text, panel.keyboard);
      return;
    }
    case 'mybids': case 'myauctions': {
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
    case 'cancelauction': {
      const u = needUser();
      const id = Number(args.split(/\s+/)[0]);
      const res = await cancelAuction(store, u.id, id);
      await say(chatId, res === 'ok' ? 'Auction cancelled — card unlocked.' : `Can't cancel (${res}). Auctions with bids can't be pulled.`);
      return;
    }
    case 'auctionhistory': case 'ahistory': {
      const u = needUser();
      const mine = (await store.auctionsBySeller(u.id)).filter((a) => a.status !== 'open').slice(0, 10);
      if (mine.length === 0) { await say(chatId, 'No finished auctions yet.'); return; }
      const lines = ['<blockquote><b>🕰️ Auction history</b></blockquote>'];
      for (const a of mine) {
        const card = await store.getCard(a.cardId);
        const character = card ? await store.getCharacter(card.characterId) : null;
        lines.push(`#${a.id} ${character ? esc(character.name) : '?'} — ${a.status} · ${formatCoins(a.currentBid)}🪙`);
      }
      await say(chatId, lines.join('\n'));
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
      if (!target) { await say(chatId, '❌ Receiver not found — they need to /start the bot first, or use their numeric id.'); return; }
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
      if (!target) { await say(chatId, '❌ Trade partner not found — they need to /start the bot first.'); return; }
      const result = await proposeTrade(store, u, target.id, Number(parts[0]), Number(parts[2]), now());
      if (result.status === 'ok') {
        const mine = await store.getCharacter((await store.getCard(Number(parts[0])))?.characterId ?? 0);
        const theirs = await store.getCharacter((await store.getCard(Number(parts[2])))?.characterId ?? 0);
        const text = `🔁 <b>Trade offer</b> from ${mention(u)}\n${mention(u)} gives <b>${esc(mine?.name ?? '?')}</b> ↔ ${mention(target)} gives <b>${esc(theirs?.name ?? '?')}</b>\n<i>${mention(target)} — accept or reject within 24h. Both cards are locked meanwhile.</i>`;
        await say(chatId, text, { inline_keyboard: [[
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
        if (ids.length === 0) { await say(chatId, '⭐ Wishlist empty — <code>/wish &lt;character name&gt;</code> to track one. You\'ll be told when you catch it.'); return; }
        const lines = ['⭐ <b>Your wishlist</b>'];
        for (const id of ids) {
          const c = await store.getCharacter(id);
          if (c) lines.push(`• ${c.art} ${esc(c.name)} · ${rarityLabel(c.rarity)}`);
        }
        await say(chatId, lines.join('\n'));
        return;
      }
      const character = await findCharacterByGuess(store, args);
      if (!character) { await say(chatId, '❌ Character not found. Try <code>/check &lt;name&gt;</code>.'); return; }
      await store.addWishlist(u.id, character.id);
      await say(chatId, `⭐ Added <b>${esc(character.name)}</b> to your wishlist.`);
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
    case 'premium': case 'buypremium': case 'vip':
      await say(chatId, premiumText(), premiumKeyboard());
      return;

    // ------------------------------------------------------------ staff
    case 'addchar': {
      if (!(await requirePerm(chatId, from.id, 'chars', 'Only character admins (owner / sudo+chars) can add characters.'))) return;
      const reply = message.reply_to_message;
      const photoFileId = reply?.photo?.at(-1)?.file_id;
      let spec = args;
      if (!spec && reply?.caption) spec = reply.caption.replace(/^\/addchar\s*/, '');
      const parts = spec.split('|').map((x) => x.trim());
      let photo = photoFileId ?? null;
      if (parts[0]?.startsWith('http')) photo = parts.shift() ?? null;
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
    case 'updatechar': case 'update': {
      if (!(await requirePerm(chatId, from.id, 'chars'))) return;
      const parts = args.split('|').map((x) => x.trim());
      const [lookup, newName = '', series = '', rarityText = '', alias = ''] = parts;
      const character = lookup ? await findCharacterByGuess(store, lookup) : null;
      if (!character) { await say(chatId, 'Usage: <code>/updatechar OldName | NewName | Series | Rarity | alias</code> (empty field = keep).'); return; }
      const patch = {};
      if (newName) { patch.name = newName; patch.nameKey = normalizeName(newName); }
      if (series) patch.series = series;
      if (rarityText) {
        const rarity = rarityFromText(rarityText);
        if (!rarity) { await say(chatId, 'Unknown rarity.'); return; }
        patch.rarity = rarity.key;
      }
      const updated = await store.patchCharacter(character.id, patch);
      if (alias && updated) await registerAlias(store, alias, updated.id);
      await say(chatId, updated ? `✅ Updated <b>${esc(updated.name)}</b>.` : '❌ Update failed.');
      return;
    }
    case 'delchar': case 'deletechar': case 'removechar': {
      if (!(await requirePerm(chatId, from.id, 'chars'))) return;
      const character = /^\d+$/.test(args.trim())
        ? await store.getCharacter(Number(args.trim()))
        : await findCharacterByGuess(store, args);
      if (!character) { await say(chatId, 'Usage: <code>/delchar &lt;name|id&gt;</code>'); return; }
      await store.deleteCharacter(character.id);
      await say(chatId, `🗑️ Deleted <b>${esc(character.name)}</b> and its cards.`);
      await audit('Character deleted', `${character.name} by ${from.id}`);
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
      await say(chatId, `🎲 ${rarityLabel(rarity.key)} weight set to <b>${weight}</b> for this chat.`);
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
    case 'changetime': case 'setspawntime': {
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
    case 'sudolist': {
      const sudos = await store.listSudos();
      if (sudos.length === 0) { await say(chatId, 'No sudo users. Owner can add one with <code>/addsudo &lt;id&gt;</code>.'); return; }
      const lines = ['<blockquote><b>🛡️ Sudo users</b></blockquote>'];
      for (const entry of sudos) {
        const u = await store.getUser(entry.userId);
        const flags = [
          entry.moderate && 'moderate', entry.spawn && 'spawn', entry.chars && 'chars', entry.economy && 'economy',
        ].filter(Boolean).join(' · ');
        lines.push(`${u ? mention(u) : `<code>${entry.userId}</code>`} — ${flags || 'no flags'}`);
      }
      await say(chatId, lines.join('\n'));
      return;
    }
    case 'addsudo': case 'editsudo': case 'rmsudo': case 'delsudo': {
      if (!(await isOwner(store, from.id))) { await say(chatId, '⛔ Owner only.'); return; }
      const removing = name.startsWith('rm') || name.startsWith('del');
      const { target } = await parseTarget(message, args);
      if (!target) { await say(chatId, `Usage: <code>/${name} &lt;@user|id&gt; [moderate spawn chars economy]</code>`); return; }
      if (removing) {
        await store.deleteSudo(target.id);
        await say(chatId, `Sudo removed for ${mention(target)}.`);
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
      await store.putSudo(sudo);
      const flags = [sudo.moderate && 'moderate', sudo.spawn && 'spawn', sudo.chars && 'chars', sudo.economy && 'economy'].filter(Boolean);
      await say(chatId, `🛡️ Sudo saved for ${mention(target)} (${flags.join(' ') || 'moderate spawn'}).`);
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
      const last = tagallCooldown.get(chatId) ?? 0;
      if (now() - last < 60) { await say(chatId, `⏳ Tag-all cooldown — wait ${60 - (now() - last)}s.`); return; }
      tagallCooldown.set(chatId, now());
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
    case 'owner': {
      if (!(await isOwner(store, from.id))) {
        const ownerId = await getOwnerId(store);
        await say(chatId, ownerId ? '⛔ Owner only.' : 'No owner configured yet — the first user to run /claimowner in a private chat with me becomes owner.');
        return;
      }
      const panel = await renderOwnerPanel();
      await say(chatId, panel.text, panel.keyboard);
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
    case 'gencode': case 'gen': {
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
    case 'broadcast': {
      if (!(await isOwner(store, from.id))) { await say(chatId, '⛔ Owner only.'); return; }
      if (!args.trim()) { await say(chatId, 'Usage: <code>/broadcast &lt;message&gt;</code>'); return; }
      await store.setState({ userId: from.id, chatId, action: 'broadcast', data: '', expiresAt: now() + 120 });
      await say(chatId, '📣 Broadcast ready. Send the exact message now (within 2 min) and it will be delivered to every user who has started the bot.');
      return;
    }
    case 'export': case 'backup': {
      if (!(await isOwner(store, from.id))) { await say(chatId, '⛔ Owner only.'); return; }
      const flash = await loadingFlash(chatId);
      const dump = await store.exportAll();
      const bytes = new TextEncoder().encode(JSON.stringify(dump, null, 2));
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
          name: 'Summon Premium',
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
        await say(chatId, 'Usage: <code>/setemoji &lt;key&gt; &lt;custom_emoji_id&gt;</code>\nKeys: crown, gem, cards, wallet, hammer, dice, gift, star.\nGet an id: forward a premium emoji from your own pack to a raw-data bot and copy custom_emoji_id. Your account must have Telegram Premium for the bot to display them.');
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
      await say(chatId, '✅ Bot command menu synced (33 commands).');
      return;
    }
    default:
      // Unknown command: gentle pointer (groups stay quiet to avoid spam).
      if (isPriv) await say(chatId, `Unknown command <code>/${esc(name)}</code> — try /help.`);
      return;
  }
}

