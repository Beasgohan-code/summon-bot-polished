// Playing the collector: album, profile, favourites, lookups, catch
// commands, the picture quiz, free claims, inline search.

import { RARITY_BY_KEY, formatCoins, formatDuration, rarityFromText } from "../game.js";
import {
  claimQuiz, findCharacterByGuess, hclaim, searchCharacters,
  sellCard, setFavorite, syncAchievements, tryCatch,
} from "../services.js";
import { celebrateCatch } from "../celebrate.js";
import { cmdArgs, resolveTarget, say, sendCharacterPhoto, toast } from "../ctx.js";
import type { MyContext } from "../ctx.js";
import { characterLine, esc, profileText, rarityFilterKeyboard, rarityLabel, spawnKeyboard } from "../ui.js";
import { renderCollectionPanel } from "./panels.js";

export function registerPlay(bot: import("grammy").Bot<MyContext>): void {
  bot.command(["collection", "harem", "album", "coll"], async (ctx) => {
    const user = ctx.user;
    if (!user) return;
    const arg = cmdArgs(ctx);
    const replied = await resolveTarget(ctx, "");
    const target = replied && replied.id !== user.id ? replied : user;
    let page = 0;
    let filter = target.id === user.id ? (user.hmode || "all") : "all";
    if (arg) {
      if (/^\d+$/.test(arg)) page = Number(arg);
      else {
        const rarity = rarityFromText(arg);
        filter = rarity ? rarity.key : arg;
      }
    }
    const panel = await renderCollectionPanel(ctx.store, target, page, filter);
    await say(ctx, panel.text, panel.keyboard);
  });

  bot.command(["profile", "me", "pinfo"], async (ctx) => {
    const user = ctx.user;
    if (!user) return;
    const target = (await resolveTarget(ctx, "")) ?? user;
    const now = Math.floor(Date.now() / 1000);
    const fresh = (await ctx.store.getUser(target.id)) ?? target;
    const cards = await ctx.store.cardsByUser(target.id);
    const unique = new Set(cards.map((c) => c.characterId)).size;
    const text = profileText(fresh, cards.length, unique, now);
    if (fresh.favCardId && ctx.chat) {
      const favCard = await ctx.store.getCard(fresh.favCardId);
      const favChar = favCard ? await ctx.store.getCharacter(favCard.characterId) : null;
      if (favCard && favChar && favCard.userId === target.id) {
        await sendCharacterPhoto(
          ctx, ctx.chat.id, favChar,
          `${text}\n❤️ Favourite: <b>${esc(favChar.name)}</b>`,
        );
        return;
      }
    }
    await say(ctx, text);
  });

  bot.command("fav", async (ctx) => {
    const user = ctx.user;
    if (!user) return;
    const arg = cmdArgs(ctx);
    if (!arg) {
      if (!user.favCardId) {
        await say(ctx, "No favourite yet — <code>/fav &lt;card id&gt;</code> (ids are in /collection).");
        return;
      }
      const card = await ctx.store.getCard(user.favCardId);
      const character = card ? await ctx.store.getCharacter(card.characterId) : null;
      await say(ctx, character ? `❤️ Favourite: <b>${esc(character.name)}</b> (card <code>#${card?.id}</code>)` : "Favourite card is gone.");
      return;
    }
    const id = Number(arg.split(/\s+/)[0]);
    if (arg === "clear" || arg === "none") {
      await setFavorite(ctx.store, user, null);
      await say(ctx, "Favourite cleared.");
      return;
    }
    if (!Number.isInteger(id)) {
      await say(ctx, "Usage: <code>/fav &lt;card id&gt;</code>");
      return;
    }
    const result = await setFavorite(ctx.store, user, id);
    await say(ctx, result.status === "ok" ? "❤️ Favourite set." : "❌ That card isn't yours.");
  });

  bot.command("hmode", async (ctx) => {
    const user = ctx.user;
    if (!user) return;
    const arg = cmdArgs(ctx).toLowerCase();
    if (arg === "all" || arg === "clear") {
      await ctx.store.patchUser(user.id, { hmode: "all" });
      await say(ctx, "Collection filter: <b>all rarities</b>.", rarityFilterKeyboard("all"));
      return;
    }
    const rarity = arg ? rarityFromText(arg) : null;
    if (!arg) {
      await say(ctx, "🎛️ Pick a rarity filter for /collection:", rarityFilterKeyboard(user.hmode || "all"));
      return;
    }
    if (!rarity) {
      await say(ctx, "Unknown rarity — try <code>/hmode legendary</code> or <code>/hmode all</code>.");
      return;
    }
    await ctx.store.patchUser(user.id, { hmode: rarity.key });
    await say(ctx, `Collection filter set to ${rarityLabel(rarity.key)}.`, rarityFilterKeyboard(rarity.key));
  });

  bot.command(["check", "search", "find", "info", "charinfo"], async (ctx) => {
    const arg = cmdArgs(ctx);
    if (!arg) {
      await say(ctx, "Usage: <code>/check &lt;character name&gt;</code>");
      return;
    }
    const character = await findCharacterByGuess(ctx.store, arg);
    if (!character) {
      await say(ctx, `No character matching “${esc(arg)}”.`);
      return;
    }
    const mine = ctx.user ? (await ctx.store.cardsByUser(ctx.user.id)).filter((c) => c.characterId === character.id).length : 0;
    const text = `${characterLine(character)}\n🎴 Caught ${character.catchCount} times globally${mine ? ` · you own ×${mine}` : ""}`;
    if (ctx.chat) {
      await sendCharacterPhoto(ctx, ctx.chat.id, character, text);
    } else {
      await say(ctx, text);
    }
  });

  bot.command(["summon", "guess", "grab", "collect", "hunt"], async (ctx) => {
    const user = ctx.user;
    if (!user || !ctx.chat) return;
    const guess = cmdArgs(ctx);
    if (!guess && ctx.message?.reply_to_message?.text) {
      // /summon as a reply to your own guess text — rare, keep simple:
      await say(ctx, "Type the character's name as your message, or <code>/summon &lt;name&gt;</code>.");
      return;
    }
    if (!guess) {
      await say(ctx, "Usage: <code>/summon &lt;character name&gt;</code> — or just type the name in chat.");
      return;
    }
    const spawn = await ctx.store.getSpawn(ctx.chat.id);
    const result = await tryCatch(ctx.store, ctx.chat.id, user, guess, Math.floor(Date.now() / 1000));
    if (result.status === "caught") {
      await celebrateCatch(ctx, result, user, spawn?.messageId ?? 0, ctx.message?.message_id);
      const wish = await ctx.store.wishlistOf(user.id);
      if (wish.includes(result.character.id)) {
        await ctx.store.removeWishlist(user.id, result.character.id);
        await ctx.api.sendMessage(user.id, `⭐ You caught <b>${esc(result.character.name)}</b> from your wishlist!`, { parse_mode: "HTML" }).catch(() => undefined);
      }
    } else if (result.status === "miss") {
      await say(ctx, "❌ Not that one — keep chatting or use the Hint button.");
    } else {
      await say(ctx, "No character is alive right now. Chat to spawn one!");
    }
  });

  bot.command("checkspawn", async (ctx) => {
    if (!ctx.chat) return;
    const spawn = await ctx.store.getSpawn(ctx.chat.id);
    if (!spawn) {
      await say(ctx, "Nothing alive. Send messages to trigger a spawn.");
      return;
    }
    const left = spawn.expiresAt - Math.floor(Date.now() / 1000);
    if (left <= 0) {
      await say(ctx, "It just ran away… chat to spawn another.");
      return;
    }
    await say(ctx, `🎴 A character is alive for <b>${formatDuration(left)}</b>! Type its exact name to claim it.`, spawnKeyboard(spawn.hintUsed));
  });

  bot.command(["claimlist", "chances"], async (ctx) => {
    const chatId = ctx.chat?.type === "private" ? 0 : ctx.chat?.id ?? 0;
    const weights = await ctx.store.getWeights(chatId);
    const total = Object.values(weights).reduce((s, w) => s + w, 0) || 1;
    const keys = Object.keys(RARITY_BY_KEY);
    const lines = ["<blockquote><b>🎲 Spawn chances</b></blockquote>"];
    for (const key of keys) {
      const w = weights[key] ?? 0;
      lines.push(`${rarityLabel(key)} — <b>${((w / total) * 100).toFixed(1)}%</b>`);
    }
    await say(ctx, lines.join("\n"));
  });

  bot.command(["hclaim", "claim"], async (ctx) => {
    const user = ctx.user;
    if (!user) return;
    const result = await hclaim(ctx.store, user, Math.floor(Date.now() / 1000));
    if (result.status === "ok") {
      await syncAchievements(ctx.store, user, Math.floor(Date.now() / 1000));
      await say(ctx, `🎁 Free claim: ${result.character.art} <b>${esc(result.character.name)}</b> · ${rarityLabel(result.character.rarity)}`);
    } else if (result.status === "wait") {
      await say(ctx, `🎁 Next free claim in <b>${formatDuration(result.waitSeconds)}</b>.`);
    } else {
      await say(ctx, "No characters in the catalogue yet.");
    }
  });

  bot.command("nguess", async (ctx) => {
    if (!ctx.chat) return;
    const all = await ctx.store.listCharacters();
    if (all.length < 4) {
      await say(ctx, "Not enough characters for a quiz yet.");
      return;
    }
    const correct = all[Math.floor(Math.random() * all.length)];
    const others = all.filter((c) => c.id !== correct.id).sort(() => Math.random() - 0.5).slice(0, 3);
    const options = [...others.map((c) => c.name), correct.name].sort(() => Math.random() - 0.5);
    const correctIndex = options.indexOf(correct.name);
    const reward = 1_500;
    const poll = await ctx.api.sendPoll(ctx.chat.id, `${correct.art} Who is this character?`, options, {
      type: "quiz",
      correct_option_ids: [correctIndex],
      explanation: `${correct.name} · ${correct.series} · ${rarityLabel(correct.rarity)}`,
      is_anonymous: false,
    });
    if (poll.poll) {
      await ctx.store.addQuiz({
        pollId: poll.poll.id, userId: ctx.from?.id ?? 0,
        correctIndex, reward, claimed: false,
      });
    }
  });

  bot.on("poll_answer", async (ctx) => {
    const answer = ctx.pollAnswer;
    const userId = answer.user?.id;
    if (!userId) return;
    const result = await claimQuiz(ctx.store, answer.poll_id, userId, answer.option_ids[0] ?? -1, Math.floor(Date.now() / 1000));
    if (result.status === "ok" && ctx.pollAnswer.user) {
      await ctx.api.sendMessage(ctx.pollAnswer.user.id, `🎉 Correct! +${formatCoins(result.reward)}🪙`, { parse_mode: "HTML" }).catch(() => undefined);
    }
  });

  bot.command(["stats", "globalstats", "total"], async (ctx) => {
    const [users, groups, characters, cards] = await Promise.all([
      ctx.store.countUsers(), ctx.store.listGroups().then((g) => g.length),
      ctx.store.countCharacters(), ctx.store.countCards(),
    ]);
    const user = ctx.user;
    let rank = "";
    if (user) {
      const top = await ctx.store.topUsers("balance", 1000);
      const idx = top.findIndex((u) => u.id === user.id);
      if (idx >= 0) rank = `\n🏅 Your wealth rank: <b>#${idx + 1}</b>`;
    }
    await say(
      ctx,
      `<blockquote><b>📊 Fiona at a glance</b></blockquote>👥 Collectors: <b>${users}</b>\n💬 Groups: <b>${groups}</b>\n🎴 Characters: <b>${characters}</b>\n🃏 Cards owned: <b>${cards}</b>${rank}`,
    );
  });

  bot.callbackQuery(/^card:(fav|sell|gift):(\d+)$/, async (ctx) => {
    const user = ctx.user;
    if (!user || !ctx.chat) return;
    const action = ctx.match[1];
    const cardId = Number(ctx.match[2]);
    if (action === "fav") {
      const fresh = (await ctx.store.getUser(user.id)) ?? user;
      const next = fresh.favCardId === cardId ? null : cardId;
      const result = await setFavorite(ctx.store, fresh, next);
      await toast(ctx, result.status === "ok" ? (next ? "❤️ Favourite set!" : "Favourite cleared.") : "That card isn't yours.", result.status !== "ok");
      return;
    }
    if (action === "sell") {
      const result = await sellCard(ctx.store, user, cardId);
      await toast(
        ctx,
        result.status === "ok" ? `Sold for +${formatCoins(result.amount)}🪙` : `Can't sell (${result.status}).`,
        result.status !== "ok",
      );
      return;
    }
    // gift: stash intent, next plain message is the receiver
    await ctx.store.setState({
      userId: user.id, chatId: ctx.chat.id, action: `gift:${cardId}`,
      data: "", expiresAt: Math.floor(Date.now() / 1000) + 120,
    });
    await ctx.answerCallbackQuery({ text: "🎁 Now send the receiver: @username or numeric id (within 2 min).", show_alert: true });
  });

  bot.on("inline_query", async (ctx) => {
    const query = ctx.inlineQuery.query.trim();
    const results = await searchCharacters(ctx.store, query, 20);
    const out = results.map((character) => {
      const text = characterLine(character);
      if (character.photo?.startsWith("http")) {
        return {
          type: "photo" as const, id: String(character.id),
          photo_url: character.photo, thumb_url: character.photo,
          title: character.name, description: `${character.series} · ${rarityLabel(character.rarity)}`,
          caption: text, parse_mode: "HTML" as const,
        };
      }
      if (character.photo) {
        return {
          type: "photo" as const, id: String(character.id),
          photo_file_id: character.photo,
          title: character.name, description: `${character.series} · ${rarityLabel(character.rarity)}`,
          caption: text, parse_mode: "HTML" as const,
        };
      }
      return {
        type: "article" as const, id: String(character.id),
        title: `${character.art} ${character.name}`,
        description: `${character.series} · ${rarityLabel(character.rarity)}`,
        input_message_content: { message_text: text, parse_mode: "HTML" as const },
      };
    });
    await ctx.answerInlineQuery(out as never, { cache_time: 60 });
  });
}

