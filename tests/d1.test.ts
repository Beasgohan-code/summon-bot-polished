// Runs the REAL D1Store SQL against a local SQLite database built from
// migrations/0001_init.sql (via Node's built-in sqlite), so a typo'd column
// in a query fails the suite instead of failing in production.

import { readFileSync } from "node:fs";
import { createRequire } from "node:module";

type SqliteDb = {
  prepare(sql: string): {
    get(...params: never[]): unknown;
    all(...params: never[]): unknown[];
    run(...params: never[]): { changes: number | bigint; lastInsertRowid: number | bigint };
  };
  exec(sql: string): void;
};
import { describe, expect, it } from "vitest";
import { D1Store } from "../src/store/d1.js";
import { CATALOGUE, ensureSeeded } from "../src/seed.js";
import {
  claimDaily, createAuction, ensureUser, placeBid, settleDueAuctions,
} from "../src/services.js";

class Stmt {
  constructor(
    private db: SqliteDb,
    private sql: string,
    private params: unknown[] = [],
  ) {}
  bind(...params: unknown[]): Stmt {
    return new Stmt(this.db, this.sql, params);
  }
  async first<T>(): Promise<T | null> {
    const row = this.db.prepare(this.sql).get(...(this.params as never[])) as T | undefined;
    return row ?? null;
  }
  async all<T>(): Promise<{ results: T[] }> {
    const rows = this.db.prepare(this.sql).all(...(this.params as never[])) as T[];
    return { results: rows };
  }
  async run(): Promise<{ meta: { changes: number; last_row_id: number } }> {
    const res = this.db.prepare(this.sql).run(...(this.params as never[]));
    return { meta: { changes: Number(res.changes), last_row_id: Number(res.lastInsertRowid) } };
  }
}

class FakeD1 {
  constructor(private db: SqliteDb) {}
  prepare(sql: string): Stmt {
    return new Stmt(this.db, sql);
  }
  async batch(stmts: Stmt[]): Promise<unknown[]> {
    const out = [];
    for (const stmt of stmts) out.push(await stmt.run());
    return out;
  }
}

function makeStore(): D1Store {
  // createRequire: older Vite/Vitest transforms mishandle the node:sqlite
  // specifier as a bare "sqlite" module at load time.
  const requireFn = createRequire(import.meta.url);
  const sqlite = requireFn("node:sqlite") as {
    DatabaseSync: new (path: string) => SqliteDb;
  };
  const db = new sqlite.DatabaseSync(":memory:");
  const sql = readFileSync(new URL("../migrations/0001_init.sql", import.meta.url), "utf8");
  db.exec(sql);
  return new D1Store(new FakeD1(db) as unknown as D1Database);
}

const T0 = 1_730_000_000;

describe("D1Store against the real schema", () => {
  it("seeds, persists users, and pays the daily", async () => {
    const store = await makeStore();
    await ensureSeeded(store);
    expect(await store.countCharacters()).toBe(CATALOGUE.length);
    const user = await ensureUser(store, { id: 5, first_name: "Ada", username: "ada" }, T0);
    expect(user.balance).toBe(500);
    const result = await claimDaily(store, user, T0);
    expect(result.status).toBe("ok");
    const fresh = await store.getUser(5);
    expect(fresh?.balance).toBe(5500);
    expect(fresh?.username).toBe("ada");
    expect((await store.getUserByUsername("@ADA"))?.id).toBe(5);
    // update-id idempotency is SQL-backed too
    expect(await store.markUpdate(123)).toBe(true);
    expect(await store.markUpdate(123)).toBe(false);
  });

  it("runs an auction end-to-end on SQL", async () => {
    const store = await makeStore();
    await ensureSeeded(store);
    const seller = await ensureUser(store, { id: 10, first_name: "Seller" }, T0);
    const buyer = await ensureUser(store, { id: 11, first_name: "Buyer" }, T0);
    await store.patchUser(11, { balance: 1_000_000 });
    const chars = await store.listCharacters();
    const card = await store.addCard({
      userId: 10, characterId: chars[0].id, source: "spawn", locked: false, obtainedAt: T0,
    });
    const created = await createAuction(store, seller, card.id, 10_000, T0);
    expect(created.status).toBe("ok");
    if (created.status !== "ok") return;
    const freshBuyer = (await store.getUser(11))!;
    expect((await placeBid(store, freshBuyer, created.auction.id, 25_000, T0 + 10)).status).toBe("ok");
    const settled = await settleDueAuctions(store, T0 + 24 * 3600 + 60);
    expect(settled).toHaveLength(1);
    expect((await store.getCard(card.id))?.userId).toBe(11);
    expect((await store.getUser(10))?.balance).toBe(seller.balance + 25_000);
    void buyer;
  });

  it("enforces one-use-per-user codes in SQL", async () => {
    const store = await makeStore();
    await store.addCode({ code: "X1", coins: 100, characterId: null, usesLeft: 5 });
    expect(await store.tryUseCode("X1", 1)).toBe(true);
    expect(await store.tryUseCode("X1", 1)).toBe(false);
    expect(await store.tryUseCode("X1", 2)).toBe(true);
    expect((await store.getCode("X1"))?.usesLeft).toBe(3);
  });
});
