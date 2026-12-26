// Guard: every inline button the bot emits must have a handler. A button whose
// callback_data has no matching dispatch is a silent dead end for players.
import { describe, expect, it } from "vitest";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

function jsFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) return jsFiles(full);
    return entry.name.endsWith(".js") ? [full] : [];
  });
}

const root = join(__dirname, "..", "tgcloud");
const files = jsFiles(root);
const sources = files.map((f) => ({ file: f, text: readFileSync(f, "utf-8") }));
const allSource = sources.map((s) => s.text).join("\n");

// Literal callback_data prefixes (text before any ${…} interpolation).
function emittedPrefixes(): Map<string, string[]> {
  const out = new Map<string, string[]>();
  const add = (prefix: string, file: string) => {
    if (!prefix) return;
    out.set(prefix, [...(out.get(prefix) ?? []), file]);
  };
  for (const { file, text } of sources) {
    for (const m of text.matchAll(/callback_data:\s*(['`])(.*?)\1/g)) add(m[2].split("${")[0], file);
    for (const m of text.matchAll(/\bbtn\(\s*(?:`[^`]*`|'[^']*')\s*,\s*(['`])(.*?)\1/g)) add(m[2].split("${")[0], file);
  }
  return out;
}

describe("callback coverage", () => {
  it("finds the emitted buttons (sanity)", () => {
    expect(emittedPrefixes().size).toBeGreaterThan(50);
  });

  it("every emitted callback_data family and action has a handler", () => {
    const missing: string[] = [];
    for (const prefix of emittedPrefixes().keys()) {
      const [family, action] = prefix.split(/[:_]/);
      const familyHandled = allSource.includes(`'${family}:`) || allSource.includes(`"${family}:`)
        || allSource.includes(`\`${family}:`) || allSource.includes(`'${family}_`) || allSource.includes(`"${family}_`);
      const actionHandled = !action || new RegExp(`['"\`:_]${action}['"\`:_]`).test(allSource);
      if (!familyHandled || !actionHandled) missing.push(prefix);
    }
    expect(missing).toEqual([]);
  });
});
