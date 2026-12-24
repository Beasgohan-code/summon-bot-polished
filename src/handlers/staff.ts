// Staff surface: character admin, spawn control, sudo tiers, moderation.
// Permission model: owner > sudo flags > group admins (moderate/spawn only).

import { formatDuration, normalizeName, parsePrice, rarityFromText } from "../game.js";
import {
  ensureGroup, ensureUser, findCharacterByGuess, pickSpawnCharacter, registerAlias,
} from "../services.js";
import { audit, cmdArgs, hasPerm, resolveTarget, say, sendCharacterPhoto } from "../ctx.js";
import type { MyContext, Perm } from "../ctx.js";
import { isOwner } from "../env.js";
import { esc, groupInfoText, mention, rarityLabel, spawnCaption, spawnKeyboard } from "../ui.js";
import type { User } from "../store/types.js";

async function requirePerm(ctx: MyContext, perm: Perm, denied = "You don't have permission for that."): Promise<boolean> {
  const id = ctx.from?.id;
  if (id && (await hasPerm(ctx, id, perm))) return true;
  await say(ctx, `⛔ ${denied}`);
  return false;
}

function splitSpec(args: string): string[] {
  return args.split("|").map((s) => s.trim());
}

interface TargetParse { target: User | null; rest: string; rawTarget: string }

async function parseTarget(ctx: MyContext): Promise<TargetParse> {
  const args = cmdArgs(ctx);
  const replied = ctx.message?.reply_to_message?.from;
  if (replied && !replied.is_bot) {
    const target = await resolveTarget(ctx, "");
    return { target, rest: args, rawTarget: String(replied.id) };
  }
  const [first, ...rest] = args.split(/\s+/).filter(Boolean);
  const target = first ? await resolveTarget(ctx, first) : null;
  return { target, rest: rest.join(" "), rawTarget: first ?? "" };
}

function parseDurationMinutes(raw: string): number {
  const match = /^(\d+)\s*([smhd])?$/.exec(raw.trim().toLowerCase());
  if (!match) return 10;
  const value = Number(match[1]);
  const unit = match[2] ?? "m";
  const mult = unit === "s" ? 1 / 60 : unit === "h" ? 60 : unit === "d" ? 1440 : 1;
  return Math.max(1, Math.round(value * mult));
}

const tagallCooldown = new Map<number, number>();

