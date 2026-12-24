// grammY context flavour + the small helpers every handler reaches for:
// HTML replies, panel edits, character photos, audit logging, permissions.

import type { Context } from "grammy";
import type { BotConfig } from "./env.js";
import { isOwner } from "./env.js";
import { escapeHtml, nowSec } from "./game.js";
import type { Character, Group, Store, User } from "./store/types.js";

export interface BotState {
  store: Store;
  cfg: BotConfig;
  user?: User;
  group?: Group;
}

export type MyContext = Context & BotState;

export const HTML = { parse_mode: "HTML" as const, link_preview_options: { is_disabled: true } };

export async function say(ctx: MyContext, text: string, replyMarkup?: unknown): Promise<void> {
  await ctx.reply(text, {
    ...HTML,
    ...(replyMarkup ? { reply_markup: replyMarkup as never } : {}),
  });
}

/** Edit the panel behind a callback, or send a fresh message for commands. */
export async function showPanel(
  ctx: MyContext, text: string, replyMarkup?: unknown,
): Promise<void> {
  const markup = replyMarkup ? { reply_markup: replyMarkup as never } : {};
  if (ctx.callbackQuery?.message && "text" in ctx.callbackQuery.message) {
    try {
      await ctx.api.editMessageText(
        ctx.callbackQuery.message.chat.id,
        ctx.callbackQuery.message.message_id,
        text,
        { ...HTML, ...markup },
      );
      return;
    } catch {
      // message too old / unchanged — fall through to a fresh reply
    }
  }
  await ctx.reply(text, { ...HTML, ...markup });
}

export async function toast(ctx: MyContext, text: string, alert = false): Promise<void> {
  if (ctx.callbackQuery) {
    await ctx.answerCallbackQuery({ text, show_alert: alert });
  }
}

export async function sendCharacterPhoto(
  ctx: MyContext,
  chatId: number,
  character: Character,
  caption: string,
  replyMarkup?: unknown,
): Promise<{ messageId: number }> {
  const markup = replyMarkup ? { reply_markup: replyMarkup as never } : {};
  if (character.photo) {
    const photo = character.photo.startsWith("http") ? character.photo : character.photo;
    try {
      const sent = await ctx.api.sendPhoto(chatId, photo, { ...HTML, caption, ...markup });
      return { messageId: sent.message_id };
    } catch {
      // stale file_id or dead URL — fall through to the text card
    }
  }
  const sent = await ctx.api.sendMessage(chatId, caption, { ...HTML, ...markup });
  return { messageId: sent.message_id };
}

export async function audit(ctx: MyContext, title: string, body: string): Promise<void> {
  const logId = ctx.cfg.logChannelId;
  if (!logId) return;
  try {
    await ctx.api.sendMessage(
      logId,
      `<blockquote><b>${escapeHtml(title)}</b></blockquote>${body ? `\n${escapeHtml(body)}` : ""}`,
      { ...HTML },
    );
  } catch {
    // log channel unreachable — never break the user-facing flow
  }
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Fiona's signature ⏳ → ⚡ → 🚀 flash. Best-effort: any failure is swallowed. */
export async function loadingFlash(ctx: MyContext): Promise<void> {
  try {
    if (!ctx.chat) return;
    const sent = await ctx.api.sendMessage(ctx.chat.id, "⏳ <b>Loading…</b>", { ...HTML });
    await sleep(280);
    await ctx.api.editMessageText(ctx.chat.id, sent.message_id, "⚡ <b>Connecting…</b>", { ...HTML });
    await sleep(280);
    await ctx.api.editMessageText(ctx.chat.id, sent.message_id, "🚀 <b>Ready!</b>", { ...HTML });
    await ctx.api.deleteMessage(ctx.chat.id, sent.message_id);
  } catch {
    // slow/forbidden Telegram must never break the command behind the flash
  }
}

export async function reactToMessage(ctx: MyContext, chatId: number, messageId: number, emoji: string): Promise<void> {
  try {
    await ctx.api.setMessageReaction(chatId, messageId, [
      { type: "emoji", emoji: emoji as never },
    ]);
  } catch {
    // reactions are decoration — ignore failures
  }
}

/** Resolve a target user from a reply, a numeric id, or @username. */
export async function resolveTarget(
  ctx: MyContext, args: string,
): Promise<User | null> {
  const store = ctx.store;
  const replied = ctx.message?.reply_to_message?.from;
  if (replied && !replied.is_bot) {
    const found = await store.getUser(replied.id);
    if (found) return found;
  }
  const token = args.trim().split(/\s+/)[0] ?? "";
  if (/^-?\d+$/.test(token)) {
    return store.getUser(Number(token));
  }
  if (token.startsWith("@")) {
    return store.getUserByUsername(token);
  }
  return null;
}

export function cmdArgs(ctx: MyContext): string {
  return ("match" in ctx && typeof ctx.match === "string" ? ctx.match : "").trim();
}

export async function isChatAdmin(ctx: MyContext, userId: number): Promise<boolean> {
  if (isOwner(ctx.cfg, userId)) return true;
  if (!ctx.chat || ctx.chat.type === "private") return false;
  try {
    const member = await ctx.api.getChatMember(ctx.chat.id, userId);
    return member.status === "creator" || member.status === "administrator";
  } catch {
    return false;
  }
}

export type Perm = "moderate" | "spawn" | "chars" | "economy";

export async function hasPerm(ctx: MyContext, userId: number, perm: Perm): Promise<boolean> {
  if (isOwner(ctx.cfg, userId)) return true;
  const sudo = await ctx.store.getSudo(userId);
  if (sudo?.[perm]) return true;
  // Group admins get moderate + spawn rights in their own groups.
  if ((perm === "moderate" || perm === "spawn") && (await isChatAdmin(ctx, userId))) {
    return true;
  }
  return false;
}

export function now(): number {
  return nowSec();
}

export function isPrivate(ctx: MyContext): boolean {
  return ctx.chat?.type === "private";
}
