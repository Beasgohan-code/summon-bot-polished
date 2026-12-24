// Inline-button navigation: one message edited in place (nav:*, coll:*,
// shop:*, mkt:*, auc:*, spawn:*, prem:*, quest:*, card:*, trade:*, own:*).
import { api, InputFile } from 'sdk';
import { store, prepare, freshUser, showPanel, toast, say, sendTextSafe, badgeLine, now, isOwner } from './core.js';
import {
  ACHIEVEMENTS, PREMIUM_TIER_BY_KEY, RARITY_BY_KEY, formatCoins, premiumActive,
} from './game.js';
import {
  buyHint, buyShop, cancelAuction, claimDaily, claimQuest, markSpin, respondTrade,
  rollQuestDay, sellAllDuplicates, sellCard, setFavorite, syncAchievements, grantPremium,
} from './services.js';
import {
  HELP_HOME, HELP_TOPICS, backKeyboard, esc, helpKeyboard, homeKeyboard, homeText,
  premiumKeyboard, premiumText, profileText, questKeyboard, rarityFilterKeyboard,
  rarityLabel, shopKeyboard, walletKeyboard, walletText,
} from './ui.js';
import { getSupportUrl, getWebappUrl } from './config.js';
import { renderAuctionsPanel, renderCollectionPanel, renderMarketPanel, renderOwnerPanel, topText, doBuyListing, doPlaceBid } from './panels.js';
import { getBotUsername } from './core.js';

