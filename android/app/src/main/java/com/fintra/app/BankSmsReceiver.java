package com.fintra.app;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.provider.Telephony;
import android.telephony.SmsMessage;

import java.util.LinkedHashMap;
import java.util.Map;

/**
 * New SMS as they arrive (even with Fintra closed): bank debit SMS go into the
 * auto-log queue (see BankSms for what's kept). Long SMS arrive in parts; the
 * parts are joined per sender first.
 */
public class BankSmsReceiver extends BroadcastReceiver {
    @Override
    public void onReceive(Context context, Intent intent) {
        if (!Telephony.Sms.Intents.SMS_RECEIVED_ACTION.equals(intent.getAction())) return;
        SmsMessage[] parts = Telephony.Sms.Intents.getMessagesFromIntent(intent);
        if (parts == null || parts.length == 0) return;

        Map<String, StringBuilder> bodies = new LinkedHashMap<>();
        Map<String, Long> times = new LinkedHashMap<>();
        for (SmsMessage m : parts) {
            if (m == null) continue;
            String from = m.getDisplayOriginatingAddress();
            if (from == null) continue;
            StringBuilder sb = bodies.get(from);
            if (sb == null) {
                sb = new StringBuilder();
                bodies.put(from, sb);
                times.put(from, m.getTimestampMillis());
            }
            String b = m.getDisplayMessageBody();
            if (b != null) sb.append(b);
        }
        for (Map.Entry<String, StringBuilder> e : bodies.entrySet()) {
            Long t = times.get(e.getKey());
            BankSms.offer(context, e.getKey(), e.getValue().toString(), t == null ? System.currentTimeMillis() : t);
        }
    }
}
