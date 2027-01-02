// @ts-nocheck — loads modules with query strings to simulate a runtime without process.
// The serverless runtime has no guaranteed `process`. These checks make sure the
// router still loads and the health helpers fall back when it's missing.
import { afterEach, describe, expect, it, vi } from "vitest";

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("runtime helpers", () => {
  it("return real values under Node", async () => {
    const r = await import("../tgcloud/lib/runtime.js");
    expect(r.nowMs()).toBeGreaterThan(0);
    expect(r.processVersion()).toMatch(/^v\d/);
    expect(r.memoryUsage()?.rss).toBeGreaterThan(0);
    expect(r.processUptimeSec()).toBeGreaterThanOrEqual(0);
    expect(r.cpuPercent()).toBeGreaterThanOrEqual(0);
  });

  it("fall back safely when process and performance are missing", async () => {
    vi.stubGlobal("process", undefined);
    vi.stubGlobal("performance", undefined);
    const r = await import("../tgcloud/lib/runtime.js?no-process=1");
    expect(typeof r.nowMs()).toBe("number");
    expect(r.processVersion()).toBe("n/a");
    expect(r.processUptimeSec()).toBeNull();
    expect(r.memoryUsage()).toBeNull();
    expect(r.cpuPercent()).toBeNull();
  });

  it("the router module loads without process", async () => {
    vi.stubGlobal("process", undefined);
    vi.stubGlobal("performance", undefined);
    await expect(import("../tgcloud/lib/router.js?no-process=1")).resolves.toBeTruthy();
  });
});
