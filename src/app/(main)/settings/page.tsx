"use client"

// Settings (FIN-43), from the redesign prototype: white cards on the page
// background — profile, Payments, Auto-log from bank SMS, Repeats every
// month, Fintra AI, Appearance, Data, Privacy, Install, Labs — then Sign out.
// Reached from the avatar on phones.

import { useAuth } from "@/components/auth/AuthProvider"
import { ThemeToggle } from "@/components/navbar/ThemeToggle"
import { ProfileSection } from "@/components/settings/ProfileSection"
import { RecurringSection } from "@/components/settings/RecurringSection"
import { AiSettingsSection } from "@/components/settings/AiSettingsSection"
import { DataSection } from "@/components/settings/DataSection"
import { InstallSection } from "@/components/settings/InstallSection"
import { AutoLogSection } from "@/components/settings/AutoLogSection"
import { PaymentsSection } from "@/components/settings/PaymentsSection"
import { PrivacySection } from "@/components/settings/PrivacySection"
import { NotificationsSection } from "@/components/settings/NotificationsSection"
import Link from "next/link"
import { useEffect, useState } from "react"
import { isNativeApp } from "@/lib/native"
import { LogOut } from "lucide-react"

export default function SettingsPage() {
  const { signOut } = useAuth()
  const [appVersion, setAppVersion] = useState<string | null>(null)

  // Android app: which build is installed (FIN-34).
  useEffect(() => {
    if (!isNativeApp()) return
    import("@capacitor/app")
      .then(({ App }) => App.getInfo())
      .then((i) => setAppVersion(`${i.version} (build ${i.build})`))
      .catch(() => {})
  }, [])

  return (
    <div className="mx-auto max-w-3xl px-5 pb-12 pt-4 sm:px-8 lg:pb-16 lg:pt-10">
      {/* Phones get the title (and a back arrow) from the app header */}
      <h1 className="mb-6 hidden text-[26px] font-extrabold tracking-tight text-[var(--ink)] lg:block">Settings</h1>

      <div className="flex flex-col gap-3.5">
        {/* Profile — account management lives inline here, the one home for it */}
        <ProfileSection />

        <PaymentsSection />
        <AutoLogSection />
        <NotificationsSection />
        <RecurringSection />
        <AiSettingsSection />

        <Section title="Appearance">
          <Row title="Theme" desc="Light, dark, or follow your phone.">
            <ThemeToggle />
          </Row>
        </Section>

        <DataSection />
        <PrivacySection />
        <InstallSection />

        {/* Labs — test pages for features in progress (the app has no address bar) */}
        <Section title="Labs">
          <Row title="Bank SMS diagnostics" desc="What bank SMS auto-log looked at, and how Fintra read it.">
            <Link
              href="/labs/sms"
              className="inline-flex min-h-11 items-center rounded-xl border border-[var(--hairline-strong)] px-4 text-sm font-bold text-[var(--ink)] transition-colors duration-150 hover:bg-[var(--surface-2)]"
            >
              Open
            </Link>
          </Row>
        </Section>

        <button
          onClick={() => signOut()}
          className="mt-1 inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-[14px] border border-[var(--neg)] bg-transparent px-5 text-sm font-bold text-[var(--neg)] transition-colors duration-150 hover:bg-[var(--neg-bg)]"
        >
          <LogOut className="h-4 w-4" aria-hidden />
          Sign out
        </button>
      </div>

      <p className="pt-8 text-center text-xs text-[var(--ink-3)]">{appVersion ? `Fintra app ${appVersion}` : "Fintra"}</p>
    </div>
  )
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="rounded-[20px] border border-[var(--hairline)] bg-[var(--surface)] p-4 sm:p-5">
      <h2 className="mb-4 text-base font-extrabold text-[var(--ink)]">{title}</h2>
      {children}
    </section>
  )
}

function Row({ title, desc, children }: { title: string; desc: string; children: React.ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-4 py-1">
      <div className="min-w-0">
        <p className="text-sm font-bold text-[var(--ink)]">{title}</p>
        <p className="mt-0.5 text-xs text-[var(--ink-3)]">{desc}</p>
      </div>
      <div className="shrink-0">{children}</div>
    </div>
  )
}
