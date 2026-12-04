"use client";

// Desktop sidebar (FIN-10): wordmark, Pay someone, Home (with the
// needs-purpose count), Activity, Shared, Ask Fintra, Settings, a small
// "Shared this month" card, and the account menu.

import Link from "next/link";
import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import { LogOut, Settings as SettingsIcon } from "lucide-react";
import { cn } from "@/lib/utils";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useAuth } from "@/components/auth/AuthProvider";
import { getUserDisplay } from "@/utils/userDisplay";
import { NAV_TABS, isActive, useNeedsPurposeCount } from "./nav";
import { OPEN_PAY_SOMEONE } from "@/components/pay/PaySomeoneDialog";

const inr = (n: number) => `₹${Math.round(Math.abs(n)).toLocaleString("en-IN")}`;

export function Sidebar() {
  const pathname = usePathname();
  const { user, signOut } = useAuth();
  const needsPurpose = useNeedsPurposeCount();
  const [shared, setShared] = useState<{ fronted: number; gotBack: number } | null>(null);

  useEffect(() => {
    const load = () =>
      fetch("/api/shared", { cache: "no-store" })
        .then((r) => (r.ok ? r.json() : null))
        .then((d) => d && setShared({ fronted: d.fronted, gotBack: d.gotBack }))
        .catch(() => {});
    load();
    window.addEventListener("transaction-added", load);
    return () => window.removeEventListener("transaction-added", load);
  }, []);

  const { displayName, email, avatarUrl, initials } = getUserDisplay(user);
  const items = [
    ...NAV_TABS.map((t) => ({ name: "desktopName" in t ? t.desktopName : t.name, href: t.href, icon: t.icon })),
    { name: "Settings", href: "/settings", icon: SettingsIcon },
  ];

  return (
    <aside
      className="hidden lg:flex sticky top-0 h-screen w-[248px] shrink-0 flex-col gap-5 border-r border-[var(--hairline)] bg-[var(--surface)] px-[18px] py-6"
      aria-label="Sidebar navigation"
    >
      <Link href="/dashboard" className="flex items-center gap-2.5 px-1">
        <span aria-hidden className="flex h-[38px] w-[38px] items-center justify-center rounded-xl bg-[var(--brand)] text-xl font-extrabold text-[var(--primary-foreground)]">
          f
        </span>
        <span className="text-[22px] font-extrabold tracking-tight text-[var(--ink)]">Fintra</span>
      </Link>

      {/* Desktop can't open a UPI app: Pay someone shows a QR for the phone (FIN-37) */}
      <button
        onClick={() => window.dispatchEvent(new Event(OPEN_PAY_SOMEONE))}
        className="flex min-h-[52px] items-center justify-center rounded-2xl bg-[var(--brand)] text-base font-extrabold text-[var(--primary-foreground)] transition-colors hover:bg-[var(--brand-hover)]"
      >
        Pay someone
      </button>

      <nav className="flex flex-col gap-1">
        {items.map((item) => {
          const active = isActive(pathname, item.href);
          const badge = item.href === "/dashboard" && needsPurpose > 0 ? needsPurpose : 0;
          return (
            <Link
              key={item.href}
              href={item.href}
              aria-current={active ? "page" : undefined}
              className={cn(
                "flex min-h-[46px] items-center justify-between gap-2 rounded-[14px] px-3.5 text-sm font-bold transition-colors duration-150",
                active ? "bg-[var(--brand-bg)] text-[var(--brand)]" : "text-[var(--ink-2)] hover:bg-[var(--surface-2)] hover:text-[var(--ink)]"
              )}
            >
              <span className="flex items-center gap-3">
                <item.icon className="h-5 w-5 shrink-0" aria-hidden />
                {item.name}
              </span>
              {badge > 0 && (
                <span
                  className="rounded-[10px] bg-[var(--warn-bg)] px-2 py-0.5 text-xs font-extrabold text-[var(--warn-ink)]"
                  aria-label={`${badge} need a purpose`}
                >
                  {badge}
                </span>
              )}
            </Link>
          );
        })}
      </nav>

      {shared && (shared.fronted > 0 || shared.gotBack > 0) && (
        <Link href="/shared" className="flex flex-col gap-2 rounded-2xl bg-[var(--app-bg)] p-3.5 text-sm">
          <span className="text-[13px] text-[var(--ink-2)]">Shared this month</span>
          <span className="flex justify-between">
            <span>You fronted</span>
            <span className="tnum font-extrabold">{inr(shared.fronted)}</span>
          </span>
          <span className="flex justify-between">
            <span>Got back</span>
            <span className="tnum font-extrabold text-[var(--pos)]">{inr(shared.gotBack)}</span>
          </span>
        </Link>
      )}

      {/* Bottom: account menu */}
      <div className="mt-auto">
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <button className="flex w-full items-center gap-3 rounded-xl border-t border-[var(--hairline)] p-2 pt-4 text-left transition-colors duration-150 hover:bg-[var(--surface-2)]">
              <Avatar className="h-9 w-9 shrink-0 rounded-full">
                <AvatarImage src={avatarUrl} alt="" className="rounded-full" />
                <AvatarFallback className="rounded-full bg-[var(--brand-bg)] text-sm font-bold text-[var(--brand)]">
                  {initials}
                </AvatarFallback>
              </Avatar>
              <span className="flex min-w-0 flex-col">
                <span className="truncate text-sm font-bold text-[var(--ink)]">{displayName}</span>
                <span className="truncate text-xs text-[var(--ink-3)]">{email}</span>
              </span>
            </button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-[240px]">
            <DropdownMenuItem asChild className="cursor-pointer">
              <Link href="/settings">
                <SettingsIcon className="mr-2 h-4 w-4" /> Settings
              </Link>
            </DropdownMenuItem>
            <DropdownMenuItem
              className="cursor-pointer text-[var(--neg)] focus:text-[var(--neg)]"
              onClick={() => signOut()}
            >
              <LogOut className="mr-2 h-4 w-4" /> Sign out
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
    </aside>
  );
}
