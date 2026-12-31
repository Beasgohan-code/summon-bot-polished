// @ts-nocheck — Owner "Action result" card after a backup: says what ran, and that restart is not available.
import { describe, expect, it } from "vitest";
import { backupResultRich } from "../tgcloud/lib/ui.js";

describe("backup action result", () => {
  it("names the file and size, and states that no restart ran", () => {
    const md = backupResultRich({ filename: "summon-backup-2026-12-25.json", kib: "12.5" });
    expect(md).toContain("#### ✅ Action result");
    expect(md).toContain("`summon-backup-2026-12-25.json` (12.5 KiB)");
    expect(md).toContain("Restart is not available on this host");
  });
});
