#!/usr/bin/env bash
# Android smoke test for the Fintra app (runs inside the emulator job on CI).
#
#   1. install + launch the APK, check the WebView loads the live site
#   2. reach the sign-in page, press "Continue with Google", check Google
#      opens in the browser (custom tab), not inside the app
#   3. send the sign-in deep link, check Android routes it into Fintra and the
#      app handles it (lands on /sign-in?error=...)
#
# The page is driven through the WebView's DevTools socket (debug builds), not
# screen taps. Screenshots, crash log and results go to $OUT. Exits non-zero
# on any failure.
set -u
APK="${1:?apk path}"
OUT="${2:-smoke-out}"
PKG="com.fintra.app"
CDP="node scripts/android/cdp.mjs"
mkdir -p "$OUT"
RESULTS="$OUT/results.txt"
: > "$RESULTS"
fail=0
pass() { echo "PASS  $*" | tee -a "$RESULTS"; }
bad()  { echo "FAIL  $*" | tee -a "$RESULTS"; fail=1; }
info() { echo "INFO  $*" | tee -a "$RESULTS"; }
shot() { adb exec-out screencap -p > "$OUT/$1.png" 2>/dev/null || true; }

# Point tcp:9222 at the app's WebView DevTools socket (pid changes per launch).
forward_devtools() {
  local sock
  sock=$(adb shell cat /proc/net/unix 2>/dev/null | grep -o 'webview_devtools_remote_[0-9]*' | head -1)
  [ -z "$sock" ] && return 1
  adb forward tcp:9222 "localabstract:$sock" >/dev/null 2>&1
}
webview_url() { forward_devtools && $CDP url 2>/dev/null; }
page_eval() { forward_devtools && $CDP eval "$1" 2>/dev/null; }

wait_for_url() { # $1 = substring, $2 = seconds
  local i url=""
  for i in $(seq 1 "$2"); do
    url=$(webview_url)
    case "$url" in *"$1"*) echo "$url"; return 0;; esac
    sleep 1
  done
  echo "$url"
  return 1
}

top_activity() {
  adb shell dumpsys activity activities 2>/dev/null | grep -E 'topResumedActivity|mResumedActivity' | head -1 | sed 's/^ *//'
}

adb logcat -c 2>/dev/null

echo "== install"
adb install -r "$APK" >/dev/null && pass "APK installs" || bad "APK install failed"

echo "== launch"
adb shell am start -W -n "$PKG/.MainActivity" >/dev/null
url=$(wait_for_url "fintra-ai-xi.vercel.app" 60)
shot 1-launch
case "$url" in
  *fintra-ai-xi.vercel.app*) pass "app loads the live site ($url)";;
  *) bad "app did not load the live site (WebView url: '${url:-none}')";;
esac

echo "== sign-in page"
url=$(wait_for_url "/sign-in" 20)
case "$url" in
  *"/sign-in"*) pass "signed-out app goes straight to sign-in";;
  *)
    info "app opened on '${url:-none}' (web build without the in-app redirect); navigating to /sign-in"
    page_eval "location.href = '/sign-in'; true" >/dev/null
    url=$(wait_for_url "/sign-in" 30)
    case "$url" in *"/sign-in"*) pass "reached /sign-in";; *) bad "could not reach /sign-in (at '${url:-none}')";; esac
    ;;
esac
sleep 5
shot 2-sign-in
has_google=$(page_eval "[...document.querySelectorAll('button')].some(b => b.innerText.includes('Continue with Google'))")
[ "$has_google" = "true" ] && pass "sign-in page shows 'Continue with Google'" || bad "Google button not found (got '$has_google')"
native=$(page_eval "!!(window.Capacitor && window.Capacitor.isNativePlatform && window.Capacitor.isNativePlatform())")
[ "$native" = "true" ] && pass "page knows it runs inside the app (Capacitor native)" || bad "Capacitor native bridge not detected (got '$native')"

echo "== Google button"
page_eval "[...document.querySelectorAll('button')].find(b => b.innerText.includes('Continue with Google')).click(); true" >/dev/null
sleep 10
shot 3-after-google-tap
act=$(top_activity)
info "top activity after Google tap: $act"
if echo "$act" | grep -qiE 'chrome|browser|customtab'; then
  pass "Google sign-in opened in the browser (custom tab), not inside the app"
else
  bad "after tapping Google, the top activity is not a browser"
fi
inapp=$(webview_url)
case "$inapp" in
  *accounts.google.com*) bad "Google page loaded INSIDE the app WebView (Google would block it)";;
  *) pass "app WebView stayed on Fintra (${inapp:-unreadable while in background})";;
esac
adb shell input keyevent KEYCODE_BACK
sleep 3

