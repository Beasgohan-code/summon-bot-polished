import { createHash, createHmac } from "node:crypto";
import { describe, expect, it } from "vitest";
import { handleApi, validateInitData } from "../src/webapp.js";
import { MemoryStore } from "../src/store/memory.js";
import type { Env } from "../src/env.js";

const TOKEN = "999:test-token";
const T = 1_730_000_000;

function signInitData(user: object, authDate: number, token = TOKEN): string {
  const params = new URLSearchParams();
  params.set("auth_date", String(authDate));
  params.set("query_id", "AAE1");
  params.set("user", JSON.stringify(user));
  const pairs: [string, string][] = [];
  params.forEach((value, key) => pairs.push([key, value]));
  const check = pairs
    .sort(([a], [b]) => (a < b ? -1 : 1))
    .map(([k, v]) => `${k}=${v}`)
    .join("\n");
  const secret = createHash("sha256").update(token).digest();
  const hash = createHmac("sha256", secret).update(check).digest("hex");
  params.set("hash", hash);
  return params.toString();
}

function env(): Env {
  return { BOT_TOKEN: TOKEN, DB: {} as D1Database } as unknown as Env;
}

describe("Mini App initData", () => {
  it("accepts a correctly signed payload", async () => {
    const raw = signInitData({ id: 777, first_name: "Ada", username: "ada" }, T);
    const valid = await validateInitData(raw, TOKEN, 24 * 3600, T + 10);
    expect(valid?.user.id).toBe(777);
  });

  it("rejects tampered and expired payloads", async () => {
    const raw = signInitData({ id: 777, first_name: "Ada" }, T);
    const tampered = raw.replace("Ada", "Mallory");
    expect(await validateInitData(tampered, TOKEN, 24 * 3600, T + 10)).toBeNull();
    expect(await validateInitData(raw, TOKEN, 24 * 3600, T + 25 * 3600)).toBeNull();
    expect(await validateInitData(raw, "wrong-token", 24 * 3600, T + 10)).toBeNull();
  });

  it("/api/me derives identity from the signature only", async () => {
    const store = new MemoryStore();
    const raw = signInitData({ id: 778, first_name: "Grace", username: "grace" }, Math.floor(Date.now() / 1000));
    const req = new Request("https://worker.example/api/me", {
      headers: { authorization: `tma ${raw}` },
    });
    const res = await handleApi(req, env(), store);
    expect(res?.status).toBe(200);
    const body = await res!.json() as { id: number; firstName: string };
    expect(body.id).toBe(778);
    expect(body.firstName).toBe("Grace");

    const bad = await handleApi(
      new Request("https://worker.example/api/me?id=1"),
      env(), store,
    );
    expect(bad?.status).toBe(401);
  });
});