export async function handleCallback(callback, ctx) {
  const chat = callback.message?.chat;
  const from = callback.from;
  const chatId = chat?.id;
  const boot = await prepare(ctx.update, from, chat);
  if (!boot) return;
  const user = boot.user;
  const data = callback.data ?? '';
  const t = now();

  try {
    if (data.startsWith('nav:')) {
      if (!user) return;
      const page = data.slice(4);
      switch (page) {
        case 'home': {
          const fresh = (await freshUser(user)) ?? user;
          await showPanel(callback, chatId, homeText(fresh, chat.type === 'private'), homeKeyboard({
            lang: from?.language_code, botUsername: await getBotUsername(),
            privateChat: chat.type === 'private',
            supportUrl: await getSupportUrl(store), webappUrl: await getWebappUrl(store),
          }));
          break;
        }
        case 'wallet': {
          const fresh = (await freshUser(user)) ?? user;
          await showPanel(callback, chatId, walletText(fresh, t), walletKeyboard());
          break;
        }
        case 'daily': {
          const result = await claimDaily(store, user, t);
          if (result.status === 'ok') {
            const fresh = (await freshUser(user)) ?? user;
            await showPanel(callback, chatId, `📅 Daily claimed! <b>+${formatCoins(result.payout)}</b> 🪙 · streak ${result.streak}\n\n${walletText(fresh, t)}${await badgeLine(user)}`, walletKeyboard());
          } else {
            await toast(callback, 'Daily already claimed — come back soon.', true);
          }
          break;
        }
        case 'spin': {
          const fresh = (await freshUser(user)) ?? user;
          if (fresh.lastSpin > 0 && t - fresh.lastSpin < 24 * 60 * 60) {
            await toast(callback, '🎲 Spin already used today.', true);
            break;
          }
          let diceValue = 6;
          try {
            const dice = await api.sendDice({ chat_id: chatId, emoji: '🎲' });
            diceValue = dice.dice?.value ?? 6;
          } catch { diceValue = 1 + Math.floor(Math.random() * 6); }
          const result = await markSpin(store, fresh, diceValue, t);
          if (result.status === 'ok') {
            await showPanel(callback, chatId, `🎲 You rolled a <b>${diceValue}</b>${result.lucky ? ' — lucky six! 🍀' : ''}\n+<b>${formatCoins(result.reward)}</b> 🪙 · Balance ${formatCoins(result.balance)}`, walletKeyboard());
          }
          break;
        }
        case 'quests': {
          const rolled = rollQuestDay(user, t);
          await showPanel(callback, chatId, `<blockquote><b>🎯 Today's quests</b></blockquote>\n🎴 Catch — ${rolled.questCatch}/1\n💬 Messages — ${rolled.questMsgs}/15\nClaim rewards with the buttons.`, questKeyboard(rolled, t));
          break;
        }
        case 'badges': {
          const have = new Set(await store.achievementsOf(user.id));
          const lines = ACHIEVEMENTS.map(([key, label]) => `${have.has(key) ? '✅' : '▫️'} ${label}`);
          await showPanel(callback, chatId, `<blockquote><b>🏅 Badges</b> (${have.size}/${ACHIEVEMENTS.length})</blockquote>\n${lines.join('\n')}`, backKeyboard('nav:wallet'));
          break;
        }
        case 'collection': {
          const filter = user.hmode || 'all';
          const panel = await renderCollectionPanel(user, 0, filter);
          await showPanel(callback, chatId, panel.text, panel.keyboard);
          break;
        }
        case 'shop': {
          const fresh = (await freshUser(user)) ?? user;
          const premium = premiumActive(fresh.premiumUntil, t);
          await showPanel(callback, chatId, `<blockquote><b>🛍️ Shop</b></blockquote>Balance ${formatCoins(fresh.balance)}🪙${premium ? ' · 👑 premium −10%' : ''}\nPick a rarity — you'll receive a random character of it.`, shopKeyboard(premium));
          break;
        }
        case 'market': {
          const panel = await renderMarketPanel();
          await showPanel(callback, chatId, panel.text, panel.keyboard);
          break;
        }
        case 'auctions': {
          const panel = await renderAuctionsPanel();
          await showPanel(callback, chatId, panel.text, panel.keyboard);
          break;
        }
        case 'top':
          await showPanel(callback, chatId, await topText(), backKeyboard('nav:home'));
          break;
        case 'premium':
          await showPanel(callback, chatId, premiumText(), premiumKeyboard());
          break;
        case 'help':
          await showPanel(callback, chatId, HELP_HOME, helpKeyboard('home', from?.language_code));
          break;
        case 'profile': {
          const cards = await store.cardsByUser(user.id);
          const unique = new Set(cards.map((c) => c.characterId)).size;
          await showPanel(callback, chatId, profileText(user, cards.length, unique, t), backKeyboard('nav:home'));
          break;
        }
        case 'owner': {
          if (!(await isOwner(store, user.id))) { await toast(callback, '⛔ Owner only.', true); break; }
          const panel = await renderOwnerPanel();
          await showPanel(callback, chatId, panel.text, panel.keyboard);
          break;
        }
        default:
          await toast(callback, 'Coming soon 👀');
      }
      return;
    }

    if (data.startsWith('coll:')) {
      if (!user) return;
      const parts = data.split(':');
      if (parts[1] === 'filter') {
        await showPanel(callback, chatId, '🎛️ <b>Filter by rarity</b>', rarityFilterKeyboard(parts[2] ?? user.hmode ?? 'all'));
        return;
      }
      if (parts[1] === 'hmode') {
        const filter = parts[2] ?? 'all';
        await store.patchUser(user.id, { hmode: filter });
        const target = (await freshUser(user)) ?? user;
        const panel = await renderCollectionPanel(target, 0, filter);
        await showPanel(callback, chatId, panel.text, panel.keyboard);
        return;
      }
      if (parts[1] === 'noop') { await toast(callback, "You're already here."); return; }
      const pageNum = Number(parts[2] ?? '0') || 0;
      const filter = parts.slice(3).join(':') || 'all';
      const target = (await freshUser(user)) ?? user;
      const panel = await renderCollectionPanel(target, pageNum, filter);
      await showPanel(callback, chatId, panel.text, panel.keyboard);
      return;
    }

    if (data === 'spawn:hint') {
      if (!user || !chatId) return;
      const result = await buyHint(store, chatId, user, t);
      if (result.status === 'ok') {
        const plain = result.text.replace(/<[^>]+>/g, '');
        try {
          await api.sendMessage({
            chat_id: chatId, receiver_user_id: user.id,
            text: `${plain} · −${formatCoins(50)}🪙`, parse_mode: 'HTML',
          });
          await toast(callback, 'Hint sent to you 👀');
        } catch {
          await toast(callback, plain, true);
        }
      } else if (result.status === 'poor') {
        await toast(callback, 'Not enough coins for a hint (50🪙).', true);
      } else if (result.status === 'used') {
        await toast(callback, 'Hint already used for this spawn.', true);
      } else {
        await toast(callback, 'No character is alive right now.', true);
      }
      return;
    }

    if (data === 'spawn:check') {
      const spawn = chatId ? await store.getSpawn(chatId) : null;
      if (!spawn) { await toast(callback, 'Nothing alive right now. Chat to spawn one!', true); return; }
      const left = spawn.expiresAt - t;
      await toast(callback, left > 0 ? `A character is alive — ${left}s left!` : 'It just ran away…', left <= 0);
      return;
    }

    if (data.startsWith('shop:buy:')) {
      if (!user) return;
      const rarityKey = data.slice('shop:buy:'.length);
      const result = await buyShop(store, user, rarityKey, t);
      if (result.status === 'ok') {
        const fresh = (await freshUser(user)) ?? user;
        await syncAchievements(store, fresh, t);
        await showPanel(callback, chatId,
          `🛍️ You bought <b>${esc(result.character.name)}</b> ${result.character.art}\n${rarityLabel(result.character.rarity)} · −${formatCoins(result.price)}🪙 · Balance ${formatCoins(fresh.balance)}${await badgeLine(user)}`,
          shopKeyboard(premiumActive(fresh.premiumUntil, t)));
      } else if (result.status === 'poor') {
        await toast(callback, `Not enough coins — need ${formatCoins(result.price)}🪙.`, true);
      } else if (result.status === 'empty') {
        await toast(callback, 'No characters of that rarity yet.', true);
      } else {
        await toast(callback, "That rarity isn't sold.", true);
      }
      return;
    }

    if (data.startsWith('mkt:buy:')) {
      if (!user) return;
      await doBuyListing(callback, chatId, user, Number(data.slice('mkt:buy:'.length)));
      return;
    }
    if (data.startsWith('auc:bid:')) {
      if (!user) return;
      const [, , idRaw, amountRaw] = data.split(':');
      await doPlaceBid(callback, chatId, user, Number(idRaw), Number(amountRaw));
      return;
    }
    if (data.startsWith('auc:custom:')) {
      if (!user || !chatId) return;
      const auctionId = Number(data.slice('auc:custom:'.length));
      await store.setState({
        userId: user.id, chatId, action: 'auction_bid',
        data: String(auctionId), expiresAt: t + 10 * 60,
      });
      await toast(callback, '✏️ Send your bid amount now (e.g. 25k).', true);
      return;
    }
    if (data.startsWith('auc:cancel:')) {
      if (!user) return;
      const res = await cancelAuction(store, user.id, Number(data.slice('auc:cancel:'.length)));
      await toast(callback, res === 'ok' ? 'Auction cancelled.' : `Can't cancel (${res}).`, res !== 'ok');
      return;
    }
    if (data.startsWith('prem:buy:')) {
      const tier = PREMIUM_TIER_BY_KEY[data.slice('prem:buy:'.length)];
      if (!tier || !user) { await toast(callback, 'Unknown tier.', true); return; }
      try {
        await api.sendInvoice({
          chat_id: chatId,
          title: `${tier.emoji} Summon Premium — ${tier.label}`,
          description: `${tier.perks}. Valid ${tier.days} days.`,
          payload: `premium:${tier.key}:${user.id}`,
          currency: 'XTR',
          prices: [{ label: `${tier.label} (${tier.days} days)`, amount: tier.stars }],
        });
        await toast(callback, `Opening ${tier.label} checkout…`);
      } catch {
        await toast(callback, 'Stars checkout unavailable right now.', true);
      }
      return;
    }
    if (data.startsWith('quest:')) {
      if (!user) return;
      const key = data.slice('quest:'.length);
      if (key !== 'catch' && key !== 'msgs' && key !== 'daily') { await toast(callback, 'Unknown quest.', true); return; }
      const result = await claimQuest(store, user, key, t);
      if (result.status === 'ok') {
        const fresh = (await freshUser(user)) ?? user;
        await showPanel(callback, chatId, `🎯 Quest claimed! <b>+${formatCoins(result.reward)}🪙</b>\n\n${walletText(fresh, t)}`, walletKeyboard());
      } else if (result.status === 'unfinished') {
        await toast(callback, `Not finished yet (${result.progress}/${result.goal}).`, true);
      } else {
        await toast(callback, 'Quest reward already claimed today.', true);
      }
      return;
    }
    if (data.startsWith('help:')) {
      const topic = data.slice('help:'.length);
      if (topic === 'home') await showPanel(callback, chatId, HELP_HOME, helpKeyboard('home', from?.language_code));
      else if (HELP_TOPICS[topic]) await showPanel(callback, chatId, HELP_TOPICS[topic], helpKeyboard(topic, from?.language_code));
      await toast(callback, 'Help');
      return;
    }
    if (data.startsWith('card:')) {
      if (!user || !chatId) return;
      const m = /^card:(fav|sell|gift):(\d+)$/.exec(data);
      if (!m) return;
      const action = m[1];
      const cardId = Number(m[2]);
      if (action === 'fav') {
        const fresh = (await freshUser(user)) ?? user;
        const next = fresh.favCardId === cardId ? null : cardId;
        const result = await setFavorite(store, fresh, next);
        await toast(callback, result.status === 'ok' ? (next ? '❤️ Favourite set!' : 'Favourite cleared.') : "That card isn't yours.", result.status !== 'ok');
        return;
      }
      if (action === 'sell') {
        const result = await sellCard(store, user, cardId);
        await toast(callback, result.status === 'ok' ? `Sold for +${formatCoins(result.amount)}🪙` : `Can't sell (${result.status}).`, result.status !== 'ok');
        return;
      }
      await store.setState({
        userId: user.id, chatId, action: `gift:${cardId}`, data: '', expiresAt: t + 120,
      });
      await toast(callback, '🎁 Now send the receiver: @username or numeric id (within 2 min).', true);
      return;
    }
    if (data.startsWith('trade:')) {
      if (!user) return;
      const m = /^trade:(accept|reject):(\d+)$/.exec(data);
      if (!m) return;
      const accept = m[1] === 'accept';
      const result = await respondTrade(store, Number(m[2]), user.id, accept, t);
      if (result.status === 'ok') {
        await toast(callback, accept ? 'Trade accepted 🔁' : 'Trade rejected.', true);
      } else {
        await toast(callback, `Can't respond (${result.status}).`, true);
      }
      return;
    }
    if (data === 'sellall:confirm') {
      if (!user || !chatId) return;
      await store.deleteState(user.id, chatId);
      const { count, total } = await sellAllDuplicates(store, user);
      await toast(callback, count ? `Sold ${count} duplicates · +${formatCoins(total)}🪙` : 'No duplicates to sell.', count === 0);
      return;
    }
    if (data.startsWith('own:')) {
      if (!user || !chatId) return;
      if (!(await isOwner(store, user.id))) { await toast(callback, '⛔ Owner only.', true); return; }
      if (data === 'own:refresh') {
        const panel = await renderOwnerPanel();
        await showPanel(callback, chatId, panel.text, panel.keyboard);
        return;
      }
      if (data === 'own:export') {
        const dump = await store.exportAll();
        const bytes = new TextEncoder().encode(JSON.stringify(dump, null, 2));
        await api.sendDocument({
          chat_id: chatId,
          document: new InputFile(bytes, `summon-backup-${new Date().toISOString().slice(0, 10)}.json`),
          caption: '💾 Summon Bot data export (owner only).',
        }).catch(() => undefined);
        await toast(callback, 'Export sent 💾');
        return;
      }
    }
    await toast(callback, 'Done.');
  } catch (err) {
    console.error('[summon] callback failed:', err?.message ?? err);
    await toast(callback, '⚠️ Something went wrong — try again.', true);
  }
}
