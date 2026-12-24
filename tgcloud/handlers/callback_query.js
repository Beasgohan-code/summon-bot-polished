// handlers/callback_query.js — inline button navigation.
import { handleCallback } from '../lib/callbacks.js';

export default async function (callbackQuery, ctx) {
  await handleCallback(callbackQuery, ctx);
}
