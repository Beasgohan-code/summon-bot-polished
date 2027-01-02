// @ts-nocheck — owner settings: defaults, parsing, /set, the tap-then-type flow.
import { beforeEach, describe, expect, it } from "vitest";
import db from "./stubs/sdk-db.js";
import { calls, resetCalls } from "./stubs/sdk.js";
import { store } from "../tgcloud/lib/core.js";
import { getOwnerId, isOwner, metaInvalidate, OWNER_ID } from "../tgcloud/lib/config.js";
import { parseSettingValue, readSettings, saveSetting, SETTING_BY_KEY } from "../tgcloud/lib/settings.js";
import { settingsKeyboard, settingsRich } from "../tgcloud/lib/ui.js";
import { handleMessage } from "../tgcloud/lib/router.js";

const DEFAULT_OWNER = 6265999542;
const CHAT = 555;

beforeEach(async () => {
  await db.reset();
  resetCalls();
  // config.js caches meta reads for a minute; drop them so each test starts clean.
  for (const key of ["owner_id", "log_channel_id", "support_url", "webapp_url", "claim_group", "event_mult", "endtrz:key"]) metaInvalidate(key);
});

/** Every outgoing text, plain or rich. */
function sentText() {
  return calls
    .filter((c) => /send|edit/i.test(c.method))
    .map((c) => JSON.stringify(c.payload ?? {}))
    .join("\n");
}

function msg(text, from = DEFAULT_OWNER, chat = { id: CHAT, type: "private" }) {
  return { message_id: 9, date: Math.floor(Date.now() / 1000), chat, from: { id: from, first_name: "Owner", username: "owner" }, text };
}

describe("default owner", () => {
  it("is 6265999542 until the DB says otherwise", async () => {
    expect(OWNER_ID).toBe(DEFAULT_OWNER);
    expect(await getOwnerId(store)).toBe(DEFAULT_OWNER);
    expect(await isOwner(store, DEFAULT_OWNER)).toBe(true);
    expect(await isOwner(store, 7)).toBe(false);
  });

  it("a DB value overrides the default", async () => {
    await store.metaSet("owner_id", "7");
    metaInvalidate("owner_id");
    expect(await getOwnerId(store)).toBe(7);
  });
});

describe("parseSettingValue", () => {
  it("accepts whole numbers within range and rejects the rest", () => {
    expect(parseSettingValue(SETTING_BY_KEY.event_mult, "3")).toEqual({ ok: true, value: "3" });
    expect(parseSettingValue(SETTING_BY_KEY.event_mult, "1")).toEqual({ ok: true, value: "" });
    expect(parseSettingValue(SETTING_BY_KEY.event_mult, "11").ok).toBe(false);
    expect(parseSettingValue(SETTING_BY_KEY.event_mult, "2.5").ok).toBe(false);
    expect(parseSettingValue(SETTING_BY_KEY.log_channel_id, "-1001234567890")).toEqual({ ok: true, value: "-1001234567890" });
    expect(parseSettingValue(SETTING_BY_KEY.owner_id, "0").ok).toBe(false);
  });

  it("requires https links and lets most keys be cleared", () => {
    expect(parseSettingValue(SETTING_BY_KEY.support_url, "https://t.me/help/").value).toBe("https://t.me/help");
    expect(parseSettingValue(SETTING_BY_KEY.support_url, "t.me/help").ok).toBe(false);
    expect(parseSettingValue(SETTING_BY_KEY.support_url, "clear")).toEqual({ ok: true, value: "" });
    expect(parseSettingValue(SETTING_BY_KEY["endtrz:key"], "").ok).toBe(false);
  });

  it("never lets the owner id be cleared", () => {
    expect(parseSettingValue(SETTING_BY_KEY.owner_id, "clear").ok).toBe(false);
  });
});

describe("readSettings and saveSetting", () => {
  it("shows the default owner and masks the secret key", async () => {
    await saveSetting(store, "endtrz:key", "sk-secret-value");
    const rows = await readSettings(store);
    const owner = rows.find((r) => r.key === "owner_id");
    expect(owner.value).toBe(String(DEFAULT_OWNER));
    expect(owner.source).toBe("default");
    const key = rows.find((r) => r.key === "endtrz:key");
    expect(key.value).toBe("••••••");
    expect(JSON.stringify(settingsRich(rows))).not.toContain("sk-secret-value");
  });

  it("reports every setting with a tap button", async () => {
    const rows = await readSettings(store);
    expect(rows.length).toBe(9);
    const buttons = settingsKeyboard(rows).inline_keyboard.flat().map((b) => b.callback_data);
    for (const row of rows) expect(buttons).toContain(`cfg:${row.key}`);
  });
});

describe("/set and /settings", () => {
  it("lets the owner save a setting in one line", async () => {
    await handleMessage(msg("/set log_channel_id -1001234567890"), { update: { update_id: 1 } });
    expect(await store.metaGet("log_channel_id")).toBe("-1001234567890");
    expect(sentText()).toContain("Audit log channel");
  });

  it("refuses non-owners", async () => {
    await handleMessage(msg("/set event_mult 5", 7), { update: { update_id: 2 } });
    expect(await store.metaGet("event_mult")).toBeFalsy();
  });

  it("opens the settings card for the owner", async () => {
    await handleMessage(msg("/settings"), { update: { update_id: 3 } });
    expect(sentText()).toContain("Bot settings");
  });
});

describe("tap-then-type flow", () => {
  it("tapping a setting arms a prompt, and the next message saves it", async () => {
    const { handleCallback } = await import("../tgcloud/lib/callbacks.js");
    await handleCallback({
      id: "cb-1", data: "cfg:support_url", from: { id: DEFAULT_OWNER, first_name: "Owner" },
      message: { message_id: 4, chat: { id: CHAT }, text: "panel" },
    }, { update: { update_id: 4 } });
    await handleMessage(msg("https://example.org/help"), { update: { update_id: 5 } });
    expect(await store.metaGet("support_url")).toBe("https://example.org/help");
  });

  it("deletes the owner's message after a secret is saved", async () => {
    const { handleCallback } = await import("../tgcloud/lib/callbacks.js");
    await handleCallback({
      id: "cb-2", data: "cfg:endtrz:key", from: { id: DEFAULT_OWNER, first_name: "Owner" },
      message: { message_id: 4, chat: { id: CHAT }, text: "panel" },
    }, { update: { update_id: 6 } });
    resetCalls();
    await handleMessage(msg("sk-test-123"), { update: { update_id: 7 } });
    expect(await store.metaGet("endtrz:key")).toBe("sk-test-123");
    expect(calls.some((c) => c.method === "deleteMessage")).toBe(true);
  });
});

describe("image host keys", () => {
  it("ImgBB and Endtrz keys are secrets: accepted, stored, and never echoed", () => {
    for (const key of ["imgbb:keys", "endtrz:key"]) {
      const setting = SETTING_BY_KEY[key];
      expect(setting.kind).toBe("secret");
      expect(parseSettingValue(setting, "abc123,def456")).toEqual({ ok: true, value: "abc123,def456" });
      expect(parseSettingValue(setting, "clear")).toEqual({ ok: true, value: "" });
    }
  });
});