export function registerStaff(bot: import("grammy").Bot<MyContext>): void {
  // -------------------------------------------------------------- characters
  bot.command("addchar", async (ctx) => {
    if (!(await requirePerm(ctx, "chars", "Only character admins (owner / sudo+chars) can add characters."))) return;
    const reply = ctx.message?.reply_to_message;
    const photoFileId = reply?.photo?.at(-1)?.file_id;
    let spec = cmdArgs(ctx);
    if (!spec && reply?.caption) spec = reply.caption;
    const parts = splitSpec(spec);
    let photo: string | null = photoFileId ?? null;
    if (parts[0]?.startsWith("http")) {
      photo = parts.shift() ?? null;
    }
    const [name, series = "", rarityText = "common", alias] = parts;
    if (!photo || !name) {
      await say(ctx, "Usage: reply to a <b>photo</b> with\n<code>/addchar Name | Series | Rarity | alias</code>\nRarities: common, rare, special, legendary, mythic, valentine, summer, halloween, christmas, celestial, limited.\n(Or first field = image URL.)");
      return;
    }
    const rarity = rarityFromText(rarityText);
    if (!rarity) {
      await say(ctx, `Unknown rarity “${esc(rarityText)}”.`);
      return;
    }
    const nameKey = normalizeName(name);
    if (await ctx.store.getCharacterByKey(nameKey)) {
      await say(ctx, "❌ A character with that name already exists.");
      return;
    }
    const character = await ctx.store.addCharacter({
      name, nameKey, series, rarity: rarity.key, photo, catchCount: 0, art: "✨",
    });
    if (alias) await registerAlias(ctx.store, alias, character.id);
    await say(ctx, `✅ Added <b>${esc(character.name)}</b> · ${esc(character.series)} · ${rarityLabel(character.rarity)} (id <code>${character.id}</code>). It can spawn now that replies are enabled here.`);
    await audit(ctx, "Character added", `${character.name} · ${character.rarity} · by ${ctx.from?.id}`);
  });

  bot.command(["updatechar", "update"], async (ctx) => {
    if (!(await requirePerm(ctx, "chars"))) return;
    const parts = splitSpec(cmdArgs(ctx));
    const [lookup, newName = "", series = "", rarityText = "", alias = ""] = parts;
    const character = lookup ? await findCharacterByGuess(ctx.store, lookup) : null;
    if (!character) {
      await say(ctx, "Usage: <code>/updatechar OldName | NewName | Series | Rarity | alias</code> (empty field = keep).");
      return;
    }
    const patch: Partial<import("../store/types.js").Character> = {};
    if (newName) {
      patch.name = newName;
      patch.nameKey = normalizeName(newName);
    }
    if (series) patch.series = series;
    if (rarityText) {
      const rarity = rarityFromText(rarityText);
      if (!rarity) {
        await say(ctx, "Unknown rarity.");
        return;
      }
      patch.rarity = rarity.key;
    }
    const updated = await ctx.store.patchCharacter(character.id, patch);
    if (alias && updated) await registerAlias(ctx.store, alias, updated.id);
    await say(ctx, updated ? `✅ Updated <b>${esc(updated.name)}</b>.` : "❌ Update failed.");
  });

  bot.command(["delchar", "deletechar", "removechar"], async (ctx) => {
    if (!(await requirePerm(ctx, "chars"))) return;
    const arg = cmdArgs(ctx);
    const character = /^\d+$/.test(arg)
      ? await ctx.store.getCharacter(Number(arg))
      : await findCharacterByGuess(ctx.store, arg);
    if (!character) {
      await say(ctx, "Usage: <code>/delchar &lt;name|id&gt;</code>");
      return;
    }
    await ctx.store.deleteCharacter(character.id);
    await say(ctx, `🗑️ Deleted <b>${esc(character.name)}</b> and its cards.`);
    await audit(ctx, "Character deleted", `${character.name} by ${ctx.from?.id}`);
  });

  // -------------------------------------------------------------- spawning
  bot.command("spawn", async (ctx) => {
    if (!ctx.chat || ctx.chat.type === "private") {
      await say(ctx, "Spawns happen in groups — chat there and one will appear.");
      return;
    }
    if (!(await requirePerm(ctx, "spawn"))) return;
    const now = Math.floor(Date.now() / 1000);
    const alive = await ctx.store.getSpawn(ctx.chat.id);
    if (alive && alive.expiresAt > now) {
      await say(ctx, "🎴 A character is already alive — catch it before it flees!");
      return;
    }
    const group = await ensureGroup(ctx.store, ctx.chat.id, ctx.chat.title ?? "");
    const character = await pickSpawnCharacter(ctx.store, ctx.chat.id);
    if (!character) {
      await say(ctx, "No characters in the catalogue yet.");
      return;
    }
    const expiresAt = now + group.spawnSeconds;
    await ctx.store.putSpawn({ chatId: ctx.chat.id, characterId: character.id, messageId: 0, expiresAt, hintUsed: false });
    const sent = await sendCharacterPhoto(ctx, ctx.chat.id, character, spawnCaption(character, group, group.spawnSeconds), spawnKeyboard(false));
    await ctx.store.putSpawn({ chatId: ctx.chat.id, characterId: character.id, messageId: sent.messageId, expiresAt, hintUsed: false });
  });

  bot.command(["chance", "setchance"], async (ctx) => {
    if (!(await requirePerm(ctx, "spawn"))) return;
    const [rarityRaw, weightRaw] = cmdArgs(ctx).split(/\s+/);
    const rarity = rarityRaw ? rarityFromText(rarityRaw) : null;
    const weight = Number(weightRaw);
    if (!rarity || !Number.isInteger(weight) || weight < 0) {
      await say(ctx, "Usage: <code>/chance &lt;rarity&gt; &lt;weight&gt;</code> — e.g. <code>/chance legendary 12</code> (0 disables). Applies to this chat.");
      return;
    }
    const chatId = ctx.chat?.type === "private" ? 0 : ctx.chat?.id ?? 0;
    await ctx.store.setWeight(chatId, rarity.key, weight);
    await say(ctx, `🎲 ${rarityLabel(rarity.key)} weight set to <b>${weight}</b> for this chat.`);
  });

  bot.command(["chancelist", "clist"], async (ctx) => {
    const chatId = ctx.chat?.type === "private" ? 0 : ctx.chat?.id ?? 0;
    const weights = await ctx.store.getWeights(chatId);
    const total = Object.values(weights).reduce((s, w) => s + w, 0) || 1;
    const lines = ["<blockquote><b>🎲 Spawn chances here</b></blockquote>"];
    for (const [key, w] of Object.entries(weights)) {
      lines.push(`${rarityLabel(key)} — ${((w / total) * 100).toFixed(1)}% (w=${w})`);
    }
    await say(ctx, lines.join("\n"));
  });

  bot.command(["setspawn"], async (ctx) => {
    if (!(await requirePerm(ctx, "spawn"))) return;
    if (!ctx.chat || ctx.chat.type === "private") return;
    const every = Number(cmdArgs(ctx).split(/\s+/)[0]);
    if (!Number.isInteger(every) || every < 5 || every > 100_000) {
      await say(ctx, "Usage: <code>/setspawn &lt;messages between spawns&gt;</code> (5–100000).");
      return;
    }
    const group = await ensureGroup(ctx.store, ctx.chat.id, ctx.chat.title ?? "");
    await ctx.store.patchGroup(group.chatId, { spawnEvery: every, msgCount: 0 });
    await say(ctx, `⏱️ Spawns every <b>${every}</b> messages in this group.`);
  });

  bot.command(["changetime", "setspawntime"], async (ctx) => {
    if (!(await requirePerm(ctx, "spawn"))) return;
    if (!ctx.chat || ctx.chat.type === "private") return;
    const secs = Number(cmdArgs(ctx).split(/\s+/)[0]);
    if (!Number.isInteger(secs) || secs < 10 || secs > 3600) {
      await say(ctx, "Usage: <code>/changetime &lt;seconds a spawn stays alive&gt;</code> (10–3600).");
      return;
    }
    const group = await ensureGroup(ctx.store, ctx.chat.id, ctx.chat.title ?? "");
    await ctx.store.patchGroup(group.chatId, { spawnSeconds: secs });
    await say(ctx, `⏱️ New spawns stay for <b>${secs}s</b>.`);
  });

  bot.command(["ginfo", "groupinfo"], async (ctx) => {
    if (!ctx.chat || ctx.chat.type === "private") {
      await say(ctx, "Group info lives in groups — run this inside one.");
      return;
    }
    const group = await ensureGroup(ctx.store, ctx.chat.id, ctx.chat.title ?? "");
    const members = await ctx.store.memberCount(ctx.chat.id);
    const spawn = await ctx.store.getSpawn(ctx.chat.id);
    const alive = spawn ? await ctx.store.getCharacter(spawn.characterId) : null;
    const left = spawn ? spawn.expiresAt - Math.floor(Date.now() / 1000) : 0;
    await say(ctx, groupInfoText(group, members, alive && left > 0 ? alive : null, left));
  });

  bot.command(["savegroup", "reggroup"], async (ctx) => {
    if (!ctx.chat || ctx.chat.type === "private") return;
    const group = await ensureGroup(ctx.store, ctx.chat.id, ctx.chat.title ?? "");
    await say(ctx, `✅ Group registered: <b>${esc(group.title || "group")}</b>\nSpawns every ${group.spawnEvery} messages. Tune with <code>/setspawn</code> and <code>/changetime</code>.`);
  });

  // -------------------------------------------------------------- sudo
  bot.command("sudolist", async (ctx) => {
    const sudos = await ctx.store.listSudos();
    if (sudos.length === 0) {
      await say(ctx, "No sudo users. Owner can add one with <code>/addsudo &lt;id&gt;</code>.");
      return;
    }
    const lines = ["<blockquote><b>🛡️ Sudo team</b></blockquote>"];
    for (const s of sudos) {
      const u = await ctx.store.getUser(s.userId);
      const flags = [
        s.moderate ? "moderate" : null, s.spawn ? "spawn" : null,
        s.chars ? "chars" : null, s.economy ? "economy" : null,
      ].filter(Boolean).join(", ");
      lines.push(`${u ? mention(u) : `<code>${s.userId}</code>`} — ${flags || "no flags"}`);
    }
    await say(ctx, lines.join("\n"));
  });

  const sudoWrite = async (ctx: MyContext, add: boolean) => {
    if (!isOwner(ctx.cfg, ctx.from?.id)) {
      await say(ctx, "⛔ Only the owner manages sudo.");
      return;
    }
    const { target, rest } = await parseTarget(ctx);
    if (!target) {
      await say(ctx, `Usage: <code>${add ? "/addsudo" : "/rmsudo"} &lt;@user|id&gt; [moderate spawn chars economy]</code>`);
      return;
    }
    if (!add) {
      await ctx.store.deleteSudo(target.id);
      await say(ctx, `Sudo removed for ${mention(target)}.`);
      return;
    }
    const flags = rest.toLowerCase().split(/\s+/).filter(Boolean);
    const all = flags.includes("all") || flags.length === 0;
    await ctx.store.putSudo({
      userId: target.id,
      moderate: all || flags.includes("moderate"),
      spawn: all || flags.includes("spawn"),
      chars: flags.includes("chars") || flags.includes("all"),
      economy: flags.includes("economy") || flags.includes("all"),
    });
    await say(ctx, `🛡️ Sudo saved for ${mention(target)} (${flags.join(" ") || "moderate spawn"}).`);
  };
  bot.command(["addsudo", "editsudo"], async (ctx) => sudoWrite(ctx, true));
  bot.command(["rmsudo", "delsudo"], async (ctx) => sudoWrite(ctx, false));

  bot.command(["givemoney", "addmoney"], async (ctx) => {
    if (!(await requirePerm(ctx, "economy"))) return;
    const { target, rest } = await parseTarget(ctx);
    const amount = parsePrice(rest.split(/\s+/).at(-1) ?? "");
    if (!target || amount === null) {
      await say(ctx, "Usage: <code>/givemoney &lt;@user|id&gt; &lt;amount&gt;</code>");
      return;
    }
    const fresh = (await ctx.store.getUser(target.id)) ?? target;
    await ctx.store.patchUser(target.id, { balance: fresh.balance + amount });
    await say(ctx, `💸 +${amount.toLocaleString()}🪙 to ${mention(target)}.`);
  });

  bot.command(["rmmoney", "takemoney"], async (ctx) => {
    if (!(await requirePerm(ctx, "economy"))) return;
    const { target, rest } = await parseTarget(ctx);
    const amount = parsePrice(rest.split(/\s+/).at(-1) ?? "");
    if (!target || amount === null) {
      await say(ctx, "Usage: <code>/rmmoney &lt;@user|id&gt; &lt;amount&gt;</code>");
      return;
    }
    const fresh = (await ctx.store.getUser(target.id)) ?? target;
    await ctx.store.patchUser(target.id, { balance: Math.max(0, fresh.balance - amount) });
    await say(ctx, `💸 −${amount.toLocaleString()}🪙 from ${mention(target)}.`);
  });

  // -------------------------------------------------------------- moderation
  const inGroup = (ctx: MyContext) => Boolean(ctx.chat && ctx.chat.type !== "private");

  bot.command("ban", async (ctx) => {
    if (!inGroup(ctx)) return;
    if (!(await requirePerm(ctx, "moderate"))) return;
    const { target, rest } = await parseTarget(ctx);
    if (!target) {
      await say(ctx, "Usage: reply or <code>/ban &lt;@user|id&gt; [reason]</code>.");
      return;
    }
    await ctx.api.banChatMember(ctx.chat!.id, target.id);
    await say(ctx, `🔨 ${mention(target)} banned.${rest ? `\nReason: ${esc(rest)}` : ""}`);
    await audit(ctx, "Ban", `${target.id} in ${ctx.chat!.id} by ${ctx.from?.id}${rest ? ` · ${rest}` : ""}`);
  });

  bot.command("unban", async (ctx) => {
    if (!inGroup(ctx)) return;
    if (!(await requirePerm(ctx, "moderate"))) return;
    const { target } = await parseTarget(ctx);
    if (!target) return;
    await ctx.api.unbanChatMember(ctx.chat!.id, target.id, { only_if_banned: true });
    await say(ctx, `✅ ${mention(target)} unbanned.`);
  });

  bot.command("kick", async (ctx) => {
    if (!inGroup(ctx)) return;
    if (!(await requirePerm(ctx, "moderate"))) return;
    const { target } = await parseTarget(ctx);
    if (!target) return;
    await ctx.api.banChatMember(ctx.chat!.id, target.id);
    await ctx.api.unbanChatMember(ctx.chat!.id, target.id);
    await say(ctx, `👢 ${mention(target)} kicked (can rejoin via link).`);
  });

  bot.command("mute", async (ctx) => {
    if (!inGroup(ctx)) return;
    if (!(await requirePerm(ctx, "moderate"))) return;
    const { target, rest } = await parseTarget(ctx);
    if (!target) {
      await say(ctx, "Usage: <code>/mute &lt;@user|id&gt; [10m|2h|1d]</code>");
      return;
    }
    const minutes = parseDurationMinutes(rest.split(/\s+/)[0] ?? "10m");
    const until = Math.floor(Date.now() / 1000) + minutes * 60;
    await ctx.api.restrictChatMember(ctx.chat!.id, target.id, { can_send_messages: false }, { until_date: until });
    await say(ctx, `🔇 ${mention(target)} muted for ${formatDuration(minutes * 60)}.`);
  });

  bot.command("unmute", async (ctx) => {
    if (!inGroup(ctx)) return;
    if (!(await requirePerm(ctx, "moderate"))) return;
    const { target } = await parseTarget(ctx);
    if (!target) return;
    await ctx.api.restrictChatMember(ctx.chat!.id, target.id, { can_send_messages: true });
    await say(ctx, `🔊 ${mention(target)} unmuted.`);
  });

  bot.command("warn", async (ctx) => {
    if (!inGroup(ctx)) return;
    if (!(await requirePerm(ctx, "moderate"))) return;
    const { target, rest } = await parseTarget(ctx);
    if (!target) {
      await say(ctx, "Usage: reply or <code>/warn &lt;@user|id&gt; [reason]</code>.");
      return;
    }
    const group = await ensureGroup(ctx.store, ctx.chat!.id, ctx.chat!.title ?? "");
    const now = Math.floor(Date.now() / 1000);
    await ctx.store.addWarning({ chatId: ctx.chat!.id, userId: target.id, reason: rest || "No reason given", at: now });
    const warnings = await ctx.store.warningsFor(ctx.chat!.id, target.id);
    if (warnings.length >= group.warnLimit) {
      await ctx.api.banChatMember(ctx.chat!.id, target.id);
      await ctx.store.clearWarnings(ctx.chat!.id, target.id);
      await say(ctx, `⚠️ ${mention(target)} hit ${group.warnLimit} warnings — banned automatically.`);
      await audit(ctx, "Auto-ban", `${target.id} in ${ctx.chat!.id} · warn limit`);
    } else {
      await say(ctx, `⚠️ ${mention(target)} warned (${warnings.length}/${group.warnLimit}).${rest ? `\nReason: ${esc(rest)}` : ""}`);
    }
  });

  bot.command(["warns", "warnings"], async (ctx) => {
    const { target } = await parseTarget(ctx);
    const who = target ?? (ctx.user ? await ctx.store.getUser(ctx.user.id) : null);
    if (!who || !ctx.chat) return;
    const warnings = await ctx.store.warningsFor(ctx.chat.id, who.id);
    if (warnings.length === 0) {
      await say(ctx, `${mention(who)} has no warnings here.`);
      return;
    }
    const lines = warnings.map((w, i) => `${i + 1}. ${esc(w.reason)} <i>(${new Date(w.at * 1000).toISOString().slice(0, 10)})</i>`);
    await say(ctx, `⚠️ <b>Warnings for ${esc(who.firstName)}</b>\n${lines.join("\n")}`);
  });

  bot.command(["unwarn", "clearwarns"], async (ctx) => {
    if (!inGroup(ctx)) return;
    if (!(await requirePerm(ctx, "moderate"))) return;
    const { target } = await parseTarget(ctx);
    if (!target || !ctx.chat) return;
    await ctx.store.clearWarnings(ctx.chat.id, target.id);
    await say(ctx, `Warnings cleared for ${mention(target)}.`);
  });

  bot.command("setwarns", async (ctx) => {
    if (!inGroup(ctx)) return;
    if (!(await requirePerm(ctx, "moderate"))) return;
    const limit = Number(cmdArgs(ctx).split(/\s+/)[0]);
    if (!Number.isInteger(limit) || limit < 1 || limit > 20) {
      await say(ctx, "Usage: <code>/setwarns &lt;1-20&gt;</code>");
      return;
    }
    const group = await ensureGroup(ctx.store, ctx.chat!.id, ctx.chat!.title ?? "");
    await ctx.store.patchGroup(group.chatId, { warnLimit: limit });
    await say(ctx, `⚠️ Warn limit set to <b>${limit}</b> (auto-ban at limit).`);
  });

  bot.command("pin", async (ctx) => {
    if (!inGroup(ctx)) return;
    if (!(await requirePerm(ctx, "moderate"))) return;
    const reply = ctx.message?.reply_to_message;
    if (!reply) {
      await say(ctx, "Reply to the message to pin with /pin.");
      return;
    }
    await ctx.api.pinChatMessage(ctx.chat!.id, reply.message_id, { disable_notification: true });
    await say(ctx, "📌 Pinned.");
  });

  bot.command("purge", async (ctx) => {
    if (!inGroup(ctx)) return;
    if (!(await requirePerm(ctx, "moderate"))) return;
    const count = Math.min(50, Math.max(1, Number(cmdArgs(ctx).split(/\s+/)[0]) || 10));
    const targetId = ctx.message?.reply_to_message?.message_id ?? ctx.message?.message_id;
    if (!targetId) return;
    let deleted = 0;
    for (let id = targetId; id > targetId - count - 1 && id > 0; id -= 1) {
      try {
        await ctx.api.deleteMessage(ctx.chat!.id, id);
        deleted += 1;
      } catch {
        // messages older than 48h or not deletable — keep going
      }
    }
    await say(ctx, `🧹 Deleted up to ${deleted} messages. (Bot needs “delete messages” admin rights for others' messages.)`);
  });

  bot.command(["lock", "unlock"], async (ctx) => {
    if (!inGroup(ctx)) return;
    if (!(await requirePerm(ctx, "moderate"))) return;
    const locked = ctx.message?.text?.startsWith("/lock") ?? false;
    const group = await ensureGroup(ctx.store, ctx.chat!.id, ctx.chat!.title ?? "");
    try {
      await ctx.api.setChatPermissions(ctx.chat!.id, { can_send_messages: !locked });
      await ctx.store.patchGroup(group.chatId, { locked });
      await say(ctx, locked ? "🔒 Chat locked — only admins can send messages." : "🔓 Chat unlocked.");
    } catch {
      await say(ctx, "❌ I need the “restrict members” admin permission to lock the chat.");
    }
  });

  bot.command(["tagall", "all", "mentionall"], async (ctx) => {
    if (!ctx.chat || ctx.chat.type === "private") return;
    if (!(await requirePerm(ctx, "moderate", "Only moderators can tagall."))) return;
    const last = tagallCooldown.get(ctx.chat.id) ?? 0;
    const now = Math.floor(Date.now() / 1000);
    if (now - last < 60) {
      await say(ctx, `⏳ Tagall cooldown — try again in ${60 - (now - last)}s.`);
      return;
    }
    tagallCooldown.set(ctx.chat.id, now);
    const members = await ctx.store.listMembers(ctx.chat.id, 40);
    if (members.length === 0) {
      await say(ctx, "No tracked members yet — chat here first so I learn who's around.");
      return;
    }
    const note = cmdArgs(ctx);
    const mentions = members.map((m) => mention({ id: m.userId, firstName: m.firstName })).join(" ");
    await ctx.api.sendMessage(ctx.chat.id, `${note ? `${esc(note)}\n` : ""}${mentions} <i>({n} online)</i>`.replace("{n}", String(members.length)), {
      parse_mode: "HTML",
      link_preview_options: { is_disabled: true },
    });
  });

  bot.command("setwelcome", async (ctx) => {
    if (!inGroup(ctx)) return;
    if (!(await requirePerm(ctx, "moderate"))) return;
    const text = cmdArgs(ctx);
    const group = await ensureGroup(ctx.store, ctx.chat!.id, ctx.chat!.title ?? "");
    if (!text) {
      await say(ctx, group.welcome ? `👋 Current welcome:\n${esc(group.welcome)}` : "No welcome set. Usage: <code>/setwelcome Welcome {name}!</code> — placeholders: {name} {username} {chat}. Use <code>/setwelcome clear</code> to remove.");
      return;
    }
    await ctx.store.patchGroup(group.chatId, { welcome: text === "clear" ? "" : text });
    await say(ctx, text === "clear" ? "Welcome cleared." : "👋 Welcome message saved.");
  });

  bot.on("message:new_chat_members", async (ctx) => {
    if (!ctx.chat || ctx.chat.type === "private") return;
    const now = Math.floor(Date.now() / 1000);
    for (const member of ctx.message.new_chat_members) {
      if (member.is_bot) continue;
      await ensureUser(ctx.store, member, now);
      await ctx.store.trackMember(ctx.chat.id, member.id, member.username ?? null, member.first_name ?? "", now);
    }
    const group = await ctx.store.getGroup(ctx.chat.id);
    if (!group?.welcome) return;
    for (const member of ctx.message.new_chat_members) {
      if (member.is_bot) continue;
      const filled = group.welcome
        .replaceAll("{name}", mention({ id: member.id, firstName: member.first_name ?? "collector" }))
        .replaceAll("{username}", member.username ? `@${member.username}` : member.first_name ?? "")
        .replaceAll("{chat}", esc(ctx.chat.title ?? "the group"));
      await ctx.api.sendMessage(ctx.chat.id, filled, { parse_mode: "HTML" }).catch(() => undefined);
    }
  });

}
