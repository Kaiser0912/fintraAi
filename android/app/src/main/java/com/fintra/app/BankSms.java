package com.fintra.app;

import android.content.Context;
import android.content.SharedPreferences;
import android.database.Cursor;
import android.provider.Telephony;

import org.json.JSONException;
import org.json.JSONObject;

import java.util.regex.Pattern;

/**
 * Auto-log from bank SMS (READ_SMS / RECEIVE_SMS). Keeps only messages that
 *  - come from a bank-style sender ("VM-HDFCBK", "AD-SBIUPI-S"), never a
 *    personal 10-digit number,
 *  - mention a rupee amount and a debit word (debited, sent, spent, paid…),
 *  - contain no OTP / verification code.
 * They go into the on-device queue (AutoLogQueue); the web app parses them and
 * asks before logging. Only while the user has switched SMS reading on.
 * Nothing leaves the phone unless the user taps Log.
 */
final class BankSms {

    private BankSms() {}

    static final String PKG = "sms-inbox";
    private static final String KEY_LAST_SCAN = "smsLastScan";
    private static final long FIRST_SCAN_WINDOW_MS = 3L * 24 * 60 * 60 * 1000;

    private static final Pattern PHONE_NUMBER = Pattern.compile("^\\+?\\d[\\d\\s-]{8,}$");
    private static final Pattern MONEY =
        Pattern.compile("(₹|\\bRs\\.?|\\bINR)\\s*[\\d,]+|debited by\\s*[\\d,]+", Pattern.CASE_INSENSITIVE);
    private static final Pattern DEBIT =
        Pattern.compile("\\b(debited|debit|sent|spent|paid|transferred|withdrawn|trf to)\\b", Pattern.CASE_INSENSITIVE);
    private static final Pattern OTP =
        Pattern.compile("\\bOTP\\b|one[ -]?time password|verification code|\\bpasscode\\b|\\bCVV\\b", Pattern.CASE_INSENSITIVE);

    /** Why a message was kept or skipped (diagnostics, no content). */
    static String check(String address, String body) {
        if (address == null || body == null) return "empty";
        String a = address.trim();
        if (a.isEmpty() || PHONE_NUMBER.matcher(a).matches()) return "sms-personal-number";
        if (OTP.matcher(body).find()) return "otp-skipped";
        if (!MONEY.matcher(body).find()) return "sms-no-amount";
        if (!DEBIT.matcher(body).find()) return "sms-not-debit";
        return "kept";
    }

    /** Same SMS = same id, whether it came from the receiver, the inbox or a notification re-check. */
    static String idFor(String address, String body) {
        return "sms|" + (address.trim() + "|" + body.trim()).hashCode();
    }

    /** Queues a bank debit SMS. Returns the check result. */
    static String offer(Context ctx, String address, String body, long date) {
        if (!AutoLogQueue.isOn(ctx)) return "off";
        String result = check(address, body);
        // Diagnostics name bank senders only: a personal number is never kept (FIN-21).
        String sender = "sms-personal-number".equals(result) ? "personal number" : (address == null ? "" : address.trim());
        AutoLogQueue.logSeen(ctx, "sms:" + sender, date, result);
        if (!"kept".equals(result)) return result;
        try {
            JSONObject item = new JSONObject();
            item.put("id", idFor(address, body));
            item.put("pkg", PKG);
            item.put("kind", "sms");
            item.put("title", address.trim());
            item.put("text", body.trim());
            item.put("postedAt", date);
            AutoLogQueue.enqueue(ctx, item);
        } catch (JSONException ignored) {
        }
        return result;
    }

    /** Reads bank SMS that arrived since the last scan (first time: the last 3 days). Returns how many were kept. */
    static int scanInbox(Context ctx) {
        if (!AutoLogQueue.isOn(ctx)) return 0;
        SharedPreferences p = AutoLogQueue.prefs(ctx);
        long since = p.getLong(KEY_LAST_SCAN, System.currentTimeMillis() - FIRST_SCAN_WINDOW_MS);
        long newest = since;
        int kept = 0;
        String[] cols = {Telephony.Sms.ADDRESS, Telephony.Sms.BODY, Telephony.Sms.DATE};
        try (Cursor c = ctx.getContentResolver().query(
            Telephony.Sms.Inbox.CONTENT_URI, cols, Telephony.Sms.DATE + " > ?",
            new String[]{String.valueOf(since)}, Telephony.Sms.DATE + " ASC")) {
            if (c == null) return 0;
            int n = 0;
            while (c.moveToNext() && n++ < 300) {
                String address = c.getString(0);
                String body = c.getString(1);
                long date = c.getLong(2);
                if (date > newest) newest = date;
                if ("kept".equals(offer(ctx, address, body, date))) kept++;
            }
        } catch (SecurityException e) {
            return -1; // no permission
        }
        p.edit().putLong(KEY_LAST_SCAN, newest).apply();
        return kept;
    }

    static long lastScan(Context ctx) {
        return AutoLogQueue.prefs(ctx).getLong(KEY_LAST_SCAN, 0);
    }
}
