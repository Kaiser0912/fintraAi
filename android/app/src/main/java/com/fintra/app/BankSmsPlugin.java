package com.fintra.app;

import android.Manifest;

import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.PermissionState;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;

import org.json.JSONException;
import org.json.JSONObject;

import java.util.HashSet;
import java.util.Set;

/**
 * Auto-log from bank SMS, bridge to the web app. Optional: off until the user
 * switches it on in Settings.
 *  status()          → { granted, on, lastScan }
 *  setOn({ on })     → { granted, on }  on=true asks for SMS permission first, then reads the inbox
 *  scan()            → { granted, on, kept } reads new bank SMS from the inbox
 *  getPending()      → { items: [{ id, pkg, kind, title, text, postedAt }] }
 *  remove({ ids })   → drops handled items (logged or skipped) and remembers them
 *  getDiagnostics()  → { granted, on, lastScan, queued, seen: [{ pkg, at, result }] }  (no message text)
 *  event "captured"  → a new bank SMS while the app is open
 */
@CapacitorPlugin(
    name = "BankSms",
    permissions = {
        @Permission(alias = "sms", strings = { Manifest.permission.READ_SMS, Manifest.permission.RECEIVE_SMS })
    }
)
public class BankSmsPlugin extends Plugin {

    @Override
    public void load() {
        AutoLogQueue.activePlugin = this;
    }

    @Override
    protected void handleOnDestroy() {
        if (AutoLogQueue.activePlugin == this) AutoLogQueue.activePlugin = null;
    }

    void onCaptured(JSONObject item) {
        try {
            notifyListeners("captured", JSObject.fromJSONObject(item));
        } catch (JSONException ignored) {
        }
    }

    private boolean granted() {
        return getPermissionState("sms") == PermissionState.GRANTED;
    }

    private JSObject state() {
        JSObject ret = new JSObject();
        ret.put("granted", granted());
        ret.put("on", AutoLogQueue.isOn(getContext()) && granted());
        ret.put("lastScan", BankSms.lastScan(getContext()));
        return ret;
    }

    @PluginMethod
    public void status(PluginCall call) {
        call.resolve(state());
    }

    @PluginMethod
    public void setOn(PluginCall call) {
        boolean on = Boolean.TRUE.equals(call.getBoolean("on", false));
        if (!on) {
            AutoLogQueue.setOn(getContext(), false);
            call.resolve(state());
            return;
        }
        if (granted()) {
            turnOn(call);
            return;
        }
        requestPermissionForAlias("sms", call, "smsPermissionResult");
    }

    @PermissionCallback
    private void smsPermissionResult(PluginCall call) {
        if (granted()) turnOn(call);
        else call.resolve(state());
    }

    private void turnOn(PluginCall call) {
        AutoLogQueue.setOn(getContext(), true);
        BankSms.scanInbox(getContext());
        call.resolve(state());
    }

    @PluginMethod
    public void scan(PluginCall call) {
        JSObject ret = state();
        ret.put("kept", granted() ? Math.max(0, BankSms.scanInbox(getContext())) : 0);
        call.resolve(ret);
    }

    @PluginMethod
    public void getPending(PluginCall call) {
        JSObject ret = new JSObject();
        try {
            ret.put("items", new JSArray(AutoLogQueue.readQueue(getContext()).toString()));
        } catch (JSONException e) {
            ret.put("items", new JSArray());
        }
        call.resolve(ret);
    }

    @PluginMethod
    public void remove(PluginCall call) {
        JSArray ids = call.getArray("ids");
        Set<String> set = new HashSet<>();
        if (ids != null) {
            for (int i = 0; i < ids.length(); i++) {
                String id = ids.optString(i, null);
                if (id != null) set.add(id);
            }
        }
        AutoLogQueue.remove(getContext(), set);
        call.resolve();
    }

    @PluginMethod
    public void getDiagnostics(PluginCall call) {
        JSObject ret = state();
        ret.put("queued", AutoLogQueue.readQueue(getContext()).length());
        try {
            ret.put("seen", new JSArray(AutoLogQueue.seen(getContext()).toString()));
        } catch (JSONException e) {
            ret.put("seen", new JSArray());
        }
        call.resolve(ret);
    }
}
