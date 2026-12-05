import { defineConfig } from "@playwright/test";

// End-to-end tests (FIN-12): the real app against a local Supabase, signed in
// as the seed's local-only test user. Never pointed at prod.
//
//   npx supabase start            (local database with migrations + seed)
//   npm run build && npm run e2e  (starts the app on :3000)
//
// CI: .github/workflows/e2e.yml.

const baseURL = process.env.E2E_BASE_URL ?? "http://127.0.0.1:3000";

export default defineConfig({
  testDir: "e2e",
  // The flows share one user and build on each other's totals.
  fullyParallel: false,
  workers: 1,
  retries: process.env.CI ? 1 : 0,
  timeout: 60_000,
  expect: { timeout: 10_000 },
  reporter: process.env.CI ? [["list"], ["html", { open: "never" }]] : "list",
  use: {
    baseURL,
    // Desktop width: the amount is a typed field there (phones use the keypad).
    // Desktop user agent on purpose: an Android one would try to open UPI apps.
    viewport: { width: 1280, height: 900 },
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
  },
  projects: [
    { name: "setup", testMatch: /global\.setup\.ts/ },
    { name: "flows", dependencies: ["setup"], use: { storageState: "e2e/.auth/user.json" } },
  ],
  webServer: process.env.E2E_BASE_URL
    ? undefined
    : { command: "npm run start", url: baseURL, reuseExistingServer: !process.env.CI, timeout: 120_000 },
});
