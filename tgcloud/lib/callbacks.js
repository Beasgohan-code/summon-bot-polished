// Inline-button navigation: one message edited in place (nav:*, coll:*,
// shop:*, mkt:*, auc:*, spawn:*, prem:*, quest:*, card:*, trade:*, own:*).
import { api, InputFile } from 'sdk';
import { store, prepare, freshUser, showPanel, toast, sendRich, sendTextSafe, badgeLine, badgeRich, now, isOwner, editPanel, getUserLang, setUserLang } from './core.js';
import { EXCHANGE_MIN_STARS, EXCHANGE_RATE, REFERRAL_COINS, REFERRAL_STARS, HINT_PRICE, MAGNET_BONUS, MARKET_ITEMS, PREMIUM_TIER_BY_KEY, PREMIUM_TIERS, formatCoins, normalizeName, premiumActive } from './game.js';
import { GRANT_DURATIONS, giftCard, referralCount, unpinCharacter, addStars, bioBonusClaimed, buyHint, buyItem, buyShop, cancelAuction, claimDaily, claimQuest, consumeItem, exchangeStars, getStars, grantItem, ownedUses, respondTrade, rollQuestDay, sellAllDuplicates, sellCard, setFavorite, setsProgress, syncAchievements } from './services.js';
import { referralKeyboard, referralRich, giftCancelledRich, uploadStepRich, uploadCancelKeyboard, languagePickerRich, languagePickerKeyboard, languageSetRich } from './ui.js';
import { LANGUAGES } from './i18n.js';
import { hostsForKind, hostKeys, uploadToHost } from './hosts.js';
import {
  HELP_TOPICS, achievementsRich, backKeyboard, checkspawnRich, esc, helpKeyboard,
  helpRich, homeKeyboard, homeRich, premiumKeyboard, premiumRich, profileRich, questKeyboard,
  questsRich, rarityFilterKeyboard, rarityLabel, shopKeyboard, spawnKeyboard,
  tourKeyboard, tourRich, walletKeyboard, walletRich,
} from './ui.js';
import { shopRich } from './ui_rich.js';
import { helpCaption, helpMenuKeyboard, helpModuleCaption, helpModuleKeyboard } from './ui.js';
import { staffChangeCancelledRich, staffChangeDoneRich, collectionResetDoneRich, collectionResetCancelledRich, walletCardKeyboard, bioAlreadyRich, bioPromptRich, favoriteResultRich, settingPromptRich, settingsKeyboard, settingsRich, duplicateSaleRich, tradeCancelledRich } from './ui.js';
import { SETTING_BY_KEY, readSettings } from './settings.js';
import { bulletList, cardHeading, mdEscape, note, quote } from './rich.js';
import { getSupportUrl, getWebappUrl } from './config.js';
import { renderPinnedPanel, renderAuctionsPanel, renderCollectionPanel, renderGearPanel, renderInventoryPanel, renderLeaderboardPanel, renderMarketPanel, renderOwnerPanel, renderSetsPanel, renderSipsPanel, deleteRarityCharacters, performXfer, performSpin, doBuyListing, doPlaceBid } from './panels.js';
import { getBotUsername, hasPerm, audit } from './core.js';
import { characterDeletedRich, deletionCancelledRich, premiumRevokedRich, characterUpdatedRich, updateCancelledRich, updatePromptRich, bulkUpdateDoneRich, bulkUpdateCancelledRich } from './ui.js';
import { FIELD_TITLES, applyFieldUpdate, parseRarityInput } from './charUpdate.js';
import { adjustPromptRich, adjustDoneRich, adjustCancelledRich, deletingRich, applyingUpdateRich, applyingBulkRich, grantStepRich, grantCancelledRich, uploadCancelledRich, uploadDoneRich, uploadFailedRich, sudoPowersKeyboard, sudoClosedRich, staffChangeFailedRich, editCollectorPowersRich } from './ui.js';
import {
  handleAiControlCallback, handleWaifuCallback,
} from './waifuCommands.js';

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
    if (data.startsWith('aictrl:')) {
      if (!user || !chatId) return;
      if (await handleAiControlCallback(callback, chatId, user, data)) return;
    }
    if (data.startsWith('prefix:') || data.startsWith('post:')) {
      if (!user) return;
      if (await handleWaifuCallback(callback, chatId, user, data)) return;
    }

    if (data.startsWith('nav:')) {
      if (!user) return;
      const page = data.slice(4);
      switch (page) {
        case 'home': {
          const fresh = (await freshUser(user)) ?? user;
          await showPanel(callback, chatId, homeRich(fresh, chat.type === 'private'), homeKeyboard({
            lang: from?.language_code, botUsername: await getBotUsername(),
            privateChat: chat.type === 'private',
            supportUrl: await getSupportUrl(store), webappUrl: await getWebappUrl(store),
          }));
          break;
        }
        case 'wallet': {
          const fresh = (await freshUser(user)) ?? user;
          await showPanel(callback, chatId, walletRich(fresh, t, await getStars(store, user.id)), walletCardKeyboard());
          break;
        }
        case 'daily': {
          const result = await claimDaily(store, user, t);
          if (result.status === 'ok') {
            let extra = '';
            if (result.freezeUsed) extra += '\n❄️ <b>Streak freeze used!</b> Your streak was saved.';
            if ((await ownedUses(store, user.id, 'magnet', t).catch(() => 0)) > 0
              && (await consumeItem(store, user.id, 'magnet', t).catch(() => 0)) > 0) {
              const withMagnet = (await store.getUser(user.id)) ?? user;
              await store.patchUser(user.id, { balance: withMagnet.balance + MAGNET_BONUS });
              extra += `\n🧲 Magnet bonus: +${formatCoins(MAGNET_BONUS)}🪙`;
            }
            if (Math.random() < 0.10) {
              const dropKeys = ['magnet', 'lucky', 'xp', 'sshield', 'bshield', 'skip', 'freeze'];
              const dropKey = dropKeys[Math.floor(Math.random() * dropKeys.length)];
              if (await grantItem(store, user.id, dropKey, t).catch(() => false)) {
                const dropItem = MARKET_ITEMS.find((m) => m.key === dropKey);
                extra += `\n🎁 Daily surprise: you found a <b>${dropItem ? esc(dropItem.name) : dropKey}</b>! Check /inv`;
              }
            }
            const fresh = (await freshUser(user)) ?? user;
            await showPanel(callback, chatId, [
              cardHeading('Daily claimed', '📅'),
              `> **+${formatCoins(result.payout)}🪙** · streak ${result.streak}${extra}`,
              '',
              walletRich(fresh, t, await getStars(store, user.id)),
              ...(await badgeRich(user)),
            ].join('\n'), walletKeyboard());
          } else {
            await toast(callback, 'Daily already claimed — come back soon.', true);
          }
          break;
        }
        case 'spin': {
          const result = await performSpin(user);
          if (result.wait) { await toast(callback, '🎲 Spin already used today.', true); break; }
          await showPanel(callback, chatId, result.text, walletKeyboard());
          break;
        }
        case 'quests': {
          const rolled = rollQuestDay(user, t);
          await showPanel(callback, chatId, questsRich(rolled), questKeyboard(rolled, t));
          break;
        }
        case 'badges': {
          const have = new Set(await store.achievementsOf(user.id));
          await showPanel(callback, chatId, achievementsRich(have), backKeyboard('nav:wallet'));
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
          const available = new Set((await store.listCharacters()).map((c) => c.rarity));
          await showPanel(callback, chatId, shopRich({ balance: fresh.balance, premium, rarities: [...available] }), shopKeyboard(premium, available));
          break;
        }
        case 'market': {
          const panel = await renderGearPanel(user);
          await showPanel(callback, chatId, panel.text, panel.keyboard);
          break;
        }
        case 'plist': {
          const panel = await renderMarketPanel();
          await showPanel(callback, chatId, panel.text, panel.keyboard);
          break;
        }
        case 'auctions': {
          const panel = await renderAuctionsPanel();
          await showPanel(callback, chatId, panel.text, panel.keyboard);
          break;
        }
        case 'top': {
          const panel = await renderLeaderboardPanel('cards', user?.id ?? null);
          await showPanel(callback, chatId, panel.text, panel.keyboard);
          break;
        }
        case 'premium':
          await showPanel(callback, chatId, premiumRich(), premiumKeyboard());
          break;
        case 'help':
          await showPanel(callback, chatId, helpCaption('Summon Bot'), helpMenuKeyboard());
          break;
        case 'profile': {
          const cards = await store.cardsByUser(user.id);
          const unique = new Set(cards.map((c) => c.characterId)).size;
          await showPanel(callback, chatId, profileRich(user, cards.length, unique, t), backKeyboard('nav:home'));
          break;
        }
        case 'games': {
          const webappUrl = await getWebappUrl(store).catch(() => '');
          const rows = [];
          if (webappUrl) rows.push([{ text: '✨ Open Mini App — 🎮 Games', web_app: { url: webappUrl } }]);
          rows.push([{ text: '🧠 Quiz Rush · 🃏 Memory · 🎰 Reel referrals', callback_data: 'nav:home' }]);
          rows.push([{ text: '🏠 Home', callback_data: 'nav:home' }]);
          await showPanel(callback, chatId,
            [
              cardHeading('Games & rewards', '🎮'),
              bulletList([
                '🧠 **Quiz Rush** — streak payouts up to 400🪙',
                '🃏 **Memory Match** — clear the board, +300🪙 perfect bonus',
                '🎰 **Lucky Reel** — triple 🔮 pays 7,777🪙',
                '📅 **Daily calendar** — 7-day ladder to 10,000🪙',
                '🏆 **Achievement coins** · ⭐ **Collector level milestones**',
              ]),
              note('All payouts are verified server-side. Games share a 12,000🪙 daily cap.'),
            ].join('\n'),
            { inline_keyboard: rows });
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

    if (data.startsWith('cfg:')) {
      if (!user || !chatId) return;
      if (!(await isOwner(store, user.id))) { await toast(callback, '⛔ Owner only.', true); return; }
      const setting = SETTING_BY_KEY[data.slice('cfg:'.length)];
      if (!setting) { await toast(callback, 'Unknown setting.', true); return; }
      await store.setState({ userId: user.id, chatId, action: `cfg:${setting.key}`, data: '', expiresAt: now() + 180 });
      await showPanel(callback, chatId, settingPromptRich(setting), undefined);
      await toast(callback, `Send the new ${setting.label.toLowerCase()}.`);
      return;
    }
    if (data.startsWith('fav:')) {
      if (!user) return;
      const [, action, idRaw] = data.split(':');
      if (action === 'no') {
        await showPanel(callback, chatId, favoriteResultRich('unchanged'), undefined);
        await toast(callback, 'Action canceled.');
        return;
      }
      const cardId = Number.parseInt(idRaw ?? '', 10);
      const result = Number.isInteger(cardId) ? await setFavorite(store, user, cardId) : { status: 'not_owned' };
      if (result.status !== 'ok') { await toast(callback, "That card isn't yours.", true); return; }
      const card = await store.getCard(cardId);
      const character = card ? await store.getCharacter(card.characterId) : null;
      await showPanel(callback, chatId, favoriteResultRich('updated', character?.name ?? 'Unknown'), undefined);
      await toast(callback, 'Character added to favorites.');
      return;
    }
    if (data.startsWith('sets:')) {
      const [, viewRaw, pageRaw] = data.split(':');
      const view = ['progress', 'completed', 'all'].includes(viewRaw) ? viewRaw : 'progress';
      const page = Number.parseInt(pageRaw ?? '0', 10) || 0;
      if (!user) return;
      const progress = await setsProgress(store, user.id);
      const panel = renderSetsPanel(progress, view, page);
      await showPanel(callback, chatId, panel.text, panel.keyboard);
      return;
    }
    if (data.startsWith('lb:')) {
      const tab = data.slice('lb:'.length);
      if (!user) return;
      const panel = await renderLeaderboardPanel(tab, user.id);
      await showPanel(callback, chatId, panel.text, panel.keyboard);
      return;
    }
    if (data.startsWith('coll:')) {
      if (!user) return;
      const parts = data.split(':');
      if (parts[1] === 'filter') {
        await showPanel(callback, chatId, '#### 🎛️ Filter by rarity\n> Pick the rarities you want to see in your album.', rarityFilterKeyboard(parts[2] ?? user.hmode ?? 'all'));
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
            text: `${plain} · −${formatCoins(HINT_PRICE)}🪙`, parse_mode: 'HTML',
          });
          await toast(callback, 'Hint sent to you 👀');
        } catch {
          await toast(callback, plain, true);
        }
      } else if (result.status === 'poor') {
        await toast(callback, `Not enough coins for a hint (${formatCoins(HINT_PRICE)}🪙).`, true);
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

    if (data === 'spawn:refresh') {
      if (!user || !chatId) return;
      const msNow = Date.now();
      const last = Number((await store.metaGet(`spawnrefresh:${user.id}`).catch(() => null)) ?? '0') || 0;
      if (last > 0 && msNow - last < 5000) { await toast(callback, '⏳ Refreshing too fast — wait a few seconds.'); return; }
      await store.metaSet(`spawnrefresh:${user.id}`, String(msNow)).catch(() => undefined);
      const spawn = await store.getSpawn(chatId).catch(() => null);
      const left = spawn ? spawn.expiresAt - t : 0;
      const alive = Boolean(spawn && left > 0);
      const grp = chat.type && chat.type !== 'private' ? await store.getGroup(chatId).catch(() => null) : null;
      const kbRows = alive
        ? [...spawnKeyboard(spawn.hintUsed).inline_keyboard, [{ text: '🔄 Refresh', callback_data: 'spawn:refresh' }]]
        : [[{ text: '🔄 Refresh', callback_data: 'spawn:refresh' }]];
      await sendRich(chatId, checkspawnRich({
        spawn: alive ? spawn : null, left: Math.max(0, left), group: grp, hintUsed: spawn?.hintUsed ?? false,
      }), { inline_keyboard: kbRows }).catch(() => undefined);
      await toast(callback, alive ? `🎴 Alive — ${left}s left!` : 'Nothing alive right now. Chat to spawn one!');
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
          title: `${tier.emoji} Summon Bot Premium — ${tier.label}`,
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
        await showPanel(callback, chatId, `#### 🎯 Quest claimed\n> **+${formatCoins(result.reward)}🪙**\n\n${walletRich(fresh, t, await getStars(store, user.id))}`, walletKeyboard());
      } else if (result.status === 'unfinished') {
        await toast(callback, `Not finished yet (${result.progress}/${result.goal}).`, true);
      } else {
        await toast(callback, 'Quest reward already claimed today.', true);
      }
      return;
    }
    if (data.startsWith('help:')) {
      const topic = data.slice('help:'.length);
      if (topic === 'home') await showPanel(callback, chatId, helpCaption('Summon Bot'), helpMenuKeyboard());
      else if (HELP_TOPICS[topic]) await showPanel(callback, chatId, helpRich(topic), helpKeyboard(topic, from?.language_code));
      await toast(callback, 'Help');
      return;
    }
    if (data.startsWith('waifuhelp:')) {
      const body = helpModuleCaption(data.slice('waifuhelp:'.length));
      if (body) await showPanel(callback, chatId, body, helpModuleKeyboard());
      await toast(callback, 'Help');
      return;
    }
    if (data.startsWith('whohaveit_')) {
      if (!user || !chatId) return;
      const characterId = Number(data.slice('whohaveit_'.length));
      const character = await store.getCharacter(characterId).catch(() => null);
      if (!character) { await toast(callback, 'Character not found.', true); return; }
      const owners = await store.cardOwners(characterId, 10).catch(() => []);
      if (!owners.length) {
        await toast(callback, 'No one owns this character yet!', true);
        return;
      }
      const lines = owners.map((owner, i) => (
        `${i + 1}. <a href="tg://user?id=${owner.userId}">${esc(owner.firstName)}</a> · x${owner.copies}`
      ));
      const panel = ['#### 🏆 Collector owners', `<blockquote>${lines.join('\n')}</blockquote>`, `<i>Showing up to ${owners.length} collectors for this character.</i>`].join('\n');
      await editPanel(callback, chatId, panel);
      await toast(callback, `${owners.length} collector(s) found.`);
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
        if (result.status === 'ok') {
          await toast(callback, `Sold spare for +${formatCoins(result.amount)}🪙 · ${result.copiesLeft} left`);
        } else if (result.status === 'last_copy') {
          await toast(callback, 'Last copy protected — sell spares only, or trade uniques via /marketlist.', true);
        } else if (result.status === 'locked') {
          await toast(callback, 'That card is locked (listed / auctioned).', true);
        } else {
          await toast(callback, `Can't sell (${result.status}).`, true);
        }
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
        if (!accept) await showPanel(callback, chatId, tradeCancelledRich(), undefined);
        await toast(callback, accept ? 'Trade accepted 🔁' : 'Trade rejected.', true);
      } else {
        await toast(callback, `Can't respond (${result.status}).`, true);
      }
      return;
    }
    if (data.startsWith('tour:')) {
      if (!user) return;
      if (data === 'tour:close') {
        await showPanel(callback, chatId, '#### 🎓 Tour finished\n> Chat in a group to spawn characters, then `/collection` shows your album. Good hunting!', backKeyboard('nav:home'));
        return;
      }
      const idx = Number(data.slice('tour:step:'.length));
      if (Number.isInteger(idx)) await showPanel(callback, chatId, tourRich(idx), tourKeyboard(idx));
      return;
    }
    if (data.startsWith('mkt:gear:')) {
      if (!user) return;
      const key = data.slice('mkt:gear:'.length);
      const item = MARKET_ITEMS.find((m) => m.key === key);
      if (!item) { await toast(callback, 'Unknown item.', true); return; }
      const result = await buyItem(store, user, key, t);
      if (result.status === 'ok') await toast(callback, `Bought ${item.name} · −${formatCoins(result.cost)}🪙`);
      else if (result.status === 'cap') await toast(callback, `Inventory full for ${item.name} — use it up first.`, true);
      else if (result.status === 'poor') await toast(callback, 'Not enough coins.', true);
      else await toast(callback, 'Could not buy that item.', true);
      const panel = await renderGearPanel((await freshUser(user)) ?? user);
      await showPanel(callback, chatId, panel.text, panel.keyboard);
      return;
    }
    if (data === 'mkt:inv') {
      if (!user) return;
      const panel = await renderInventoryPanel((await freshUser(user)) ?? user);
      await showPanel(callback, chatId, panel.text, panel.keyboard);
      return;
    }
    if (data === 'mkt:back') {
      if (!user) return;
      const panel = await renderGearPanel((await freshUser(user)) ?? user);
      await showPanel(callback, chatId, panel.text, panel.keyboard);
      return;
    }
    if (data === 'wallet:exchange') {
      if (!user) return;
      const stars = await getStars(store, user.id);
      await showPanel(callback, chatId, [
        cardHeading('Stars wallet', '💱'),
        bulletList([
          `⭐ Balance — **${stars}**`,
          `💱 1⭐ = ${formatCoins(EXCHANGE_RATE)}🪙 · minimum ${EXCHANGE_MIN_STARS}⭐`,
          `Tap below for a quick ${EXCHANGE_MIN_STARS}⭐ exchange, or use \`/exchange <stars>\`.`,
        ]),
      ].join('\n'), {
        inline_keyboard: [
          [{ text: `💱 Exchange ${EXCHANGE_MIN_STARS}⭐`, callback_data: 'wallet:doexchange', style: 'success' }],
          [{ text: '💰 Wallet', callback_data: 'nav:wallet' }],
        ],
      });
      return;
    }
    if (data === 'wallet:doexchange') {
      if (!user) return;
      const result = await exchangeStars(store, user, EXCHANGE_MIN_STARS);
      if (result.status === 'ok') await toast(callback, `Exchanged ${EXCHANGE_MIN_STARS}⭐ · +${formatCoins(result.coins)}🪙`);
      else if (result.status === 'poor') await toast(callback, `Not enough stars (min ${EXCHANGE_MIN_STARS}⭐). Earn via /referrals and /bio.`, true);
      else await toast(callback, 'Exchange failed.', true);
      const fresh = (await freshUser(user)) ?? user;
      await showPanel(callback, chatId, walletRich(fresh, t, await getStars(store, user.id)), walletCardKeyboard());
      return;
    }
    if (data === 'wallet:bio') {
      if (!user) return;
      const done = await bioBonusClaimed(store, user.id);
      const handle = (await getBotUsername()) ?? 'this bot';
      // Fiona's bio cards: the claimed-already card (✅) and the prompt (💫).
      const card = done ? bioAlreadyRich(handle) : bioPromptRich(handle);
      await showPanel(callback, chatId, card, backKeyboard('nav:wallet'));
      return;
    }
    if (data.startsWith('adj:k:')) {
      if (!user) return;
      if (!(await isOwner(store, user.id))) { await toast(callback, '⛔ Owner only.', true); return; }
      const kind = data.slice('adj:k:'.length);
      if (kind !== 'c' && kind !== 'b') { await toast(callback, 'Unknown balance.', true); return; }
      await store.setState({ userId: user.id, chatId, action: `adj:target:${kind}`, data: '', expiresAt: now() + 120 });
      await showPanel(callback, chatId, adjustPromptRich('target', kind), { inline_keyboard: [[{ text: '✖ Cancel', callback_data: 'adj:x' }]] });
      return;
    }
    if (data === 'adj:ok') {
      if (!user) return;
      if (!(await isOwner(store, user.id))) { await toast(callback, '⛔ Owner only.', true); return; }
      const state = await store.getState(user.id, chatId);
      const m = /^adj:confirm:(c|b):(\d+):(-?\d+)$/.exec(state?.action ?? '');
      if (!m || state.expiresAt <= now()) { await toast(callback, 'This adjustment expired. Start again with /adjust.', true); return; }
      const [, kind, idRaw, amtRaw] = m;
      const amount = Number(amtRaw);
      const target = await store.getUser(Number(idRaw));
      await store.deleteState(user.id, chatId).catch(() => undefined);
      if (!target) { await toast(callback, 'User not found.', true); return; }
      let shown;
      if (kind === 'c') {
        const next = Math.max(0, target.balance + amount);
        await store.patchUser(target.id, { balance: next });
        shown = formatCoins(next);
      } else {
        const before = await getStars(store, target.id);
        const after = Math.max(0, before + amount);
        await addStars(store, target.id, after - before);
        shown = `${after}⭐`;
      }
      await audit('Balance adjusted', `${kind} ${amount} → ${target.id} by ${user.id}`);
      await showPanel(callback, chatId, adjustDoneRich({ kind, targetName: target.firstName || String(target.id), amount, newBalance: shown }), undefined);
      await toast(callback, 'Applied.');
      return;
    }
    if (data === 'adj:x') {
      if (!user) return;
      await store.deleteState(user.id, chatId).catch(() => undefined);
      await showPanel(callback, chatId, adjustCancelledRich(), undefined);
      return;
    }
    if (data === 'lang:open') {
      if (!user) return;
      const current = await getUserLang(user.id);
      await showPanel(callback, chatId, languagePickerRich(current ?? 'en', LANGUAGES), languagePickerKeyboard(current ?? 'en', LANGUAGES));
      return;
    }
    if (data.startsWith('lang:set:')) {
      if (!user) return;
      const code = data.slice('lang:set:'.length);
      const picked = LANGUAGES.find((l) => l.code === code);
      if (!picked) { await toast(callback, 'Unknown language.', true); return; }
      await setUserLang(user.id, picked.code);
      await showPanel(callback, chatId, languageSetRich(picked.name), undefined);
      return;
    }
    if (data.startsWith('up:host:')) {
      if (!user) return;
      if (!(await hasPerm(user.id, 'chars', chatId))) { await toast(callback, '⛔ No permission.', true); return; }
      const state = await store.getState(user.id, chatId);
      if (state?.action !== 'up:host' || state.expiresAt <= now()) { await toast(callback, 'This upload expired. Run /gupload again.', true); return; }
      const host = data.slice('up:host:'.length);
      const draft = JSON.parse(state.data);
      const offers = hostsForKind(draft.mediaKind, await hostKeys(store));
      if (!offers.includes(host)) { await toast(callback, 'That host is not available for this file.', true); return; }
      draft.host = host;
      const action = draft.name ? 'up:series' : 'up:name';
      await store.setState({ userId: user.id, chatId, action, data: JSON.stringify(draft), expiresAt: now() + 300 });
      const prompt = draft.name ? 'Send the series, or `-` to leave it blank.' : 'Send the character name.';
      await showPanel(callback, chatId, uploadStepRich(draft.name ? 2 : 1, prompt), uploadCancelKeyboard());
      return;
    }
    if (data === 'up:x') {
      if (!user) return;
      await store.deleteState(user.id, chatId).catch(() => undefined);
      await showPanel(callback, chatId, uploadCancelledRich(), undefined);
      return;
    }
    if (data === 'up:ok') {
      if (!user) return;
      if (!(await hasPerm(user.id, 'chars', chatId))) { await toast(callback, '⛔ No permission.', true); return; }
      const state = await store.getState(user.id, chatId);
      if (state?.action !== 'up:review' || state.expiresAt <= now()) { await toast(callback, 'This upload expired. Run /addchar again.', true); return; }
      const draft = JSON.parse(state.data);
      await store.deleteState(user.id, chatId).catch(() => undefined);
      if (await store.getCharacterByKey(normalizeName(draft.name))) { await showPanel(callback, chatId, uploadFailedRich('A character with that name already exists.'), undefined); return; }
      let photo = draft.photo;
      if (draft.host && draft.host !== 'telegram') {
        try {
          const hosted = await uploadToHost(draft.host, { fileId: draft.source, kind: draft.mediaKind ?? 'photo', store });
          photo = hosted.url;
        } catch (err) {
          await showPanel(callback, chatId, uploadFailedRich(`Could not host the file: ${String(err?.message ?? err).slice(0, 200)}`), undefined);
          return;
        }
      }
      try {
        const character = await store.addCharacter({ name: draft.name, nameKey: normalizeName(draft.name), series: draft.series ?? '', rarity: draft.rarity, photo, catchCount: 0, art: '✨' });
        await audit('Character added', `${character.name} · ${character.rarity} · by ${user.id}`);
        await showPanel(callback, chatId, uploadDoneRich({ id: character.id, name: character.name, series: character.series, rarity: rarityLabel(character.rarity) }), undefined);
      } catch {
        await showPanel(callback, chatId, uploadFailedRich('Could not save the character. Try again shortly.'), undefined);
      }
      return;
    }
    if (data.startsWith('sc:')) {
      if (!user) return;
      if (!(await isOwner(store, user.id))) { await toast(callback, '⛔ Owner only.', true); return; }
      if (data === 'sc:x') { await showPanel(callback, chatId, staffChangeCancelledRich(), undefined); return; }
      const [, kind, idRaw, code = ''] = data.split(':');
      const targetId = Number(idRaw);
      if (!['add', 'rm'].includes(kind) || !Number.isInteger(targetId) || !/^[msce]*$/.test(code)) {
        await toast(callback, 'Unknown staff change.', true);
        return;
      }
      try {
        const target = await store.getUser(targetId);
        const name = target?.firstName || String(targetId);
        if (kind === 'rm') {
          await store.deleteSudo(targetId);
          await audit('Sudo removed', `${targetId} by ${user.id}`);
          await showPanel(callback, chatId, staffChangeDoneRich('remove', name), undefined);
          return;
        }
        const sudo = { userId: targetId, moderate: code.includes('m'), spawn: code.includes('s'), chars: code.includes('c'), economy: code.includes('e') };
        await store.putSudo(sudo);
        await audit('Sudo saved', `${targetId} ${code} by ${user.id}`);
        const flags = [sudo.moderate && 'moderate', sudo.spawn && 'spawn', sudo.chars && 'chars', sudo.economy && 'economy'].filter(Boolean);
        await showPanel(callback, chatId, staffChangeDoneRich('add', name, flags), undefined);
      } catch {
        await showPanel(callback, chatId, staffChangeFailedRich(), undefined);
      }
      return;
    }
    if (data.startsWith('spw:')) {
      if (!user) return;
      if (!(await isOwner(store, user.id))) { await toast(callback, '⛔ Owner only.', true); return; }
      if (data === 'spw:done') { await showPanel(callback, chatId, sudoClosedRich(), undefined); return; }
      const [, idRaw, key] = data.split(':');
      const targetId = Number(idRaw);
      if (!['moderate', 'spawn', 'chars', 'economy'].includes(key) || !Number.isInteger(targetId)) { await toast(callback, 'Unknown power.', true); return; }
      const sudo = await store.getSudo(targetId);
      if (!sudo) { await showPanel(callback, chatId, staffChangeFailedRich(), undefined); return; }
      try {
        const next = { ...sudo, [key]: !sudo[key] };
        await store.putSudo(next);
        await audit('Sudo powers', `${targetId} ${key} -> ${next[key]} by ${user.id}`);
        const target = await store.getUser(targetId);
        await showPanel(callback, chatId, editCollectorPowersRich(target?.firstName || String(targetId), next), sudoPowersKeyboard(targetId, next));
      } catch {
        await showPanel(callback, chatId, staffChangeFailedRich(), undefined);
      }
      return;
    }
    if (data.startsWith('gp:')) {
      if (!user) return;
      if (!(await isOwner(store, user.id))) { await toast(callback, '⛔ Owner only.', true); return; }
      if (data === 'gp:x') {
        await store.deleteState(user.id, chatId).catch(() => undefined);
        await showPanel(callback, chatId, grantCancelledRich(), undefined);
        return;
      }
      if (data.startsWith('gp:d:')) {
        const durKey = data.slice('gp:d:'.length);
        if (!GRANT_DURATIONS[durKey]) { await toast(callback, 'Unknown duration.', true); return; }
        await store.setState({ userId: user.id, chatId, action: 'gp:tier', data: durKey, expiresAt: now() + 120 });
        const tierRow = PREMIUM_TIERS.map((t) => ({ text: `${t.emoji} ${t.label}`, callback_data: `gp:t:${t.key}` }));
        await showPanel(callback, chatId, grantStepRich(2, "Which tier? (kept if they're already on a higher one)"),
          { inline_keyboard: [tierRow, [{ text: '✖ Cancel', callback_data: 'gp:x' }]] });
        return;
      }
      if (data.startsWith('gp:t:')) {
        const tierKey = data.slice('gp:t:'.length);
        const state = await store.getState(user.id, chatId);
        if (state?.action !== 'gp:tier' || state.expiresAt <= now() || !PREMIUM_TIER_BY_KEY[tierKey]) { await toast(callback, 'Flow expired — start again with /grantpremium.', true); return; }
        await store.setState({ userId: user.id, chatId, action: 'gp:target', data: `${state.data}|${tierKey}`, expiresAt: now() + 120 });
        await showPanel(callback, chatId, grantStepRich(3, 'Send the user ID or @username to grant premium to, or tap Cancel.'),
          { inline_keyboard: [[{ text: '✖ Cancel', callback_data: 'gp:x' }]] });
        return;
      }
      await toast(callback, 'Unexpected step — start again.', true);
      return;
    }
    if (data.startsWith('upd:f:')) {
      if (!user) return;
      if (!(await hasPerm(user.id, 'chars', chatId))) { await toast(callback, '⛔ No permission.', true); return; }
      const [, , idRaw, field] = data.split(':');
      const character = Number.isInteger(Number(idRaw)) ? await store.getCharacter(Number(idRaw)) : null;
      if (!character || !['name', 'series', 'rarity'].includes(field)) { await toast(callback, 'Character not found.', true); return; }
      // Keep the prompt's message id so the reply can edit it into "Got it".
      await store.setState({ userId: user.id, chatId, action: `upd:field:${character.id}:${field}`, data: String(callback.message?.message_id ?? ''), expiresAt: now() + 120 });
      await showPanel(callback, chatId, updatePromptRich(field), { inline_keyboard: [[{ text: '✖ Cancel', callback_data: 'upd:x' }]] });
      return;
    }
    if (data === 'upd:ok') {
      if (!user) return;
      const state = await store.getState(user.id, chatId);
      const m = state?.action.match(/^upd:pending:(\d+):(name|series|rarity)$/);
      if (!m || state.expiresAt <= now()) { await toast(callback, 'This update expired. Run /updatechar again.', true); return; }
      if (!(await hasPerm(user.id, 'chars', chatId))) { await toast(callback, '⛔ No permission.', true); return; }
      const field = m[2];
      const character = await store.getCharacter(Number(m[1]));
      const rarityKey = field === 'rarity' ? parseRarityInput(state.data) : null;
      if (!character || (field === 'rarity' && !rarityKey)) { await toast(callback, 'Character not found.', true); return; }
      await showPanel(callback, chatId, applyingUpdateRich(character.id), undefined);
      const updated = await applyFieldUpdate(store, character, field, state.data, rarityKey);
      await store.deleteState(user.id, chatId).catch(() => undefined);
      if (!updated) { await toast(callback, 'Update failed.', true); return; }
      const show = (c) => (field === 'rarity' ? rarityLabel(c.rarity) : c[field]);
      await audit('Character updated', `#${updated.id} ${field} by ${user.id}`);
      await showPanel(callback, chatId, characterUpdatedRich(updated.id, [{ label: FIELD_TITLES[field], old: show(character), new: show(updated) }]), undefined);
      await toast(callback, 'Updated.');
      return;
    }
    if (data === 'upd:x') {
      if (!user) return;
      const state = await store.getState(user.id, chatId);
      const id = Number(state?.action.match(/^upd:(?:pending|field):(\d+):/)?.[1] ?? 0) || null;
      await store.deleteState(user.id, chatId).catch(() => undefined);
      await showPanel(callback, chatId, updateCancelledRich(id), undefined);
      return;
    }
    if (data === 'bulk:ok') {
      if (!user) return;
      const state = await store.getState(user.id, chatId);
      if (state?.action !== 'bulk:pending' || state.expiresAt <= now()) { await toast(callback, 'This bulk update expired. Run /maxupdate again.', true); return; }
      if (!(await hasPerm(user.id, 'chars', chatId))) { await toast(callback, '⛔ No permission.', true); return; }
      const job = JSON.parse(state.data);
      await store.deleteState(user.id, chatId).catch(() => undefined);
      await showPanel(callback, chatId, applyingBulkRich(job.ids.length), undefined);
      let updated = 0; let skipped = 0;
      for (const id of job.ids) {
        const ch = await store.getCharacter(id);
        const done = ch ? await applyFieldUpdate(store, ch, job.field, job.value, job.rarityKey) : null;
        if (done) updated += 1; else skipped += 1;
      }
      await audit('Maxupdate', `${job.field} -> ${job.value} on ${updated} by ${user.id}`);
      await showPanel(callback, chatId, bulkUpdateDoneRich({ updated, skipped, field: FIELD_TITLES[job.field] ?? job.field, value: job.value }), undefined);
      await toast(callback, `Updated ${updated}.`);
      return;
    }
    if (data === 'bulk:x') {
      if (!user) return;
      await store.deleteState(user.id, chatId).catch(() => undefined);
      await showPanel(callback, chatId, bulkUpdateCancelledRich(), undefined);
      return;
    }
    if (data.startsWith('delchar:confirm:')) {
      if (!user) return;
      if (!(await hasPerm(user.id, 'chars', chatId))) { await toast(callback, '⛔ No permission.', true); return; }
      const characterId = Number(data.slice('delchar:confirm:'.length));
      const character = Number.isInteger(characterId) ? await store.getCharacter(characterId) : null;
      if (!character) { await toast(callback, 'Character not found.', true); return; }
      await showPanel(callback, chatId, deletingRich(character.id), undefined);
      await store.deleteCharacter(character.id);
      await audit('Character deleted', `${character.name} by ${user.id}`);
      await showPanel(callback, chatId, characterDeletedRich(character.name), undefined);
      await toast(callback, 'Deleted.');
      return;
    }
    if (data === 'delchar:cancel') {
      await showPanel(callback, chatId, deletionCancelledRich(), undefined);
      return;
    }
    if (data.startsWith('premium:revoke:')) {
      if (!user) return;
      if (!(await isOwner(store, user.id))) { await toast(callback, '⛔ Owner only.', true); return; }
      const targetId = Number(data.slice('premium:revoke:'.length));
      if (!Number.isInteger(targetId)) { await toast(callback, 'Invalid user id.', true); return; }
      const target = await store.getUser(targetId);
      if (!target) { await toast(callback, 'User not found.', true); return; }
      await store.patchUser(targetId, { premiumUntil: 0, premiumTier: '' });
      await audit('Premium revoked', `${targetId} by ${user.id}`);
      await showPanel(callback, chatId, premiumRevokedRich(target.firstName || String(targetId)), undefined);
      await toast(callback, 'Premium revoked.');
      return;
    }
    if (data === 'refer:refresh') {
      if (!user) return;
      const count = await referralCount(store, user.id);
      const botUsername = await getBotUsername();
      await showPanel(callback, chatId, referralRich({ count, botUsername, userId: user.id, starsPer: REFERRAL_STARS, coinsPer: REFERRAL_COINS }), referralKeyboard(botUsername, user.id));
      await toast(callback, 'Refreshed');
      return;
    }
    if (data === 'gift:ok') {
      if (!user) return;
      const state = await store.getState(user.id, chatId);
      const m = state?.action.match(/^giftok:(\d+):(\d+)$/);
      if (!m || state.expiresAt <= now()) { await toast(callback, 'This gift expired. Run /gift again.', true); return; }
      await store.deleteState(user.id, chatId).catch(() => undefined);
      const cardId = Number(m[1]);
      const targetId = Number(m[2]);
      const result = await giftCard(store, user, targetId, cardId);
      if (result.status !== 'ok') { await toast(callback, `Can't gift (${result.status}).`, true); return; }
      const target = await store.getUser(targetId);
      await showPanel(callback, chatId, [cardHeading('Gift sent', '🎁'), quote(`Gifted card \`#${cardId}\` to ${mdEscape(target?.firstName || String(targetId))}.`)].join('\n'), undefined);
      await sendTextSafe(targetId, `🎁 ${user.firstName || 'Someone'} gifted you a card! Check /collection.`).catch(() => undefined);
      return;
    }
    if (data === 'gift:x') {
      if (!user) return;
      await store.deleteState(user.id, chatId).catch(() => undefined);
      await showPanel(callback, chatId, giftCancelledRich(), undefined);
      return;
    }
    if (data.startsWith('pinnedchars:remove:')) {
      if (!user) return;
      const [, , uidRaw, cidRaw] = data.split(':');
      const uid = Number(uidRaw);
      const cid = Number(cidRaw);
      if (uid !== user.id) { await toast(callback, "It's not your pinned list!", true); return; }
      await unpinCharacter(store, uid, cid);
      await toast(callback, `Character #${cid} unpinned.`);
      const panel = await renderPinnedPanel(user, true);
      await showPanel(callback, chatId, panel.text, panel.keyboard);
      return;
    }
    if (data.startsWith('removeall:x:')) {
      if (!user) return;
      if (!(await isOwner(store, user.id))) { await toast(callback, '⛔ Owner only.', true); return; }
      await store.deleteState(user.id, chatId).catch(() => undefined);
      await showPanel(callback, chatId, collectionResetCancelledRich(), undefined);
      return;
    }
    if (data.startsWith('removeall:confirm:')) {
      if (!user) return;
      if (!(await isOwner(store, user.id))) { await toast(callback, '⛔ Owner only.', true); return; }
      const targetId = Number(data.slice('removeall:confirm:'.length));
      if (!Number.isInteger(targetId)) { await toast(callback, 'Invalid user id.', true); return; }
      await store.deleteUserFull(targetId);
      await store.deleteState(user.id, chatId).catch(() => undefined);
      await showPanel(callback, chatId, collectionResetDoneRich(targetId), undefined);
      await toast(callback, `Deleted all data for user ${targetId}.`);
      return;
    }
    if (data.startsWith('sips:p:')) {
      if (!user) return;
      const rest = data.slice('sips:p:'.length);
      const sep = rest.indexOf(':');
      const page = Number(rest.slice(0, sep)) || 0;
      let query = '';
      try { query = decodeURIComponent(rest.slice(sep + 1)); } catch { query = rest.slice(sep + 1); }
      const panel = await renderSipsPanel(query, page, user.id);
      await showPanel(callback, chatId, panel.text, panel.keyboard);
      return;
    }
    if (data.startsWith('xfer:confirm:')) {
      if (!user) return;
      if (!(await isOwner(store, user.id))) { await toast(callback, '⛔ Owner only.', true); return; }
      const xid = data.slice('xfer:confirm:'.length);
      const res = await performXfer(xid);
      await store.deleteState(user.id, chatId).catch(() => undefined);
      if (res.ok) await toast(callback, `✅ Moved ${res.moved} card(s). Revert: /backtransfer ${xid}`);
      else await toast(callback, 'Transfer already completed or expired.', true);
      return;
    }
    if (data.startsWith('rdelete:confirm:')) {
      if (!user) return;
      if (!(await isOwner(store, user.id))) { await toast(callback, '⛔ Owner only.', true); return; }
      const rarityKey = data.slice('rdelete:confirm:'.length);
      const res = await deleteRarityCharacters(rarityKey);
      await store.deleteState(user.id, chatId).catch(() => undefined);
      await toast(callback, `🧹 Deleted ${res.characters} character(s) of ${rarityKey}.`);
      return;
    }
    if (data === 'rdelete:cancel') {
      if (!user) return;
      await store.deleteState(user.id, chatId).catch(() => undefined);
      await showPanel(callback, chatId, '#### 🗑️ Rarity deletion\n> Cancelled — nothing was deleted.', backKeyboard('nav:home'));
      return;
    }
    if (data === 'sellall:confirm') {
      if (!user || !chatId) return;
      await store.deleteState(user.id, chatId);
      const { count, total } = await sellAllDuplicates(store, user);
      if (count) await sendRich(chatId, duplicateSaleRich({ count, total }));
      await toast(callback, count ? `Sold ${count} duplicates` : 'No duplicates to sell.', count === 0);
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
      if (data === 'own:settings') {
        const rows = await readSettings(store);
        await showPanel(callback, chatId, settingsRich(rows), settingsKeyboard(rows));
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
