"use client"

// Pay — scan (FIN-9, restyled to the prototype in FIN-41). Reads a UPI QR with
// the camera (or a photo, or a typed UPI ID), or "Pay again" a saved payee.
// Hands the payee to the details screen.

import { useCallback, useEffect, useRef, useState } from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { Camera, ChevronRight, ImageUp, Keyboard, X } from "lucide-react"
import { decodeCanvas, decodeImageFile } from "@/lib/qrDecode"
import { isUpiId, parseUpiQr, savePayDraft, targetFromUpiId, type UpiTarget } from "@/lib/upiQr"
import { useQuickAdd } from "@/components/common/QuickAddProvider"
import { FIELD } from "@/components/shared/Sheet"

type CamState = "starting" | "scanning" | "blocked" | "unavailable"

interface Payee {
  id: string
  name: string
  upiId: string
  kind: "merchant" | "personal"
  recentPurposes: string[]
  lastPaidAt: string | null
}

function lastLine(p: Payee) {
  const purpose = p.recentPurposes[0]
  if (!p.lastPaidAt) return purpose ?? p.upiId
  const d = new Date(p.lastPaidAt)
  const days = Math.floor((Date.now() - d.getTime()) / 86_400_000)
  const when = days <= 0 ? "today" : days === 1 ? "yesterday" : days < 7 ? `${days} days ago` : d.toLocaleDateString("en-IN", { day: "numeric", month: "short" })
  return purpose ? `${purpose} · ${when}` : `Last paid ${when}`
}

