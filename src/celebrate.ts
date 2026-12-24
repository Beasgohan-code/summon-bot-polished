// Shared "someone caught it" celebration used by both the plain-text catch
// middleware and the /summon-style catch commands.

import { escapeHtml } from "./game.js";
import { rarityLabel, mention, esc } from "./ui.js";
import { reactToMessage } from "./ctx.js";
import type { MyContext } from "./ctx.js";
import type { CatchResult } from "./services.js";
import { syncAchievements } from "./services.js";
import type { User } from "./store/types.js";

export async function celebrateCatch(
  ctx: MyContext,
  result: Extract<CatchResult, { status: "caught" }>,
  guesser: User,
  spawnMessageId: number,
  guessMessageId?: number,
): Promise<void> {
  const { character, card, isNew } = result;
  const chatId = ctx.chat?.id;
  if (!chatId) return;
  if (guessMessageId) await reactToMessage(ctx, chatId, guessMessageId, "❤️");

  const { fresh } = await syncAchievements(ctx.store, guesser, Math.floor(Date.now() / 1000));
  const badgeLine = fresh.length ? `\n🏅 New badge: <b>${escapeHtml(fresh.join(", "))}</b>` : "";
  const caption = `<blockquote><b>🎉 Caught!</b> ${mention(guesser)}</blockquote>
${character.art} <b>${esc(character.name)}</b> · ${rarityLabel(character.rarity)}
🎒 Card <code>#${card.id}</code>${isNew ? " · ✨ New character!" : ""}${badgeLine}
<i>Type /collection to view your album.</i>`;

  let edited = false;
  if (spawnMessageId) {
    for (const edit of [
      () => ctx.api.editMessageCaption(chatId, spawnMessageId, { caption, parse_mode: "HTML" }),
      () => ctx.api.editMessageText(chatId, spawnMessageId, caption, { parse_mode: "HTML" }),
    ]) {
      try {
        await edit();
        edited = true;
        break;
      } catch {
        // wrong message kind or too old — fall back to a fresh message
      }
    }
  }
  if (!edited) {
    await ctx.api.sendMessage(chatId, caption, {
      parse_mode: "HTML",
      link_preview_options: { is_disabled: true },
    }).catch(() => undefined);
  }
}