echo "== deep link"
adb shell am start -W -a android.intent.action.VIEW \
  -d "com.fintra.app://auth/callback?error_description=smoke%20test" >/dev/null
url=$(wait_for_url "error=smoke" 30)
shot 4-after-deep-link
case "$url" in
  *"/sign-in?error=smoke"*) pass "deep link opens Fintra and the app handles it ($url)";;
  *) bad "deep link not handled (WebView url: '${url:-none}')";;
esac
act=$(top_activity)
echo "$act" | grep -q "$PKG" && pass "deep link brought Fintra to the front" || bad "Fintra not in front after deep link: $act"

echo "== website hand-off (server redirect -> app)"
HANDOFF="https://fintra-ai-xi.vercel.app/auth/callback?native=1&error_description=handoff%20test"
loc=$(curl -s -o /dev/null -w "%{redirect_url}" --max-time 20 "$HANDOFF")
case "$loc" in
  intent://auth/callback*)
    pass "live callback redirects the browser to the app intent"
    # Launch exactly what Chrome derives from the intent URL: a VIEW of
    # <scheme>://auth/callback?<query>, restricted to <package>.
    query=$(echo "$loc" | sed -E 's|^intent://auth/callback\?([^#]*)#.*|\1|')
    scheme=$(echo "$loc" | grep -o 'scheme=[^;]*' | cut -d= -f2)
    package=$(echo "$loc" | grep -o 'package=[^;]*' | cut -d= -f2)
    info "intent -> scheme=$scheme package=$package query=$query"
    am_out=$(adb shell am start -W -a android.intent.action.VIEW -d "\"$scheme://auth/callback?$query\"" -p "$package" 2>&1 | tr '\n' ' ')
    info "am: $am_out"
    url=$(wait_for_url "error=handoff" 40)
    shot 5-after-handoff
    case "$url" in
      *"/sign-in?error=handoff"*) pass "redirect intent opens Fintra and the app gets the result ($url)";;
      *) bad "redirect intent did not reach the app (WebView url: '${url:-none}'; top: $(top_activity))";;
    esac
    ;;
  *) info "live site has no intent hand-off yet (redirect: '${loc:-none}'); skipping";;
esac

echo "== auto-log UPI payments (notification listener)"
# Debug builds also accept notifications posted from adb (com.android.shell).
adb shell cmd notification allow_listener "$PKG/$PKG.PaymentNotificationListener" >/dev/null 2>&1
sleep 3
enabled=$(page_eval "Capacitor.nativePromise('PaymentNotifications','isEnabled',{}).then(r => r.enabled)")
case "$enabled" in
  true) pass "Notification access can be turned on for Fintra";;
  *) bad "PaymentNotifications.isEnabled did not report true (got: '${enabled:-none}')";;
esac
info "app pid before post: $(adb shell pidof $PKG 2>/dev/null)"
# One string: adb shell re-splits separate arguments on spaces.
adb shell "cmd notification post -S bigtext -t 'Rs 150 paid to Riya' fintra_smoke 'Payment successful'" >/dev/null 2>&1
sleep 3
info "app pid after post: $(adb shell pidof $PKG 2>/dev/null)"
info "listener: $(adb shell dumpsys notification 2>/dev/null | grep -m1 -o "$PKG/$PKG.PaymentNotificationListener[^ ]*" || echo 'not listed')"
# The queue is stored on the phone; bring Fintra back to read it.
adb shell am start -n "$PKG/.MainActivity" >/dev/null 2>&1
wait_for_url "fintra" 30 >/dev/null
got=""
for i in $(seq 1 20); do
  got=$(page_eval "Capacitor.nativePromise('PaymentNotifications','getPending',{}).then(r => JSON.stringify(r.items))")
  case "$got" in *"paid to Riya"*) break;; esac
  sleep 1