export default function ScanToPayPage() {
  const router = useRouter()
  const { openAdd } = useQuickAdd()
  const videoRef = useRef<HTMLVideoElement>(null)
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const streamRef = useRef<MediaStream | null>(null)
  const doneRef = useRef(false)
  const [cam, setCam] = useState<CamState>("starting")
  const [message, setMessage] = useState<string | null>(null)
  const [manual, setManual] = useState(false)
  const [upiId, setUpiId] = useState("")
  const [name, setName] = useState("")
  const [payees, setPayees] = useState<Payee[]>([])

  useEffect(() => {
    fetch("/api/payees?limit=6", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => setPayees(d?.data ?? []))
      .catch(() => {})
  }, [])

  const stopCamera = useCallback(() => {
    streamRef.current?.getTracks().forEach((t) => t.stop())
    streamRef.current = null
  }, [])

  const accept = useCallback(
    (target: UpiTarget, payeeName?: string) => {
      if (doneRef.current) return
      doneRef.current = true
      stopCamera()
      navigator.vibrate?.(40)
      savePayDraft(target, payeeName ? { payeeName } : {})
      router.push("/pay/payee")
    },
    [router, stopCamera]
  )

  const handleText = useCallback(
    (text: string) => {
      const target = parseUpiQr(text)
      if (target) accept(target)
      else setMessage("That QR isn't a UPI payment code. Try the shop's or friend's payment QR.")
    },
    [accept]
  )

  // Camera + scan loop
  useEffect(() => {
    if (manual) return
    let cancelled = false
    let timer: ReturnType<typeof setTimeout> | undefined

    async function start() {
      if (!navigator.mediaDevices?.getUserMedia) {
        setCam("unavailable")
        return
      }
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: "environment" }, width: { ideal: 1280 }, height: { ideal: 720 } },
          audio: false,
        })
        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop())
          return
        }
        streamRef.current = stream
        const video = videoRef.current
        if (!video) return
        video.srcObject = stream
        await video.play().catch(() => {})
        setCam("scanning")
        tick()
      } catch (e) {
        const err = (e as { name?: string })?.name
        setCam(err === "NotAllowedError" || err === "SecurityError" ? "blocked" : "unavailable")
      }
    }

    let lastBad = ""
    async function tick() {
      if (cancelled || doneRef.current) return
      const video = videoRef.current
      const canvas = canvasRef.current
      if (video && canvas && video.readyState >= 2 && video.videoWidth) {
        // Decode the centre square (where the frame is drawn) at a modest size.
        const side = Math.min(video.videoWidth, video.videoHeight)
        const size = Math.min(side, 720)
        canvas.width = size
        canvas.height = size
        canvas
          .getContext("2d", { willReadFrequently: true })
          ?.drawImage(video, (video.videoWidth - side) / 2, (video.videoHeight - side) / 2, side, side, 0, 0, size, size)
        const text = await decodeCanvas(canvas)
        if (text) {
          const target = parseUpiQr(text)
          if (target) return accept(target)
          if (text !== lastBad) {
            lastBad = text
            setMessage("That QR isn't a UPI payment code. Point at a payment QR.")
          }
        }
      }
      timer = setTimeout(tick, 200)
    }

    start()
    return () => {
      cancelled = true
      if (timer) clearTimeout(timer)
      stopCamera()
    }
  }, [manual, accept, stopCamera])

  async function onPhoto(file: File | undefined) {
    if (!file) return
    setMessage(null)
    try {
      const text = await decodeImageFile(file)
      if (text) handleText(text)
      else setMessage("Couldn't find a QR in that image. Try a sharper photo or screenshot.")
    } catch {
      setMessage("Couldn't read that image.")
    }
  }

  function onManual(e: React.FormEvent) {
    e.preventDefault()
    const target = targetFromUpiId(upiId, name)
    if (target) accept(target)
  }

  function payAgain(p: Payee) {
    const target = targetFromUpiId(p.upiId, p.name)
    // A saved payee has no scanned QR, so it pays app-first (UPI ID copied).
    if (target) accept(target, p.name)
  }

  return (
    <div className="mx-auto flex min-h-full max-w-md flex-col bg-[var(--brand)] text-[var(--primary-foreground)] lg:my-8 lg:min-h-0 lg:overflow-hidden lg:rounded-[28px]">
      <div className="flex items-start justify-between gap-3 px-5 pt-[calc(22px+env(safe-area-inset-top))]">
        <div className="flex flex-col gap-1">
          <span className="text-sm opacity-85">Scan any UPI QR</span>
          <h1 className="text-[28px] font-extrabold leading-[1.15] tracking-tight">
            Say what it&apos;s for.
            <br />
            We&apos;ll log it for you.
          </h1>
        </div>
        <button
          onClick={() => router.back()}
          aria-label="Close"
          className="flex h-11 w-11 shrink-0 items-center justify-center rounded-[14px] bg-white/15"
        >
          <X className="h-5 w-5" />
        </button>
      </div>

      {!manual && (
        <div className="relative mx-5 my-[18px] h-[220px] shrink-0 overflow-hidden rounded-[26px] border-2 border-dashed border-white/55 bg-white/10">
          <video ref={videoRef} playsInline muted className={`h-full w-full object-cover ${cam === "scanning" ? "" : "invisible"}`} />
          {cam === "scanning" && (
            <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
              <div className="h-[150px] w-[150px] rounded-2xl border-[3px] border-white/90 shadow-[0_0_0_9999px_rgba(0,0,0,0.3)]" />
            </div>
          )}
          {cam !== "scanning" && (
            <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 p-6 text-center">
              <Camera className="h-9 w-9 opacity-90" aria-hidden />
              <p className="text-[15px] font-bold">
                {cam === "starting" && "Starting the camera…"}
                {cam === "blocked" && "Camera access is off"}
                {cam === "unavailable" && "No camera here"}
              </p>
              {cam !== "starting" && <p className="text-[13px] opacity-85">Use a photo of the QR or type the UPI ID below.</p>}
            </div>
          )}
          <canvas ref={canvasRef} className="hidden" />
        </div>
      )}

      <div className="flex flex-1 flex-col gap-2.5 rounded-t-[26px] bg-[var(--app-bg)] px-5 pb-6 pt-[18px] text-[var(--ink)]">
        {message && (
          <p role="status" className="rounded-xl bg-[var(--neg-bg)] px-4 py-3 text-sm text-[var(--neg)]">
            {message}
          </p>
        )}

        {manual ? (
          <form onSubmit={onManual} className="flex flex-col gap-3 rounded-2xl bg-[var(--surface)] p-4">
            <label className="flex flex-col gap-1.5">
              <span className="text-sm font-bold">UPI ID</span>
              <input value={upiId} onChange={(e) => setUpiId(e.target.value)} placeholder="name@bank" autoCapitalize="none" autoCorrect="off" autoFocus className={FIELD} />
            </label>
            <label className="flex flex-col gap-1.5">
              <span className="text-sm font-bold">Name (optional)</span>
              <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Who you're paying" className={FIELD} />
            </label>
            {upiId && !isUpiId(upiId) && <p className="text-xs text-[var(--neg)]">A UPI ID looks like name@bank.</p>}
            <div className="grid grid-cols-[1fr_auto] gap-2">
              <button type="submit" disabled={!isUpiId(upiId)} className="min-h-12 rounded-xl bg-[var(--brand)] px-4 text-sm font-extrabold text-[var(--primary-foreground)] disabled:opacity-40">
                Continue
              </button>
              <button type="button" onClick={() => setManual(false)} className="min-h-12 rounded-xl border border-[var(--hairline-strong)] px-4 text-sm font-bold">
                Scan instead
              </button>
            </div>
          </form>
        ) : (
          <div className="grid grid-cols-2 gap-2">
            <label className="flex min-h-12 cursor-pointer items-center justify-center gap-2 rounded-2xl border border-[var(--hairline-strong)] bg-[var(--surface)] px-3 text-sm font-bold">
              <ImageUp className="h-4 w-4" aria-hidden />
              From a photo
              <input type="file" accept="image/*" className="hidden" onChange={(e) => onPhoto(e.target.files?.[0])} />
            </label>
            <button onClick={() => setManual(true)} className="flex min-h-12 items-center justify-center gap-2 rounded-2xl border border-[var(--hairline-strong)] bg-[var(--surface)] px-3 text-sm font-bold">
              <Keyboard className="h-4 w-4" aria-hidden />
              Enter UPI ID
            </button>
          </div>
        )}

        <div className="mt-2 flex items-baseline justify-between">
          <h2 className="text-base font-extrabold">Pay again</h2>
          <button onClick={() => openAdd("expense")} className="text-[13px] font-bold text-[var(--brand)]">
            Paid in cash? Log it
          </button>
        </div>
        {payees.length === 0 && <p className="text-sm text-[var(--ink-2)]">People and shops you pay show up here.</p>}
        <ul className="flex flex-col gap-2">
          {payees.map((p) => (
            <li key={p.id}>
              <button onClick={() => payAgain(p)} className="flex w-full items-center gap-3 rounded-2xl bg-[var(--surface)] px-4 py-3 text-left">
                <span aria-hidden className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[var(--brand-bg)] text-base font-extrabold text-[var(--brand)]">
                  {p.name[0]?.toUpperCase()}
                </span>
                <span className="flex min-w-0 flex-1 flex-col">
                  <span className="truncate text-sm font-bold">{p.name}</span>
                  <span className="truncate text-xs text-[var(--ink-3)]">{lastLine(p)}</span>
                </span>
                <ChevronRight className="h-4 w-4 shrink-0 text-[var(--ink-3)]" aria-hidden />
              </button>
            </li>
          ))}
        </ul>

        <Link href="/pay/start" className="mt-1 text-center text-sm font-bold text-[var(--brand)]">
          Paying a friend or small shop? Pay without scanning
        </Link>
      </div>
    </div>
  )
}
