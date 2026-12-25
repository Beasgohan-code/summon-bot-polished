import { defineConfig } from "vitest/config";
import { fileURLToPath } from "node:url";

export default defineConfig({
  resolve: {
    alias: {
      // The tgcloud runtime injects `sdk`; tests stub it so the pure plugin
      // logic (fonts, WordSeek rules) can be unit-tested off-platform.
      "sdk/db": fileURLToPath(new URL("./tests/stubs/sdk-db.js", import.meta.url)),
      sdk: fileURLToPath(new URL("./tests/stubs/sdk.js", import.meta.url)),
    },
  },
  test: {
    environment: "node",
    include: ["tests/**/*.test.ts"],
  },
});
