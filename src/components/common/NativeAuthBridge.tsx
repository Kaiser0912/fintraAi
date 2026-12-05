"use client"

import { useEffect } from "react"
import { useRouter } from "next/navigation"
import { isNativeApp, NATIVE_AUTH_CALLBACK } from "@/lib/native"

/**
 * Android app only.
 *
 * Google sign-in finishes in Chrome, which hands the result back through
 * com.fintra.app://auth/callback?code=… . This finishes the sign-in inside the
 * app's WebView (where the PKCE verifier cookie lives) by loading
 * /auth/callback with the code.
 *
 * The link can arrive two ways:
 *  - app still running  → `appUrlOpen` event
 *  - app was restarted by Android while the user was in Chrome → the link is
 *    the launch URL, which must be read with getLaunchUrl() on startup.
 * It also skips the marketing landing page (/ → /dashboard), and opens the
 * app's own deep links (FIN-26, used by the launcher shortcuts):
 *  - fintra://pay → Pay
 *  - fintra://add → Add expense
 */
const HANDLED_KEY = "fintra-native-auth-handled"

function alreadyHandled(token: string): boolean {
  try {
    if (sessionStorage.getItem(HANDLED_KEY) === token) return true
    sessionStorage.setItem(HANDLED_KEY, token)
  } catch {
    // storage unavailable: worst case the same code is tried twice and fails harmlessly
  }
  return false
}

function alreadyHandledLaunch(url: string): boolean {
  try {
    if (sessionStorage.getItem(LAUNCH_KEY) === url) return true
    sessionStorage.setItem(LAUNCH_KEY, url)
  } catch {}
  return false
}

/**
 * Full-screen brand cover shown while the app navigates on its own (finishing
 * sign-in, skipping the start page), so the user never sees the page underneath
 * flash. Plain DOM so it appears instantly, before React or the next page.
 */
function showCover(text: string) {
  if (document.getElementById("fintra-native-cover")) return
  const el = document.createElement("div")
  el.id = "fintra-native-cover"
  el.setAttribute("role", "status")
  el.style.cssText =
    "position:fixed;inset:0;z-index:2147483647;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:14px;" +
    "background:var(--app-bg,#f5f6fb);color:var(--ink,#171a2c);font:500 15px system-ui,-apple-system,sans-serif"
  el.innerHTML =
    '<div style="width:28px;height:28px;border-radius:50%;border:3px solid currentColor;border-right-color:transparent;opacity:.6;animation:fintra-spin .8s linear infinite"></div>' +
    `<div>${text}</div><style>@keyframes fintra-spin{to{transform:rotate(360deg)}}</style>`
  document.body.appendChild(el)
}

const DEEP_LINKS: Record<string, string> = {
  pay: "/pay",
  add: "/dashboard?add=1",
}

/** The screen a fintra:// link opens, or null for other links. */
export function deepLinkPath(url: string | undefined | null): string | null {
  const m = url?.match(/^fintra:\/\/([a-z]+)/i)
  return m ? DEEP_LINKS[m[1].toLowerCase()] ?? "/dashboard" : null
}

const LAUNCH_KEY = "fintra-launch-link"

/** Last deep link followed (read by the emulator smoke test). */
function noteDeepLink(url: string) {
  try {
    sessionStorage.setItem("fintra-last-deep-link", url)
  } catch {}
}

/** Returns true when it navigated away to finish (or report) a sign-in. */
async function finishFromLink(url: string | undefined | null): Promise<boolean> {
  if (!url || !url.startsWith(NATIVE_AUTH_CALLBACK)) return false
  const params = new URL(url.replace(NATIVE_AUTH_CALLBACK, "https://app.local/auth/callback")).searchParams
  const code = params.get("code")
  const errorText = params.get("error_description") ?? params.get("error")
  if (alreadyHandled(code ?? errorText ?? url)) return false
  if (code) showCover("Signing you in…")

  const { Browser } = await import("@capacitor/browser")
  await Browser.close().catch(() => {})

  if (code) {
    window.location.href = `/auth/callback?code=${encodeURIComponent(code)}&next=/dashboard`
  } else {
    window.location.href = `/sign-in?error=${encodeURIComponent(errorText ?? "Google sign-in was cancelled")}`
  }
  return true
}

export function NativeAuthBridge() {
  const router = useRouter()

  useEffect(() => {
    if (!isNativeApp()) return
    let remove: (() => void) | undefined
    let cancelled = false

    ;(async () => {
      const { App } = await import("@capacitor/app")

      // Cold start: Android may have restarted the app with the sign-in link.
      const launch = await App.getLaunchUrl().catch(() => undefined)
      if (await finishFromLink(launch?.url)) return

      // Cold start from a shortcut. The launch URL stays the same for the
      // whole run, so it's followed once (not again on every page load).
      const launchPath = deepLinkPath(launch?.url)
      if (launchPath && !alreadyHandledLaunch(launch!.url)) {
        noteDeepLink(launch!.url)
        showCover("Opening Fintra…")
        window.location.replace(launchPath)
        return
      }

      if (window.location.pathname === "/") {
        showCover("Opening Fintra…")
        window.location.replace("/dashboard")
        return
      }

      if (cancelled) return
      const handle = await App.addListener("appUrlOpen", ({ url }) => {
        const path = deepLinkPath(url)
        if (path) {
          noteDeepLink(url)
          router.push(path)
        }
        else void finishFromLink(url)
      })
      remove = () => handle.remove()
    })()

    return () => {
      cancelled = true
      remove?.()
    }
  }, [router])
  return null
}
