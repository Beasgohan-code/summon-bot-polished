// handlers/message.js — every `message` update (commands, chat spawns,
// catches, payments arrive as message.successful_payment).
import { handleMessage } from '../lib/router.js';

export default async function (message, ctx) {
  await handleMessage(message, ctx);
}
