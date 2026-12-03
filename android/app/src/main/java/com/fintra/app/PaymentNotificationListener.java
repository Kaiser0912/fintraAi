package com.fintra.app;

import android.app.Notification;
import android.content.ComponentName;
import android.content.Context;
import android.content.SharedPreferences;
import android.os.Bundle;
import android.os.Parcelable;
import android.provider.Telephony;
import android.service.notification.NotificationListenerService;
import android.service.notification.StatusBarNotification;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

import java.util.ArrayList;
import java.util.Arrays;
import java.util.HashSet;
import java.util.List;
import java.util.Set;
import java.util.regex.Pattern;

/**
 * Auto-log UPI payments: Android hands this service each notification once the
 * user turns on Notification access for Fintra. Kept: notifications from UPI
 * apps, and SMS-app notifications that mention a rupee amount (bank debit SMS).
 * Anything with an OTP is never kept; every other app is ignored. Title and
 * text go into a small on-device queue that the web app reads
 * (PaymentNotificationsPlugin) and parses. Nothing leaves the phone unless the
 * user taps "Log" in Fintra.
 *
 * Diagnostics (Labs page): when the listener connected/disconnected, and a log
 * of the last notifications seen — app package, time and what happened to it
 * (kept / skipped and why). Never any notification text.
 */
public class PaymentNotificationListener extends NotificationListenerService {

    static final String PREFS = "fintra_upi_notifications";
    static final String KEY_QUEUE = "queue";
    static final String KEY_SEEN = "seen";
    static final String KEY_HANDLED = "handled";
    private static final int MAX_HANDLED = 300;
    static final String KEY_CONNECTED_AT = "connectedAt";
    static final String KEY_DISCONNECTED_AT = "disconnectedAt";
    private static final int MAX_QUEUE = 50;
    private static final int MAX_SEEN = 40;

    /** UPI apps whose notifications are read. */
    static final Set<String> UPI_PACKAGES = new HashSet<>(Arrays.asList(
        "com.google.android.apps.nbu.paisa.user", // Google Pay
        "com.phonepe.app",                        // PhonePe
        "net.one97.paytm",                        // Paytm
        "in.org.npci.upiapp"                      // BHIM
    ));

    /**
     * SMS apps: bank debit SMS ("Rs.1.00 debited from A/c XX1234 to VPA …")
     * arrive for every UPI payment, even when the UPI app shows no notification.
     * The phone's default SMS app, and packages that look like messaging apps,
     * are added at runtime.
     */
    static final Set<String> SMS_PACKAGES = new HashSet<>(Arrays.asList(
        "com.google.android.apps.messaging", // Google Messages
        "com.samsung.android.messaging",     // Samsung Messages
        "com.android.mms",                   // Xiaomi / AOSP Messages
        "com.coloros.mms",                   // Oppo / Realme
        "com.oneplus.mms",                   // OnePlus (older)
        "com.vivo.message",                  // Vivo (older)
        "com.truecaller"                     // Truecaller
    ));

    /** Set while the app is open, so new payments show up straight away. */
    static volatile PaymentNotificationsPlugin activePlugin;
    /** The running listener, so the app can ask it to re-check the shade. */
    static volatile PaymentNotificationListener instance;

    /** A rupee amount: only these SMS are kept. */
    private static final Pattern MONEY =
        Pattern.compile("(₹|\\bRs\\.?|\\bINR)\\s*[\\d,]+|debited by\\s*[\\d,]+", Pattern.CASE_INSENSITIVE);
    /** One-time passwords are never stored, even with an amount in them. */
    private static final Pattern OTP =
        Pattern.compile("\\bOTP\\b|one[ -]?time password|verification code|\\bpasscode\\b|\\bCVV\\b", Pattern.CASE_INSENSITIVE);

    @Override
    public void onListenerConnected() {
        instance = this;
        prefs(this).edit().putLong(KEY_CONNECTED_AT, System.currentTimeMillis()).apply();
        // Pick up payment notifications that arrived while disconnected.
        rescanActive();
    }

    @Override
    public void onListenerDisconnected() {
        if (instance == this) instance = null;
        prefs(this).edit().putLong(KEY_DISCONNECTED_AT, System.currentTimeMillis()).apply();
    }

