// handlers/callback_query.js — inline button navigation.
import { handleCallback } from '../lib/callbacks.js';
import { notifyOwnerAlert } from '../lib/ownerAlert.js';

export default async function (callbackQuery, ctx) {
  try {
    await handleCallback(callbackQuery, ctx);
  } catch (err) {
    await notifyOwnerAlert('callback-handler', 'A button could not be handled', String(err?.message ?? err)).catch(() => undefined);
    throw err;
  }
}
