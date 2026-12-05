package com.fintra.app;

import android.content.Context;
import android.content.SharedPreferences;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

import java.util.Set;

/**
 * Auto-log from bank SMS: the on-device queue the web app reads.
 *  - queue: bank debit SMS waiting for "Log it?" (max 50)
 *  - handled: ids already logged or skipped, so a re-scan doesn't bring them back (max 300)
 *  - seen: diagnostics, sender + time + result, never the message text (max 40)
 *  - on: the user's switch (off by default); nothing is kept while it's off
 * Nothing leaves the phone unless the user taps Log in Fintra.
 */
final class AutoLogQueue {

    private AutoLogQueue() {}

    static final String PREFS = "fintra_upi_notifications"; // name kept so existing installs keep their data
    private static final String KEY_QUEUE = "queue";
    private static final String KEY_HANDLED = "handled";
    private static final String KEY_SEEN = "seen";
    private static final String KEY_ON = "smsOn";
    private static final int MAX_QUEUE = 50;
    private static final int MAX_HANDLED = 300;
    private static final int MAX_SEEN = 40;

    /** Set while the app is open, so new SMS show up straight away. */
    static volatile BankSmsPlugin activePlugin;

    static SharedPreferences prefs(Context ctx) {
        return ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
    }

    static boolean isOn(Context ctx) {
        return prefs(ctx).getBoolean(KEY_ON, false);
    }

    static void setOn(Context ctx, boolean on) {
        SharedPreferences.Editor e = prefs(ctx).edit().putBoolean(KEY_ON, on);
        // Turning it off also drops anything waiting and the diagnostics (FIN-21).
        if (!on) e.putString(KEY_QUEUE, "[]").putString(KEY_SEEN, "[]");
        e.apply();
    }

    /** Adds to the queue unless already there or already handled. Returns true when added. */
    static synchronized boolean enqueue(Context ctx, JSONObject item) throws JSONException {
        String id = item.getString("id");
        JSONArray handled = readArray(ctx, KEY_HANDLED);
        for (int i = 0; i < handled.length(); i++) {
            if (id.equals(handled.optString(i))) return false;
        }
        JSONArray queue = readArray(ctx, KEY_QUEUE);
        for (int i = 0; i < queue.length(); i++) {
            if (id.equals(queue.getJSONObject(i).optString("id"))) return false;
        }
        queue.put(item);
        while (queue.length() > MAX_QUEUE) queue.remove(0);
        prefs(ctx).edit().putString(KEY_QUEUE, queue.toString()).apply();
        BankSmsPlugin plugin = activePlugin;
        if (plugin != null) plugin.onCaptured(item);
        return true;
    }

    static synchronized JSONArray readQueue(Context ctx) {
        return readArray(ctx, KEY_QUEUE);
    }

    /** Removes handled items (logged or skipped in the app) and remembers them. */
    static synchronized void remove(Context ctx, Set<String> ids) {
        JSONArray queue = readArray(ctx, KEY_QUEUE);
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

    static synchronized void logSeen(Context ctx, String source, long at, String result) {
        JSONArray seen = readArray(ctx, KEY_SEEN);
        try {
            JSONObject o = new JSONObject();
            o.put("pkg", source);
            o.put("at", at);
            o.put("result", result);
            seen.put(o);
        } catch (JSONException ignored) {
        }
        while (seen.length() > MAX_SEEN) seen.remove(0);
        prefs(ctx).edit().putString(KEY_SEEN, seen.toString()).apply();
    }

    static JSONArray seen(Context ctx) {
        return readArray(ctx, KEY_SEEN);
    }

    private static JSONArray readArray(Context ctx, String key) {
        try {
            return new JSONArray(prefs(ctx).getString(key, "[]"));
        } catch (JSONException e) {
            return new JSONArray();
        }
    }
}