    @Override
    public void onNotificationPosted(StatusBarNotification sbn) {
        String result = handle(sbn);
        logSeen(this, sbn.getPackageName(), sbn.getPostTime(), result);
    }

    /** Re-checks notifications currently in the shade. Returns how many were kept. */
    int rescanActive() {
        int kept = 0;
        try {
            StatusBarNotification[] active = getActiveNotifications();
            if (active == null) return 0;
            for (StatusBarNotification sbn : active) {
                if ("kept".equals(handle(sbn))) kept++;
            }
        } catch (Exception ignored) {
            // Not connected yet.
        }
        return kept;
    }

    /** Keeps the notification if it's a payment candidate. Returns what happened, for diagnostics. */
    private String handle(StatusBarNotification sbn) {
        String pkg = sbn.getPackageName();
        boolean upiApp = UPI_PACKAGES.contains(pkg)
            // Debug builds also accept `adb shell cmd notification post` (smoke test).
            || (isDebuggable() && "com.android.shell".equals(pkg));
        boolean smsApp = isSmsApp(pkg);
        if (!upiApp && !smsApp) return "other-app";

        Notification n = sbn.getNotification();
        if (n == null) return "empty";
        if ((n.flags & Notification.FLAG_GROUP_SUMMARY) != 0) return "group-summary";
        Bundle extras = n.extras;
        if (extras == null) return "empty";

        String title = text(extras.getCharSequence(Notification.EXTRA_TITLE));
        if (title.isEmpty()) title = text(extras.getCharSequence(Notification.EXTRA_TITLE_BIG));
        List<String> bodies = new ArrayList<>();
        // Chat-style SMS notifications list each message separately.
        Parcelable[] messages = extras.getParcelableArray(Notification.EXTRA_MESSAGES);
        if (messages != null) {
            for (Parcelable p : messages) {
                if (p instanceof Bundle) {
                    String t = text(((Bundle) p).getCharSequence("text"));
                    if (!t.isEmpty()) bodies.add(t);
                }
            }
        }
        // Inbox-style ("3 new messages") lists one line per message.
        CharSequence[] lines = extras.getCharSequenceArray(Notification.EXTRA_TEXT_LINES);
        if (bodies.isEmpty() && lines != null) {
            for (CharSequence l : lines) {
                String t = text(l);
                if (!t.isEmpty()) bodies.add(t);
            }
        }
        if (bodies.isEmpty()) {
            String body = text(extras.getCharSequence(Notification.EXTRA_BIG_TEXT));
            if (body.isEmpty()) body = text(extras.getCharSequence(Notification.EXTRA_TEXT));
            bodies.add(body);
        }

        String result = smsApp && !upiApp ? "sms-no-amount" : "empty";
        for (String body : bodies) {
            if (title.isEmpty() && body.isEmpty()) continue;
            String all = title + " " + body;
            if (OTP.matcher(all).find()) {
                if (!"kept".equals(result)) result = "otp-skipped";
                continue;
            }
            if (smsApp && !upiApp && !MONEY.matcher(all).find()) continue;
            try {
                JSONObject item = new JSONObject();
                // Same app + same text = same payment (apps re-post updates).
                item.put("id", pkg + "|" + (title + "|" + body).hashCode());
                item.put("pkg", pkg);
                item.put("kind", smsApp && !upiApp ? "sms" : "app");
                item.put("title", title);
                item.put("text", body);
                item.put("postedAt", sbn.getPostTime());
                if (enqueue(this, item)) {
                    PaymentNotificationsPlugin plugin = activePlugin;
                    if (plugin != null) plugin.onCaptured(item);
                }
                result = "kept";
            } catch (JSONException ignored) {
            }
        }
        return result;
    }

    private boolean isSmsApp(String pkg) {
        if (SMS_PACKAGES.contains(pkg) || pkg.equals(defaultSmsPackage(this))) return true;
        String p = pkg.toLowerCase();
        // Phone makers' own SMS apps; chat apps like Telegram ("messenger") don't count.
        return p.contains(".mms") || p.contains("messaging") || p.endsWith(".message") || p.endsWith(".sms");
    }

