// Wallet commands: balance, daily + streak, spin, quests, badges, redeem.

import { ACHIEVEMENTS, formatCoins, formatDuration } from "../game.js";
import { claimDaily, claimQuest, markSpin, redeemCode, rollQuestDay } from "../services.js";
import type { QuestKey } from "../game.js";
import { say, toast } from "../ctx.js";
import type { MyContext } from "../ctx.js";
import { premiumActive } from "../game.js";
import { esc, questKeyboard, walletKeyboard } from "../ui.js";
import type { User } from "../store/types.js";

export async function doDaily(ctx: MyContext, user: User): Promise<void> {
  const result = await claimDaily(ctx.store, user, Math.floor(Date.now() / 1000));
  if (result.status === "wait") {
    await say(ctx, `📅 Daily is ready in <b>${formatDuration(result.waitSeconds)}</b>.`);
    return;
  }
  await say(
    ctx,
    `📅 Daily claimed! <b>+${formatCoins(result.payout)}</b> 🪙\n🔥 Streak ${result.streak} · Balance ${formatCoins(result.balance)}`,
    walletKeyboard(),
  );
}

export async function doSpin(ctx: MyContext, user: User): Promise<void> {
  const now = Math.floor(Date.now() / 1000);
  const fresh = (await ctx.store.getUser(user.id)) ?? user;
  if (fresh.lastSpin > 0 && now - fresh.lastSpin < 24 * 60 * 60) {
    await say(ctx, `🎲 Spin is ready in <b>${formatDuration(fresh.lastSpin + 24 * 60 * 60 - now)}</b>.`);
    return;
  }
  let diceValue = 6;
  try {
    const dice = await ctx.replyWithDice("🎲");
    diceValue = dice.dice?.value ?? 6;
  } catch {
    diceValue = 1 + Math.floor(Math.random() * 6);
  }
  const result = await markSpin(ctx.store, fresh, diceValue, now);
  if (result.status === "wait") return;
  await say(
    ctx,
    `🎲 You rolled a <b>${diceValue}</b>${result.lucky ? " — lucky six! 🍀" : ""}\n+<b>${formatCoins(result.reward)}</b> 🪙 · Balance ${formatCoins(result.balance)}`,
    walletKeyboard(),
  );
}

export function registerEconomy(bot: import("grammy").Bot<MyContext>): void {
  bot.command(["balance", "bal", "wallet"], async (ctx) => {
    const user = ctx.user;
    if (!user) return;
    const premium = premiumActive(user.premiumUntil)
      ? `👑 ${esc(user.premiumTier || "Premium")} · ${formatDuration(user.premiumUntil - Math.floor(Date.now() / 1000))} left`
      : "No premium — /premium";
    await say(
      ctx,
      `<blockquote><b>💰 Wallet</b></blockquote>🪙 <b>${formatCoins(user.balance)}</b> coins\n${premium}`,
      walletKeyboard(),
    );
  });

  bot.command("daily", async (ctx) => {
    if (ctx.user) await doDaily(ctx, ctx.user);
  });

  bot.command("spin", async (ctx) => {
    if (ctx.user) await doSpin(ctx, ctx.user);
  });

  bot.command("streak", async (ctx) => {
    const user = ctx.user;
    if (!user) return;
    await say(ctx, `🔥 Current streak <b>${user.streak}</b> · best <b>${user.bestStreak}</b>. Claim /daily to keep it alive.`);
  });

  bot.command("quests", async (ctx) => {
    const user = ctx.user;
    if (!user) return;
    const now = Math.floor(Date.now() / 1000);
    const rolled = rollQuestDay(user, now);
    const dailyDone = rolled.lastDaily > 0 && new Date(rolled.lastDaily * 1000).toISOString().slice(0, 10) === new Date(now * 1000).toISOString().slice(0, 10);
    await say(
      ctx,
      `<blockquote><b>🎯 Today's quests</b></blockquote>
🎴 Catch a character — ${rolled.questCatch}/1 <i>(+1,000🪙)</i>
💬 Group messages — ${rolled.questMsgs}/15 <i>(+500🪙)</i>
📅 Claim daily — ${dailyDone ? "done ✓" : "pending"} <i>(+750🪙 via /daily)</i>`,
      questKeyboard(rolled, now),
    );
  });

  bot.callbackQuery(/^quest:(\w+)$/, async (ctx) => {
    const user = ctx.user;
    if (!user) return;
    const key = ctx.match[1] as QuestKey;
    if (key !== "catch" && key !== "msgs" && key !== "daily") {
      await toast(ctx, "Unknown quest", true);
      return;
    }
    const result = await claimQuest(ctx.store, user, key, Math.floor(Date.now() / 1000));
    if (result.status === "ok") {
      await ctx.answerCallbackQuery({ text: `+${formatCoins(result.reward)} coins 🎉`, show_alert: true });
    } else if (result.status === "used") {
      await toast(ctx, "Already claimed today.", true);
    } else {
      await toast(ctx, `Not finished yet (${result.progress}/${result.goal}).`, true);
    }
  });

  bot.command(["achievements", "ach", "badges"], async (ctx) => {
    const user = ctx.user;
    if (!user) return;
    const have = new Set(await ctx.store.achievementsOf(user.id));
    const lines = ACHIEVEMENTS.map(([key, label]) => `${have.has(key) ? "✅" : "▫️"} ${label}`);
    await say(ctx, `<blockquote><b>🏅 Badges</b> (${have.size}/${ACHIEVEMENTS.length})</blockquote>\n${lines.join("\n")}`);
  });

  bot.command("redeem", async (ctx) => {
    const user = ctx.user;
    if (!user) return;
    const code = (typeof ctx.match === "string" ? ctx.match : "").trim();
    if (!code) {
      await say(ctx, "Usage: <code>/redeem FIONA-XXXXXX</code>");
      return;
    }
    const result = await redeemCode(ctx.store, user, code, Math.floor(Date.now() / 1000));
    if (result.status === "ok") {
      const bonus = result.character ? `\n🎴 You got <b>${esc(result.character.name)}</b>!` : "";
      await say(ctx, `🎁 Code redeemed: <b>+${formatCoins(result.coins)} 🪙</b>${bonus}`);
    } else if (result.status === "invalid") {
      await say(ctx, "❌ That code doesn't exist.");
    } else if (result.status === "already") {
      await say(ctx, "❌ You've already used this code.");
    } else {
      await say(ctx, "❌ This code has no uses left.");
    }
  });
}
