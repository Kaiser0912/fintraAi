"use client";

// Top bar. Phone: page title, "add by hand" and the avatar (Settings lives
// behind it, FIN-10); Settings itself gets a back arrow. Desktop: greeting,
// quick add / search and the theme toggle (navigation is in the sidebar).

import Link from "next/link";
import { useEffect, useState } from "react";
import { ArrowLeft, Plus, Search } from "lucide-react";
import { usePathname, useRouter } from "next/navigation";
import { ThemeToggle } from "@/components/navbar/ThemeToggle";
import { useAuth } from "@/components/auth/AuthProvider";
import { getUserDisplay } from "@/utils/userDisplay";
import { useQuickAdd } from "@/components/common/QuickAddProvider";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { pageTitle } from "./nav";

export function Header() {
  const pathname = usePathname();
  const router = useRouter();
  const { user } = useAuth();
  const { openPalette, openAdd } = useQuickAdd();

  // The shortcut is Ctrl+K everywhere except Apple platforms — show the key
  // the user actually has. Detected after mount to avoid hydration mismatch.
  const [isMac, setIsMac] = useState(false);
  useEffect(() => {
    setIsMac(/Mac|iP(hone|ad|od)/.test(navigator.platform ?? navigator.userAgent));
  }, []);

  const title = pageTitle(pathname);
  const onSettings = pathname.startsWith("/settings") || pathname.startsWith("/labs");
  const { firstName, avatarUrl, initials } = getUserDisplay(user);

  const greeting = (() => {
    const hour = new Date().getHours();
    if (hour < 12) return "Good morning";
    if (hour < 17) return "Good afternoon";
    return "Good evening";
  })();

  return (
    <header
      className={`sticky top-0 z-10 h-16 w-full items-center justify-between border-b border-[var(--hairline)] bg-[var(--app-bg)]/90 px-4 backdrop-blur-md lg:flex lg:h-[72px] lg:border-b-0 lg:px-8 ${
        // Pay screens are full-bleed on phones (own back buttons), like the prototype.
        pathname.startsWith("/pay") ? "hidden" : "flex"
      }`}
    >
      <div className="flex min-w-0 items-center gap-2">
        {onSettings && (
          <button
            onClick={() => (window.history.length > 1 ? router.back() : router.push("/dashboard"))}
            aria-label="Back"
            className="-ml-2 flex h-10 w-10 items-center justify-center rounded-full text-[var(--ink-2)] hover:bg-[var(--surface-2)] lg:hidden"
          >
            <ArrowLeft className="h-5 w-5" aria-hidden />
          </button>
        )}
        {/* Mobile: page title (pages hide their own h1 below lg). Desktop: greeting —
            each page renders its own h1, so no duplicate titles. */}
        <h1 className="truncate text-xl font-extrabold tracking-tight text-[var(--ink)] lg:hidden">{title}</h1>
        <p className="hidden text-sm text-[var(--ink-2)] lg:block">
          {greeting}
          {firstName ? `, ${firstName}` : ""}
        </p>
      </div>

      <div className="flex items-center gap-2 sm:gap-3">
        {/* Quick-add / command palette — desktop affordance */}
        <button
          onClick={openPalette}
          className="hidden min-h-11 cursor-pointer items-center gap-2 rounded-lg border border-[var(--hairline-strong)] px-3 text-sm text-[var(--ink-2)] transition-colors duration-150 ease-out hover:border-[var(--ink-3)] hover:text-[var(--ink)] lg:flex"
          aria-label="Open quick add and search"
        >
          <Search className="h-4 w-4" aria-hidden />
          <span className="hidden md:inline">Quick add</span>
          <kbd className="rounded border border-[var(--hairline)] px-1.5 py-0.5 text-[10px] font-medium text-[var(--ink-3)]">
            {isMac ? "⌘K" : "Ctrl K"}
          </kbd>
        </button>
        <div className="hidden lg:block">
          <ThemeToggle />
        </div>

        {/* Phone: add by hand + avatar (→ Settings) */}
        {!onSettings && (
          <>
            <button
              onClick={() => openAdd("expense")}
              aria-label="Add by hand"
              className="flex h-10 w-10 items-center justify-center rounded-full border border-[var(--hairline-strong)] bg-[var(--surface)] text-[var(--ink-2)] lg:hidden"
            >
              <Plus className="h-5 w-5" aria-hidden />
            </button>
            <Link href="/settings" aria-label="Settings" className="lg:hidden">
              <Avatar className="h-10 w-10 rounded-full">
                <AvatarImage src={avatarUrl} alt="" className="rounded-full" />
                <AvatarFallback className="rounded-full bg-[var(--brand-bg)] text-sm font-bold text-[var(--brand)]">
                  {initials}
                </AvatarFallback>
              </Avatar>
            </Link>
          </>
        )}
      </div>
    </header>
  );
}