    static String defaultSmsPackage(Context ctx) {
        try {
            String p = Telephony.Sms.getDefaultSmsPackage(ctx);
            return p == null ? "" : p;
        } catch (Exception e) {
            return "";
        }
    }

    private boolean isDebuggable() {
        return (getApplicationInfo().flags & android.content.pm.ApplicationInfo.FLAG_DEBUGGABLE) != 0;
    }

    private static String text(CharSequence cs) {
        return cs == null ? "" : cs.toString().trim();
    }

    /** Asks Android to reconnect the listener (it often stays disconnected after an app update). */
    static void requestRebindSafe(Context ctx) {
        try {
            requestRebind(new ComponentName(ctx, PaymentNotificationListener.class));
        } catch (Exception ignored) {
        }
    }

    // ─── Diagnostics: what was seen (no content) ─────────────────────────────

    static synchronized void logSeen(Context ctx, String pkg, long at, String result) {
        JSONArray seen = readArray(ctx, KEY_SEEN);
        try {
            JSONObject o = new JSONObject();
            o.put("pkg", pkg);
            o.put("at", at);
            o.put("result", result);
            seen.put(o);
        } catch (JSONException ignored) {
        }
        while (seen.length() > MAX_SEEN) seen.remove(0);
        prefs(ctx).edit().putString(KEY_SEEN, seen.toString()).apply();
    }

    static JSONObject diagnostics(Context ctx) throws JSONException {
        SharedPreferences p = prefs(ctx);
        JSONObject d = new JSONObject();
        d.put("connected", instance != null);
        d.put("connectedAt", p.getLong(KEY_CONNECTED_AT, 0));
        d.put("disconnectedAt", p.getLong(KEY_DISCONNECTED_AT, 0));
        d.put("defaultSms", defaultSmsPackage(ctx));
        d.put("seen", readArray(ctx, KEY_SEEN));
        d.put("queued", readQueue(ctx).length());
        d.put("smsLastScan", BankSms.lastScan(ctx));
        return d;
    }

    // ─── Queue ───────────────────────────────────────────────────────────────

    /** Adds to the queue unless already there. Returns true when added. */
    static synchronized boolean enqueue(Context ctx, JSONObject item) throws JSONException {
        JSONArray queue = readQueue(ctx);
        String id = item.getString("id");
        // Already logged or skipped: an inbox re-scan or a re-posted notification brings it back.
        JSONArray handled = readArray(ctx, KEY_HANDLED);
        for (int i = 0; i < handled.length(); i++) {
            if (id.equals(handled.optString(i))) return false;
        }
        for (int i = 0; i < queue.length(); i++) {
            if (id.equals(queue.getJSONObject(i).optString("id"))) return false;
        }
        queue.put(item);
        while (queue.length() > MAX_QUEUE) queue.remove(0);
        prefs(ctx).edit().putString(KEY_QUEUE, queue.toString()).apply();
        return true;
    }

    static synchronized JSONArray readQueue(Context ctx) {
        return readArray(ctx, KEY_QUEUE);
    }

    static JSONArray readArray(Context ctx, String key) {
        try {
            return new JSONArray(prefs(ctx).getString(key, "[]"));
        } catch (JSONException e) {
            return new JSONArray();
        }
    }

    /** Removes handled items (logged or skipped in the app). */
    static synchronized void remove(Context ctx, Set<String> ids) {
        JSONArray queue = readQueue(ctx);
        JSONArray kept = new JSONArray();
        for (int i = 0; i < queue.length(); i++) {
            JSONObject o = queue.optJSONObject(i);
            if (o != null && !ids.contains(o.optString("id"))) kept.put(o);
        }
        JSONArray handled = readArray(ctx, KEY_HANDLED);
        for (String id : ids) handled.put(id);
        while (handled.length() > MAX_HANDLED) handled.remove(0);
        prefs(ctx).edit().putString(KEY_QUEUE, kept.toString()).putString(KEY_HANDLED, handled.toString()).apply();
    }

    private static SharedPreferences prefs(Context ctx) {
        return ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
    }
}
