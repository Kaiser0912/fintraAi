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

echo "== bank SMS auto-log (optional, off by default)"
adb shell pm grant "$PKG" android.permission.READ_SMS >/dev/null 2>&1
adb shell pm grant "$PKG" android.permission.RECEIVE_SMS >/dev/null 2>&1
st=$(page_eval "Capacitor.nativePromise('BankSms','status',{}).then(r => JSON.stringify(r))")
case "$st" in
  *'granted\":true'*'on\":false'*|*'on\":false'*'granted\":true'*) pass "SMS reading is off until switched on ($st)";;
  *) bad "unexpected SMS state before switching on (got: '${st:-none}')";;
esac
on=$(page_eval "Capacitor.nativePromise('BankSms','setOn',{ on: true }).then(r => JSON.stringify(r))")
case "$on" in
  *'on\":true'*) pass "SMS reading switched on ($on)";;
  *) bad "could not switch SMS reading on (got: '${on:-none}')";;
esac
adb emu sms send 56161 "Rs.2.00 debited from A/c XX1234 on 27-11-26 to VPA smoke.test@oksbi (UPI Ref No 432112345678)" >/dev/null 2>&1
adb emu sms send 56161 "654321 is the OTP for txn of Rs 500.00 at SMOKESHOP. Do not share" >/dev/null 2>&1
adb emu sms send 9876543210 "Hey I sent Rs 300 to you for dinner" >/dev/null 2>&1
sleep 8
smsq=""
for i in $(seq 1 10); do
  smsq=$(page_eval "Capacitor.nativePromise('BankSms','getPending',{}).then(r => JSON.stringify(r.items))")
  case "$smsq" in *"smoke.test@oksbi"*) break;; esac
  sleep 2
done
case "$smsq" in
  *"smoke.test@oksbi"*) pass "bank SMS received and queued";;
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
scan=$(page_eval "Capacitor.nativePromise('BankSms','scan',{}).then(r => JSON.stringify(r))")
case "$scan" in
  *'granted\":true'*) pass "inbox scan runs ($scan)";;
  *) bad "inbox scan failed (got: '${scan:-none}')";;
esac
# Handled SMS must not come back on the next scan.
id=$(page_eval "Capacitor.nativePromise('BankSms','getPending',{}).then(r => (r.items.find(i => i.text.includes('smoke.test')) || {}).id)")
page_eval "Capacitor.nativePromise('BankSms','remove',{ ids: [$id] })" >/dev/null
page_eval "Capacitor.nativePromise('BankSms','scan',{})" >/dev/null
again=$(page_eval "Capacitor.nativePromise('BankSms','getPending',{}).then(r => JSON.stringify(r.items))")
case "$again" in
  *"smoke.test@oksbi"*) bad "a handled SMS came back after a re-scan";;
  *) pass "handled SMS stays handled after a re-scan";;
esac
diag=$(page_eval "Capacitor.nativePromise('BankSms','getDiagnostics',{}).then(d => JSON.stringify(d))")
case "$diag" in
  *"smoke.test"*|*"SMOKESHOP"*|*"dinner"*) bad "diagnostics leaked SMS text";;
  *'otp-skipped'*'sms-personal-number'*|*'sms-personal-number'*'otp-skipped'*) pass "diagnostics record results without text";;
  *) bad "diagnostics incomplete (got: '${diag:-none}')";;
esac
off=$(page_eval "Capacitor.nativePromise('BankSms','setOn',{ on: false }).then(r => JSON.stringify(r))")
case "$off" in
  *'on\":false'*) pass "SMS reading switched off";;
  *) bad "could not switch SMS reading off (got: '${off:-none}')";;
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

echo "== app deep links and shortcuts (FIN-26)"
# Not signed in on the emulator, so /pay itself redirects to sign-in: check
# the app followed the link instead. The app loads the live site, which gets
# web changes only after merge: on a PR a miss is a warning.
soft() { if [ "$GITHUB_EVENT_NAME" = pull_request ]; then echo "WARN  $* (live site not updated until merge)" | tee -a "$RESULTS"; else bad "$*"; fi; }
last_link() { page_eval 'sessionStorage.getItem("fintra-last-deep-link")'; }
adb shell am start -W -a android.intent.action.VIEW -d "fintra://add" -p "$PKG" >/dev/null 2>&1
sleep 4
got=$(last_link)
[ "$got" = "\"fintra://add\"" ] && pass "fintra://add followed while running" || soft "fintra://add not followed (got: '${got:-none}')"
adb shell am force-stop "$PKG"
sleep 2
adb logcat -c 2>/dev/null
am_out=$(adb shell am start -W -a android.intent.action.VIEW -d "fintra://pay" -p "$PKG" 2>&1 | tr '\n' ' ')
echo "INFO  am: $am_out" | tee -a "$RESULTS"
got=""
for i in $(seq 1 40); do got=$(last_link); [ "$got" = "\"fintra://pay\"" ] && break; sleep 1; done
shot 7-deep-link-pay
if [ "$got" = "\"fintra://pay\"" ]; then
  pass "fintra://pay followed on cold start"
