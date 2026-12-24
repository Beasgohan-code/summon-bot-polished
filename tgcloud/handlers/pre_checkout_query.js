// handlers/pre_checkout_query.js — verify Stars invoices before charging.
import { api } from 'sdk';
import { PREMIUM_TIER_BY_KEY } from '../lib/game.js';

export default async function (query) {
  const [kind, tierKey, userId] = String(query.invoice_payload ?? '').split(':');
  const tier = kind === 'premium' ? PREMIUM_TIER_BY_KEY[tierKey] : undefined;
  const ok = Boolean(tier)
    && query.currency === 'XTR'
    && Number(userId) === query.from?.id
    && query.total_amount === tier?.stars;
  await api.answerPreCheckoutQuery({
    pre_checkout_query_id: query.id,
    ok,
    ...(ok ? {} : { error_message: 'Invoice no longer valid — reopen /premium.' }),
  });
}
