// Telegram Stars premium: tier picker invoice, pre-checkout verification,
// and idempotent payment fulfilment (a charge id is honoured exactly once,
// even when Telegram redelivers the update).

import { PREMIUM_TIER_BY_KEY, type PremiumTier } from "../game.js";
import { say, toast, audit } from "../ctx.js";
import type { MyContext } from "../ctx.js";
import { grantPremium, syncAchievements } from "../services.js";
import { esc, premiumKeyboard, premiumText } from "../ui.js";

export function premiumPayload(tierKey: string, userId: number): string {
  return `premium:${tierKey}:${userId}`;
}

export async function sendPremiumInvoice(ctx: MyContext, tier: PremiumTier): Promise<void> {
  const user = ctx.user;
  if (!user) return;
  const chatId = ctx.chat?.id ?? user.id;
  await ctx.api.sendInvoice(
    chatId,
    `${tier.emoji} Fiona Premium — ${tier.label}`,
    `${tier.perks}. Valid ${tier.days} days.`,
    premiumPayload(tier.key, user.id),
    "XTR",
    [{ label: `${tier.label} (${tier.days} days)`, amount: tier.stars }],
  );
}

export function registerPremium(bot: import("grammy").Bot<MyContext>): void {
  bot.command(["premium", "buypremium", "vip"], async (ctx) => {
    await say(ctx, premiumText(), premiumKeyboard());
  });

  bot.callbackQuery(/^prem:buy:(\w+)$/, async (ctx) => {
    const tier = PREMIUM_TIER_BY_KEY[ctx.match[1]];
    if (!tier) {
      await toast(ctx, "Unknown tier", true);
      return;
    }
    await toast(ctx, `Opening ${tier.label} checkout…`);
    try {
      await sendPremiumInvoice(ctx, tier);
    } catch {
      await toast(ctx, "Stars checkout is unavailable right now.", true);
    }
  });

  bot.on("pre_checkout_query", async (ctx) => {
    const query = ctx.preCheckoutQuery;
    const [kind, tierKey, userId] = query.invoice_payload.split(":");
    const tier = kind === "premium" ? PREMIUM_TIER_BY_KEY[tierKey] : undefined;
    const ok = Boolean(tier)
      && query.currency === "XTR"
      && Number(userId) === ctx.from?.id
      && query.total_amount === tier?.stars;
    await ctx.answerPreCheckoutQuery(ok, ok ? undefined : "Invoice no longer valid — reopen /premium.");
  });

  bot.on("message:successful_payment", async (ctx) => {
    const payment = ctx.message.successful_payment;
    const [kind, tierKey, userIdRaw] = payment.invoice_payload.split(":");
    if (kind !== "premium") return;
    const userId = Number(userIdRaw);
    const tier = PREMIUM_TIER_BY_KEY[tierKey];
    if (!tier || !Number.isFinite(userId)) return;
    const isNew = await ctx.store.addPayment({
      chargeId: payment.telegram_payment_charge_id,
      userId,
      payload: payment.invoice_payload,
      amount: payment.total_amount,
      at: Math.floor(Date.now() / 1000),
      refunded: false,
    });
    if (!isNew) return; // Telegram retry — already fulfilled
    const user = await grantPremium(ctx.store, userId, tier.key, Math.floor(Date.now() / 1000));
    if (user) {
      await syncAchievements(ctx.store, user, Math.floor(Date.now() / 1000));
      await say(ctx, `👑 <b>${esc(tier.label)} Premium activated!</b> ${tier.emoji}\nEnjoy ${tier.perks}.`);
      await audit(ctx, "Premium purchase", `${userId} · ${tier.label} · ${payment.total_amount} XTR`);
    }
  });
}
