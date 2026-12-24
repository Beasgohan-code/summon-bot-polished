import { describe, expect, it } from "vitest";
import worker from "../src/index.js";
import type { Env } from "../src/env.js";

function env(over: Partial<Env> = {}): Env {
  return {
    BOT_TOKEN: "999:test-token",
    WEBHOOK_SECRET: "wh-secret",
    SETUP_SECRET: "setup-secret",
    OWNER_ID: "1",
    DB: {} as D1Database,
    ...over,
  } as Env;
}

describe("worker routes", () => {
  it("serves /health", async () => {
    const res = await (worker as unknown as { fetch(r: Request, e: Env): Promise<Response> })
      .fetch(new Request("https://x.example/health"), env());
    expect(res.status).toBe(200);
    const body = await res.json() as { ok: boolean; service: string };
    expect(body.ok).toBe(true);
    expect(body.service).toBe("fiona-waifu");
  });

  it("rejects webhooks with a bad secret before touching the bot", async () => {
    const res = await (worker as unknown as { fetch(r: Request, e: Env): Promise<Response> }).fetch(
      new Request("https://x.example/webhook", {
        method: "POST",
        headers: { "content-type": "application/json", "x-telegram-bot-api-secret-token": "wrong" },
        body: JSON.stringify({ update_id: 1 }),
      }),
      env(),
    );
    expect(res.status).toBe(401);
  });

  it("rejects /setup without the setup secret", async () => {
    const res = await (worker as unknown as { fetch(r: Request, e: Env): Promise<Response> })
      .fetch(new Request("https://x.example/setup"), env());
    expect(res.status).toBe(401);
  });
});
