// POST /api/shop — rarity catalogue with premium-aware prices.
import { requireUser } from '../lib/endpoint.js';
import { SHOP_RARITIES, premiumActive, shopPrice } from '../lib/game.js';

export default async function (input, ctx) {
  const user = await requireUser(ctx);
  const premium = premiumActive(user.premiumUntil, Math.floor(Date.now() / 1000));
  return {
    balance: user.balance,
    premium,
    rarities: SHOP_RARITIES.map((r) => ({
      key: r.key, label: r.label, emoji: r.emoji,
      price: shopPrice(r.key, premium), basePrice: r.price,
    })),
  };
}
