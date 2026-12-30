import type { CapacitorConfig } from "@capacitor/cli";

// Fintra Android app (FIN-6): a native shell that loads the live web app.
// Shipping a web change updates the app without a new APK. Native pieces
// (UPI result, SMS capture) are added as plugins in Sprint 4.
const config: CapacitorConfig = {
  appId: "com.fintra.app",
  appName: "Fintra",
  // Offline fallback bundled in the APK; the app itself is served from `server.url`.
  webDir: "mobile/www",
  server: {
    url: process.env.FINTRA_APP_URL ?? "https://fintra-ai-xi.vercel.app",
    cleartext: false,
    // Stay inside the app for Fintra and its Supabase auth calls.
    allowNavigation: ["fintra-ai-xi.vercel.app", "*.supabase.co"],
    // FIN-48: no connection → the bundled offline page (mobile/www) instead of
    // Android's "Webpage not available".
    errorPath: "index.html",
  },
  android: {
    allowMixedContent: false,
  },
  plugins: {
    // FIN-45: reminders use the white receipt in the status bar, tinted brand blue.
    LocalNotifications: {
      smallIcon: "ic_stat_fintra",
      iconColor: "#3355E0",
    },
  },
};

export default config;
