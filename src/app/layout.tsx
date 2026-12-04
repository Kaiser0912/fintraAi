import type { Metadata, Viewport } from "next";
import { Geist_Mono, Plus_Jakarta_Sans } from "next/font/google";
import "./globals.css";
import { Toaster } from "sonner";
import { AuthProvider } from "@/components/auth/AuthProvider";
import { ThemeProvider } from "@/components/ThemeProvider";
import { PwaInit } from "@/components/common/PwaInit";
import { NativeAuthBridge } from "@/components/common/NativeAuthBridge";
import { createClient } from "@/utils/supabase/server";

// Plus Jakarta Sans: the one typeface (body, headings, figures). FIN-5.
const jakarta = Plus_Jakarta_Sans({
  variable: "--font-jakarta",
  subsets: ["latin"],
  weight: ["400", "500", "600", "700", "800"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "Fintra — AI Finance Tracker",
  description: "Tell Fintra what you spent. It understands, logs it, and shows you exactly where your money goes.",
  applicationName: "Fintra",
  appleWebApp: {
    capable: true,
    statusBarStyle: "default",
    title: "Fintra",
  },
  icons: {
    icon: [
      { url: "/icon-192.png", sizes: "192x192", type: "image/png" },
      { url: "/icon.svg", type: "image/svg+xml" },
    ],
    apple: [{ url: "/apple-touch-icon.png", sizes: "180x180", type: "image/png" }],
  },
};

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#f5f6fb" },
    { media: "(prefers-color-scheme: dark)", color: "#0f1222" },
  ],
  width: "device-width",
  initialScale: 1,
};

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  return (
    <html lang="en" suppressHydrationWarning>
      <body
        className={`${jakarta.variable} ${geistMono.variable} antialiased`}
        suppressHydrationWarning
      >
        <AuthProvider initialUser={user}>
          <ThemeProvider>{children}</ThemeProvider>
          <Toaster richColors />
          {/* Attaches the beforeinstallprompt capture on first load */}
          <PwaInit />
          <NativeAuthBridge />
        </AuthProvider>
      </body>
    </html>
  );
}
