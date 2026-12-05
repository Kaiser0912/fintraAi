# Privacy review: SMS reading, stored data, deletion (FIN-21)

Reviewed 2026-12-05 against the code on `main` (Android app build 38, live site).
The user-facing version is the [privacy note](src/app/privacy/page.tsx) at `/privacy`.

## 1. SMS permission

| Check | Finding |
|---|---|
| Asked when? | Only when the user switches on Settings → Auto-log from bank SMS. Off by default (`AutoLogQueue.isOn` defaults to false). |
| Wording | The Settings card says what's read (bank debit SMS), what happens (payments confirmed, others added to the Home inbox) and that OTPs and personal messages are never kept. It also says how to remove the permission. |
| Which SMS are kept | `BankSms.check`: bank-style sender only (personal numbers skipped), must have a rupee amount and a debit word, anything with OTP / verification code / CVV / passcode skipped. |
| Inbox read | First switch-on reads the last 3 days, then only SMS newer than the last scan, max 300 per scan. |
| Off switch | Stops reading at once (receiver and scans check `isOn`) and clears the queue. |

## 2. Data on the phone

| Data | Where | Kept for | Finding |
|---|---|---|---|
| Matching bank SMS (sender, text, time) | App-private SharedPreferences `fintra_upi_notifications`, `queue` | Until the web app parses it (on next app open), max 50 | Full text is on the phone briefly; needed to parse amount and payee. Never sent off the phone. |
| Handled SMS ids | same, `handled` | Last 300 | A hash of sender + text, no content. |
| Diagnostics | same, `seen` | Last 40 | Sender, time, result. **Gap fixed:** personal phone numbers were recorded as the sender; now stored as "personal number". **Gap fixed:** now cleared when SMS reading is turned off. |
| Android backup | — | — | **Gap fixed:** `allowBackup` was `true`, so the SMS queue could be copied to Google cloud backup or a new phone. Now `allowBackup="false"` plus `data_extraction_rules.xml` excluding everything (Android 12+). |
| WebView storage | localStorage | — | Preferences (UPI app first, last category), the in-progress payment, recently logged amounts (amount + time). No SMS text. |
| Sign out | — | — | **Gap fixed:** SMS reading stayed on after sign-out, so the next person to sign in on the phone could get your payments. Sign-out now turns it off and clears the queue. |

## 3. Data on the server (Supabase, Sydney)

| Data | Finding |
|---|---|
| From SMS | Only amount, date and payee name/UPI ID (`counterparty`), as an entry with `source: "sms"` and `needsPurpose: true`. SMS text is never sent (checked `AutoLogPrompt`, `PendingPaymentPrompt`, `autoLog.ts`). |
| Entries, payees, budgets, repeats, settings, history | Keyed by `user_id`; RLS lets only the owner read or write (FIN-8). |
| Own AI key | Stored encrypted (`byo_key_cipher`), last 4 shown. |
| Chat | Not stored: in-memory checkpointer only. Server logs one metrics line per turn (model, token counts, tool names, time), no message content. |
| Analytics / tracking | None. |

## 4. Export and deletion

| Check | Finding |
|---|---|
| Export | **Gap fixed:** the CSV had only Date, Type, Category, Amount, Description. It now also has paid amount, split total and people, who paid, transfer direction, who you paid, status, source and needs-purpose. Import still works (it matches columns by name). |
| Delete account | **Gap fixed:** there was no way to delete an account. Settings → Privacy → Delete my account (type DELETE) calls `DELETE /api/account` → `delete_my_account()`, which deletes the caller's transactions, payees, budgets, repeats, month/year history and settings, then the auth user, in one transaction. It only uses `auth.uid()`; it takes no arguments. The phone's SMS reading is switched off and local storage cleared. |

## 5. Needs a new APK

The phone-side fixes (backup rules, diagnostics masking and clearing) ship in the next APK. Web fixes (export, delete, sign-out, privacy note) are live after merge.

## 6. Not done / later

- Payees in the export: entries include who you paid, but the saved-payee list itself isn't exported separately.
- A Play Store listing would need this note at a public URL (it is: `/privacy`) and Google's SMS permission declaration form.
