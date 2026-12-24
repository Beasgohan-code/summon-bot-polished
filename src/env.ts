// Environment / secrets. Everything comes from Cloudflare env bindings
// (wrangler.toml [vars] for public values, `wrangler secret put` for secrets).

export interface Env {
  BOT_TOKEN: string;
  WEBHOOK_SECRET?: string;
  SETUP_SECRET?: string;
  OWNER_ID?: string;
  SUPPORT_URL?: string;
  PREMIUM_CHAT_ID?: string;
  LOG_CHANNEL_ID?: string;
  BUTTON_EMOJI_ID?: string;
  WEBAPP_URL?: string;
  DB: D1Database;
  ASSETS?: Fetcher;
}

export interface BotConfig {
  token: string;
  webhookSecret: string;
  setupSecret: string;
  ownerId: number;
  supportUrl: string;
  premiumChatId: number;
  logChannelId: number;
  buttonEmojiId: string;
  webappUrl: string;
}

function intValue(raw: string | undefined): number {
  const parsed = Number.parseInt(raw ?? "", 10);
  return Number.isFinite(parsed) ? parsed : 0;
}

export function configFromEnv(env: Env): BotConfig {
  const webhookSecret = env.WEBHOOK_SECRET ?? "";
  return {
    token: env.BOT_TOKEN ?? "",
    webhookSecret,
    setupSecret: env.SETUP_SECRET ?? webhookSecret,
    ownerId: intValue(env.OWNER_ID),
    supportUrl: (env.SUPPORT_URL ?? "").trim(),
    premiumChatId: intValue(env.PREMIUM_CHAT_ID),
    logChannelId: intValue(env.LOG_CHANNEL_ID),
    buttonEmojiId: (env.BUTTON_EMOJI_ID ?? "").trim(),
    webappUrl: (env.WEBAPP_URL ?? "").trim().replace(/\/$/, ""),
  };
}

export function isOwner(cfg: BotConfig, userId: number | undefined): boolean {
  return cfg.ownerId !== 0 && userId === cfg.ownerId;
}