done
shot 6a-autolog
case "$got" in
  *"paid to Riya"*)
    pass "captured a payment notification ($got)"
    # Bank-SMS style text with a multi-line body, and an OTP that must never be kept.
    adb shell "cmd notification post -S bigtext -t 'VM-HDFCBK' fintra_sms 'Sent Rs.1.00 From HDFC Bank A/C *1234 To RIYA KUMAR On 27/11/26 Ref 432112345678'" >/dev/null 2>&1
    adb shell "cmd notification post -S bigtext -t 'VM-HDFCBK' fintra_otp '123456 is the OTP for txn of INR 500.00 at AMAZON. Do not share OTP'" >/dev/null 2>&1
    sleep 4
    got2=$(page_eval "Capacitor.nativePromise('PaymentNotifications','getPending',{}).then(r => JSON.stringify(r.items))")
    case "$got2" in
      *"To RIYA KUMAR"*) pass "captured a bank-SMS style notification";;
      *) bad "bank-SMS style notification not captured (got: '${got2:-none}')";;
    esac
    case "$got2" in
      *"OTP"*) bad "an OTP notification was stored";;
      *) pass "OTP notification was not stored";;
    esac
    diag=$(page_eval "Capacitor.nativePromise('PaymentNotifications','getDiagnostics',{}).then(d => JSON.stringify({ connected: d.connected, connectedAt: d.connectedAt > 0, seen: d.seen.map(s => s.result) }))")
    case "$diag" in
      *'connected\":true'*'otp-skipped'*) pass "diagnostics: listener connected, seen log records results ($diag)";;
      *) bad "diagnostics incomplete (got: '${diag:-none}')";;
    esac
    fulldiag=$(page_eval "Capacitor.nativePromise('PaymentNotifications','getDiagnostics',{}).then(d => JSON.stringify(d))")
    case "$fulldiag" in
      *"RIYA"*|*"Riya"*|*"OTP for"*) bad "diagnostics leaked notification text";;
      *) pass "diagnostics contain no notification text";;
    esac
    ;;
  *)
    bad "payment notification was not captured (got: '${got:-none}')"
    info "top: $(top_activity)"
    info "raw eval: $(forward_devtools && $CDP eval "Capacitor.nativePromise('PaymentNotifications','getPending',{}).then(r => JSON.stringify(r.items), e => 'ERR ' + e.message)" 2>&1 | head -c 400)"
    adb logcat -d > "$OUT/logcat-autolog.txt" 2>/dev/null
    ;;
esac

echo "== bank SMS reading"
adb shell pm grant "$PKG" android.permission.READ_SMS >/dev/null 2>&1
adb shell pm grant "$PKG" android.permission.RECEIVE_SMS >/dev/null 2>&1
sms_granted=$(page_eval "Capacitor.nativePromise('PaymentNotifications','smsStatus',{}).then(r => r.granted)")
case "$sms_granted" in
  true) pass "SMS permission granted to Fintra";;
  *) bad "smsStatus did not report granted (got: '${sms_granted:-none}')";;
esac
adb emu sms send 56161 "Rs.2.00 debited from A/c XX1234 on 27-11-26 to VPA smoke.test@oksbi (UPI Ref No 432112345678)" >/dev/null 2>&1
adb emu sms send 56161 "654321 is the OTP for txn of Rs 500.00 at SMOKESHOP. Do not share" >/dev/null 2>&1
adb emu sms send 9876543210 "Hey I sent Rs 300 to you for dinner" >/dev/null 2>&1
sleep 8
smsq=""
for i in $(seq 1 10); do
  smsq=$(page_eval "Capacitor.nativePromise('PaymentNotifications','getPending',{}).then(r => JSON.stringify(r.items))")
  case "$smsq" in *"smoke.test@oksbi"*) break;; esac
  sleep 2
done
case "$smsq" in
  *"sms-inbox"*"smoke.test@oksbi"*|*"smoke.test@oksbi"*"sms-inbox"*) pass "bank SMS received and queued";;
  *) bad "bank SMS not queued by the receiver (got: '${smsq:-none}')";;
esac
case "$smsq" in
  *"SMOKESHOP"*) bad "an OTP SMS was stored";;
  *) pass "OTP SMS was not stored";;
esac
case "$smsq" in
  *"for dinner"*) bad "an SMS from a personal number was stored";;
  *) pass "SMS from a personal number was not stored";;
esac
scan=$(page_eval "Capacitor.nativePromise('PaymentNotifications','scanSms',{}).then(r => JSON.stringify(r))")
case "$scan" in
  *'granted\":true'*) pass "inbox scan runs ($scan)";;
  *) bad "inbox scan failed (got: '${scan:-none}')";;
esac

echo "== cold start via sign-in link (Android restarted the app)"
adb shell am force-stop "$PKG"
sleep 2
adb shell am start -W -a android.intent.action.VIEW \
  -d "com.fintra.app://auth/callback?error_description=coldstart%20test" -p "$PKG" >/dev/null 2>&1
url=$(wait_for_url "error=coldstart" 60)
shot 6-cold-start
case "$url" in
  *"/sign-in?error=coldstart"*) pass "sign-in link that cold-starts the app is still handled ($url)";;
  *) bad "cold-start sign-in link was lost (WebView url: '${url:-none}')";;
esac

echo "== crashes"
adb logcat -d -b crash > "$OUT/crash.txt" 2>/dev/null
if grep -q "$PKG" "$OUT/crash.txt"; then bad "app crashed (see crash.txt)"; grep -m5 -A5 "$PKG" "$OUT/crash.txt" | tee -a "$RESULTS"; else pass "no app crashes"; fi

echo
cat "$RESULTS"
exit $fail
