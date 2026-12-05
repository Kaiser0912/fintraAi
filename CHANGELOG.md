# Changelog

Fintra's Android app. The app is a shell around the live website, so most
changes reach the phone without a new APK. A new APK is needed only for the
entries marked **(new APK)**.

Versions follow `versionName` in `android/app/build.gradle`. The build number
(`versionCode`) is the GitHub Actions run number, shown in the APK file name.

## Unreleased

### Privacy (FIN-21)
- Settings → Privacy: what's kept and where, a full privacy note at `/privacy`, and **Delete my account**.
- Export now includes splits, who paid, who you paid, status and source.
- Signing out turns off SMS reading and clears what's waiting.
- Fintra's on-phone data is left out of Android backups; SMS diagnostics no longer record personal numbers and are cleared when SMS reading is turned off. **(new APK)**

### Fixes
- Pending and failed payments no longer count in totals, budgets, insights or Ask.

## 1.0.0 — 2026-12-05

First signed release. **(new APK)** Uninstall the old app once before
installing it (see [android/INSTALL.md](android/INSTALL.md)). Later builds
install over it.

### App
- New app icon and splash screen in the Fintra blue. **(new APK)**
- Long-press the icon: **Add expense** opens Pay, **Log cash** opens Add expense. **(new APK)**
- `fintra://pay` and `fintra://add` open those screens. **(new APK)**
- Signed APK, so updates install over the installed app. **(new APK)**

### Redesign
- New look: Plus Jakarta Sans, brand blue, light theme first, deep-navy dark theme.
- Bottom tabs with a raised Pay button; sidebar with Pay someone on desktop.
- New Home with a "needs a label" inbox.
- Activity: filter sheet, removable filter chips, entries grouped by day.
- Shared tab: shared entries, Someone else paid, Settle up.
- Pay, Ask and Settings screens match the redesign.
- Desktop: Pay someone shows a QR to scan with your phone.

### Pay
- Pay from Fintra: enter the amount, pick a category or split, then pay in your
  UPI app (Google Pay, PhonePe, Paytm, BHIM). Fintra asks "Did it go through?"
  when you come back, and logs it only if it did.
- Scan a verified shop's QR in Fintra; it opens in the UPI app exactly as scanned.
- Settings → Payments: choose the UPI app listed first.

### Auto-log from bank SMS (optional, off by default)
- Reads bank debit SMS on the phone. Confirms payments started in Fintra, and
  adds ones made elsewhere to the Home inbox to label. **(new APK)**
- Skips payments already logged, so nothing is counted twice.
- OTPs and personal messages are never kept.

### Earlier
- Google sign-in inside the app. **(new APK)**
- Camera permission for scanning QR codes. **(new APK)**
- The app opens on Home, not the website's landing page.
