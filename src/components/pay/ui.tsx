"use client"

// Shared building blocks for the pay screens (FIN-41), from the redesign's
// pay-flow artboards: a brand-blue hero, a page-coloured sheet with 26px top
// corners, the amount keypad, and the 56px primary button.

import { Delete } from "lucide-react"

/** Full-height pay screen: blue hero on top, sheet below (sheet scrolls). */
export function PayScreen({ hero, children, footer }: { hero: React.ReactNode; children?: React.ReactNode; footer?: React.ReactNode }) {
  return (
    <div className="mx-auto flex min-h-full max-w-md flex-col bg-[var(--brand)] lg:my-8 lg:min-h-0 lg:overflow-hidden lg:rounded-[28px]">
      <div className="text-[var(--primary-foreground)]">{hero}</div>
      <div className="flex flex-1 flex-col rounded-t-[26px] bg-[var(--app-bg)] text-[var(--ink)]">
        <div className="flex flex-1 flex-col gap-3 px-5 pb-3 pt-4">{children}</div>
        {footer && <div className="sticky bottom-0 bg-[var(--app-bg)] px-5 pb-[calc(1rem+env(safe-area-inset-bottom))] pt-2">{footer}</div>}
      </div>
    </div>
  )
}

/** Centred result screen (confirm, logged, failed). */
export function CenterScreen({ children }: { children: React.ReactNode }) {
  return <div className="mx-auto flex min-h-full max-w-md flex-col justify-center gap-4 px-5 py-6">{children}</div>
}

export function BigButton({
  children,
  onClick,
  disabled,
  variant = "primary",
  type = "button",
}: {
  children: React.ReactNode
  onClick?: () => void
  disabled?: boolean
  variant?: "primary" | "secondary"
  type?: "button" | "submit"
}) {
  return (
    <button
      type={type}
      onClick={onClick}
      disabled={disabled}
      className={
        variant === "primary"
          ? "min-h-14 w-full rounded-2xl bg-[var(--brand)] px-4 text-[17px] font-extrabold text-[var(--primary-foreground)] transition-opacity disabled:opacity-40"
          : "min-h-[52px] w-full rounded-2xl border border-[var(--hairline-strong)] bg-[var(--surface)] px-4 text-base font-bold text-[var(--ink)] disabled:opacity-40"
      }
    >
      {children}
    </button>
  )
}

/** White summary card (amount, what · who, category · today). */
export function SummaryCard({ label, amount, line1, line2 }: { label?: string; amount: string; line1: string; line2?: string }) {
  return (
    <div className="flex flex-col gap-1 rounded-[20px] border border-[var(--hairline)] bg-[var(--surface)] p-[18px]">
      {label && <span className="text-[13px] text-[var(--ink-2)]">{label}</span>}
      <span className="tnum text-[32px] font-extrabold tracking-tight text-[var(--ink)]">{amount}</span>
      <span className="text-[15px] font-semibold text-[var(--ink)]">{line1}</span>
      {line2 && <span className="text-[13px] text-[var(--ink-2)]">{line2}</span>}
    </div>
  )
}

const KEYS = ["1", "2", "3", "4", "5", "6", "7", "8", "9", ".", "0", "del"]

/** Amount keypad (phone). Keeps at most 2 decimals and 6 whole digits. */
export function Keypad({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  function press(k: string) {
    if (k === "del") return onChange(value.slice(0, -1))
    if (k === ".") return onChange(value.includes(".") ? value : (value || "0") + ".")
    const [whole, frac] = value.split(".")
    if (frac !== undefined && frac.length >= 2) return
    if (frac === undefined && whole.length >= 6) return
    onChange(value === "0" ? k : value + k)
  }
  return (
    <div className="grid grid-cols-3 gap-1.5 lg:hidden">
      {KEYS.map((k) => (
        <button
          key={k}
          type="button"
          onClick={() => press(k)}
          aria-label={k === "del" ? "Delete" : k === "." ? "Decimal point" : k}
          className="flex h-[46px] items-center justify-center rounded-xl bg-[var(--surface)] text-[22px] font-bold text-[var(--ink)] active:bg-[var(--surface-2)]"
        >
          {k === "del" ? <Delete className="h-5 w-5" aria-hidden /> : k}
        </button>
      ))}
    </div>
  )
}

/** Row that opens a picker: label on the left, value + chevron on the right. */
export function PickerRow({ label, value, onClick, muted }: { label: string; value: string; onClick: () => void; muted?: boolean }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="flex min-h-[52px] items-center justify-between gap-3 rounded-2xl border border-[var(--hairline)] bg-[var(--surface)] px-4 text-left"
    >
      <span className="text-sm font-bold text-[var(--ink)]">{label}</span>
      <span className={`flex min-w-0 items-center gap-1.5 truncate text-sm font-semibold ${muted ? "text-[var(--brand)]" : "text-[var(--ink-2)]"}`}>
        {value}
        <span aria-hidden className="text-[var(--ink-3)]">›</span>
      </span>
    </button>
  )
}
