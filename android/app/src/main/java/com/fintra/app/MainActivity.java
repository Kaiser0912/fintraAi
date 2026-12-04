package com.fintra.app;

import android.os.Bundle;

import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        // Local plugin: auto-log payments from bank SMS (optional).
        registerPlugin(BankSmsPlugin.class);
        super.onCreate(savedInstanceState);
    }
}
