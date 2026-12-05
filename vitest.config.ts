import { defineConfig } from "vitest/config";
import { fileURLToPath } from "node:url";

// Unit tests (FIN-7): `npm test`. Pure logic only, no database or browser.
export default defineConfig({
  resolve: {
    alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) },
  },
  test: {
    include: ["tests/**/*.test.ts"],
    environment: "node",
  },
});
