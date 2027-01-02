// @ts-nocheck — /start Language button and picker, and /find's next-ID card.
import { beforeEach, describe, expect, it } from "vitest";
import db from "./stubs/sdk-db.js";
import { calls, resetCalls } from "./stubs/sdk.js";
import { store } from "../tgcloud/lib/core.js";
import { getUserLang } from "../tgcloud/lib/core.js";
import { metaInvalidate, OWNER_ID } from "../tgcloud/lib/config.js";
import { languageName, LANGUAGES } from "../tgcloud/lib/i18n.js";
import { startKeyboard, languagePickerKeyboard, nextIdRich } from "../tgcloud/lib/ui.js";

const CHAT = 557;

beforeEach(async () => {
  await db.reset();
  resetCalls();
  metaInvalidate("owner_id");
});

async function press(data) {
  const { handleCallback } = await import("../tgcloud/lib/callbacks.js");
  await handleCallback({ id: `cb-${data}`, data, from: { id: OWNER_ID, first_name: "Owner" }, message: { message_id: 4, chat: { id: CHAT }, text: "panel" } }, { update: { update_id: Math.floor(Math.random() * 1e9) } });
}

function sentText() {
  return calls.filter((c) => /send|edit/i.test(c.method)).map((c) => JSON.stringify(c.payload ?? {})).join("\n");
}

describe("language picker", () => {
  it("names the current language on the /start button", () => {
    const kb = startKeyboard({ botUsername: "summonbot", supportUrl: "", updatesUrl: "", ownerId: 0, languageLabel: languageName("hi") });
    expect(kb.inline_keyboard[1].map((b) => b.text)).toEqual(["Help", "Language (हिन्दी)"]);
    expect(kb.inline_keyboard[1][1].callback_data).toBe("lang:open");
  });

  it("opens a picker with every language, and saves the chosen one", async () => {
    await press("lang:open");
    expect(sentText()).toContain("Language");
    const kb = languagePickerKeyboard("en", LANGUAGES);
    expect(kb.inline_keyboard.map((r) => r[0].callback_data)).toEqual(LANGUAGES.map((l) => `lang:set:${l.code}`));
    await press("lang:set:ml");
    expect(await getUserLang(OWNER_ID)).toBe("ml");
  });

  it("ignores a language that is not in the list", async () => {
    await press("lang:set:xx");
    expect(await getUserLang(OWNER_ID)).toBeFalsy();
  });
});

describe("/find next character ID", () => {
  it("shows the ID after the highest one in use", async () => {
    expect(nextIdRich(7)).toContain("#7");
    expect(nextIdRich(7)).toContain("Next character ID");
  });
});
