"use client"

// Phone tab bar (FIN-10): Home, Activity, a raised Pay button, Shared, Ask.
// Active tab: brand colour with its icon in a soft pill. Hidden inside the
// pay flow and on Settings.

import Link from "next/link"
import { usePathname } from "next/navigation"
import { IndianRupee } from "lucide-react"
import { cn } from "@/lib/utils"
import { NAV_TABS, PAY_HREF, hideTabs, isActive } from "./nav"

export function BottomNav() {
  const pathname = usePathname()
  if (hideTabs(pathname)) return null

  const [home, activity, shared, ask] = NAV_TABS

  return (
    <nav
      className="lg:hidden fixed inset-x-0 bottom-0 z-40 border-t border-[var(--hairline)] bg-[var(--surface)] pb-[env(safe-area-inset-bottom)]"
      aria-label="Primary"
    >
      <div className="grid h-[78px] grid-cols-5 items-center">
        <Tab {...home} active={isActive(pathname, home.href)} />
        <Tab {...activity} active={isActive(pathname, activity.href)} />

        <div className="flex items-center justify-center">
          <Link
            href={PAY_HREF}
            aria-label="Pay"
            className="-mt-[18px] flex h-[60px] w-[60px] items-center justify-center rounded-full border-4 border-[var(--app-bg)] bg-[var(--brand)] text-[var(--primary-foreground)] shadow-[0_6px_16px_color-mix(in_oklab,var(--ink)_22%,transparent)] transition-transform duration-150 ease-out active:scale-95"
          >
            <IndianRupee className="h-6 w-6" aria-hidden />
          </Link>
        </div>

        <Tab {...shared} active={isActive(pathname, shared.href)} />
        <Tab {...ask} active={isActive(pathname, ask.href)} />
      </div>
    </nav>
  )
}

function Tab({
  name,
  href,
  icon: Icon,
  active,
}: {
  name: string
  href: string
  icon: React.ComponentType<{ className?: string }>
  active: boolean
}) {
  return (
    <Link
      href={href}
      aria-current={active ? "page" : undefined}
      className={cn(
        "flex h-full flex-col items-center justify-center gap-1 text-[11px] font-bold transition-colors duration-150 ease-out",
        active ? "text-[var(--brand)]" : "text-[var(--ink-3)]"
      )}
    >
      <span
        aria-hidden
        className={cn(
          "flex h-[30px] w-12 items-center justify-center rounded-[15px] transition-colors duration-150",
          active ? "bg-[var(--brand-bg)]" : "bg-transparent"
        )}
      >
        <Icon className="h-[22px] w-[22px]" />
      </span>
      {name}
    </Link>
  )
}
