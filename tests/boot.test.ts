// @ts-nocheck — boot smoke test: every module under tgcloud/ must import
// cleanly and expose its entry point. `node --check` only parses a file; it
// does not resolve the import graph, so a bad specifier or a missing export
// would only surface on the deployed bot. This walks the real directory tree
// and imports each file through the same aliases the runtime uses.
import { describe, expect, it } from "vitest";
import { readdirSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const TGCLOUD = join(ROOT, "tgcloud");

function walk(dir) {
  const out = [];
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) out.push(...walk(full));
    else if (entry.endsWith(".js")) out.push(full);
  }
  return out;
}

const modules = walk(TGCLOUD).sort();

describe("tgcloud module graph", () => {
  it("finds the whole runtime tree", () => {
    expect(modules.length).toBeGreaterThan(50);
    expect(modules.some((m) => m.endsWith(join("lib", "waifuCommands.js")))).toBe(true);
    expect(modules.some((m) => m.endsWith(join("lib", "wordseek.js")))).toBe(true);
    expect(modules.some((m) => m.endsWith(join("lib", "fonts.js")))).toBe(true);
    expect(modules.some((m) => m.endsWith(join("lib", "fun.js")))).toBe(true);
    expect(modules.some((m) => m.endsWith(join("lib", "stickers.js")))).toBe(true);
    expect(modules.some((m) => m.endsWith(join("lib", "ai.js")))).toBe(true);
  });

  for (const file of modules) {
    const rel = relative(ROOT, file);
    it(`imports ${rel}`, async () => {
      const mod = await import(pathToFileURL(file).href);
      expect(mod).toBeTruthy();
      // Every runtime module must export at least one binding, otherwise the
      // file is dead weight the platform will still have to parse.
      expect(Object.keys(mod).length).toBeGreaterThan(0);
    });
  }
});