else
  soft "fintra://pay not followed on cold start (got: '${got:-none}', url: '$(webview_url)', top: $(top_activity))"
  adb logcat -d > "$OUT/logcat-deep-link.txt" 2>/dev/null
  grep -iE "fintra|ActivityTaskManager|Capacitor" "$OUT/logcat-deep-link.txt" | tail -25 | tee -a "$RESULTS"
fi
shortcuts=$(adb shell dumpsys shortcut 2>/dev/null | grep -A400 "Package: $PKG" | grep -oE "id=(add_expense|log_cash)" | sort -u | tr '\n' ' ')
case "$shortcuts" in
  *add_expense*log_cash*) pass "launcher shortcuts registered ($shortcuts)";;
  *) bad "launcher shortcuts missing (got: '${shortcuts:-none}')";;
esac

echo "== notifications (FIN-45/47)"
avail=$(page_eval 'String(window.Capacitor?.isPluginAvailable?.("LocalNotifications"))')
case "$avail" in
  *true*) pass "LocalNotifications plugin is in the APK";;
  *) bad "LocalNotifications plugin missing (got: '${avail:-none}')";;
esac
adb shell pm grant "$PKG" android.permission.POST_NOTIFICATIONS >/dev/null 2>&1
perm=$(forward_devtools && $CDP eval 'window.Capacitor.Plugins.LocalNotifications.checkPermissions().then(p=>JSON.stringify(p)).catch(e=>"error: "+e.message)' 2>&1 | tr '\n' ' ')
echo "INFO  notification permission: ${perm:-none}" | tee -a "$RESULTS"
adb logcat -c 2>/dev/null
# Fire and forget: the outcome is kept on window and read back after, so a
# slow promise can't time out the DevTools call.
page_eval 'window.__smokeNotif="pending"; window.Capacitor.Plugins.LocalNotifications.schedule({notifications:[{id:9901,title:"Fintra smoke",body:"smoke-test reminder",isExactNotification:false,schedule:{at:new Date(Date.now()+3000)}}]}).then(()=>{window.__smokeNotif="scheduled"}).catch(e=>{window.__smokeNotif="error: "+e.message}); "started"' >/dev/null
sleep 2
sched=$(forward_devtools && $CDP eval 'window.__smokeNotif' 2>&1 | tr '\n' ' ')
echo "INFO  schedule: ${sched:-none}" | tee -a "$RESULTS"
posted=""
for i in $(seq 1 15); do
  posted=$(adb shell dumpsys notification --noredact 2>/dev/null | grep -c "smoke-test reminder")
  [ "${posted:-0}" -gt 0 ] && break
  sleep 1
done
shot 8-notification
if [ "${posted:-0}" -gt 0 ]; then
  pass "scheduled notification was posted"
else
  bad "scheduled notification never appeared"
  adb logcat -d 2>/dev/null | grep -iE "LocalNotification|Capacitor/Plugin|AlarmManager|Notification.*fintra" | tail -25 | tee -a "$RESULTS"
fi
icon=$(adb shell dumpsys notification --noredact 2>/dev/null | grep -A30 "pkg=$PKG" | grep -m1 -oE "icon=Icon\([^)]*\)")
echo "INFO  notification icon: ${icon:-unknown}" | tee -a "$RESULTS"
page_eval 'window.Capacitor.Plugins.LocalNotifications.cancel({notifications:[{id:9901}]}).then(()=>"ok")' >/dev/null
echo "== offline screen (FIN-48)"
adb shell am force-stop "$PKG"
adb shell cmd connectivity airplane-mode enable >/dev/null 2>&1
sleep 3
adb shell am start -W -n "$PKG/.MainActivity" >/dev/null 2>&1
title=""
for i in $(seq 1 30); do
  title=$(page_eval 'document.title')
  case "$title" in *offline*) break;; esac
  sleep 1
done
shot 9-offline
case "$title" in
  *offline*) pass "no connection shows Fintra's offline page ($title)";;
  *) bad "offline page not shown (title: '${title:-none}', url: '$(webview_url)')";;
esac
adb shell cmd connectivity airplane-mode disable >/dev/null 2>&1
# Back online: the page should take you back to Fintra by itself.
back=""
for i in $(seq 1 45); do
  back=$(webview_url)
  case "$back" in *fintra-ai-xi.vercel.app*) break;; esac
  sleep 1
done
case "$back" in
  *fintra-ai-xi.vercel.app*) pass "back online, the app reconnects on its own ($back)";;
  *) bad "app did not reconnect after the network returned (url: '${back:-none}')";;
esac

echo "== crashes"
adb logcat -d -b crash > "$OUT/crash.txt" 2>/dev/null
if grep -q "$PKG" "$OUT/crash.txt"; then bad "app crashed (see crash.txt)"; grep -m5 -A5 "$PKG" "$OUT/crash.txt" | tee -a "$RESULTS"; else pass "no app crashes"; fi

echo
cat "$RESULTS"
exit $fail
