"use client"

// Bottom sheet on phones, centred dialog on desktop (redesign sheets:
// page-coloured, 26px top corners, 22px bold title, close button).

import { useEffect } from "react"
import { X } from "lucide-react"

export function Sheet({
  title,
  onClose,
  children,
}: {
  title: string
  onClose: () => void
  children: React.ReactNode
}) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose()
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [onClose])

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center sm:items-center">
      <button aria-label="Close" onClick={onClose} className="absolute inset-0 bg-[color-mix(in_oklab,var(--ink)_50%,transparent)]" />
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className="relative flex max-h-[92dvh] w-full max-w-md flex-col gap-3 overflow-y-auto rounded-t-[26px] bg-[var(--app-bg)] p-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))] sm:rounded-[26px]"
      >
        <div className="flex items-center justify-between">
          <h2 className="text-[22px] font-extrabold tracking-tight text-[var(--ink)]">{title}</h2>
          <button
            onClick={onClose}
            aria-label="Close"
            className="flex h-10 w-10 items-center justify-center rounded-full text-[var(--ink-2)] hover:bg-[var(--surface-2)]"
          >
            <X className="h-5 w-5" />
          </button>
        </div>
        {children}
      </div>
    </div>
  )
}

export const FIELD =
  "w-full rounded-[14px] border border-[var(--hairline-strong)] bg-[var(--surface)] px-4 py-3 text-base text-[var(--ink)] outline-none focus:border-[var(--brand)]"
export const LABEL = "text-sm font-bold text-[var(--ink)]"

/** Two-option segmented toggle (redesign style). */
export function Segmented<T extends string>({
  value,
  options,
  onChange,
}: {
  value: T
  options: { value: T; label: string }[]
  onChange: (v: T) => void
}) {
  return (
    <div className="grid grid-cols-2 gap-2 rounded-2xl bg-[var(--surface-2)] p-1">
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          aria-pressed={o.value === value}
          onClick={() => onChange(o.value)}
          className={`min-h-11 rounded-xl px-3 text-sm font-bold transition-colors ${
            o.value === value ? "bg-[var(--surface)] text-[var(--ink)] shadow-sm" : "text-[var(--ink-2)]"
          }`}
        >
          {o.label}
        </button>
      ))}
    </div>
  )
}

export function today(): string {
  const d = new Date()
  const p = (n: number) => String(n).padStart(2, "0")
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`
}

export const inr = (n: number) => `₹${n.toLocaleString("en-IN", { maximumFractionDigits: 2 })}`
export const round2 = (n: number) => Math.round(n * 100) / 100
