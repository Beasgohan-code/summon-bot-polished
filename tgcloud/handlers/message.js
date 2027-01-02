// handlers/message.js — every `message` update (commands, chat spawns,
// catches, payments arrive as message.successful_payment).
import { handleMessage } from '../lib/router.js';
import { notifyOwnerAlert } from '../lib/ownerAlert.js';

export default async function (message, ctx) {
  try {
    await handleMessage(message, ctx);
  } catch (err) {
    await notifyOwnerAlert('message-handler', 'A message could not be handled', String(err?.message ?? err)).catch(() => undefined);
    throw err;
  }
}
