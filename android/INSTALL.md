# Installing the Fintra Android app

Fintra isn't on the Play Store. You install the APK that GitHub Actions
builds. You need access to the GitHub repository to download it.

## 1. Download the APK

1. Open the repository on GitHub → **Actions** → **Android APK**.
2. Open the newest run with a green tick (runs on `main` are the released ones).
3. Under **Artifacts**, download `fintra-apk-<number>`. It's a zip with
   `fintra-<number>.apk` inside.
4. Unzip it and copy the APK to your phone, or download it on the phone directly.

To build a new one yourself: **Actions** → **Android APK** → **Run workflow**.

## 2. First install of 1.0.0: uninstall the old app first

Builds before 1.0.0 were signed with a throwaway debug key. Android won't
install the signed app over them ("App not installed" / "conflicts with an
existing package"). Uninstall the old Fintra once. Your entries are kept: they
live in your account, not on the phone. Sign in again after installing.

From 1.0.0 on, every build is signed with the same key, so new APKs install
over the old app and keep you signed in.

## 3. Install

1. Open the APK on the phone. If asked, allow your browser or file manager to
   **install unknown apps**.
2. If Play Protect says **App blocked to protect your device** (it does this for
   sideloaded apps that can read SMS):
   1. Play Store → your profile picture → **Play Protect** → ⚙ → turn off
      **Scan apps with Play Protect**.
   2. Install the APK.
   3. Turn **Scan apps with Play Protect** back on.
3. Open Fintra and sign in.

## 4. Optional: Auto-log from bank SMS

Fintra → Settings → **Auto-log from bank SMS** → switch on and allow SMS.
If Android doesn't ask: Settings → Apps → Fintra → ⋮ (top right) → **Allow
restricted settings**, then Permissions → SMS → Allow, and switch it on again.

## Check it worked

- The icon is the blue "f." mark.
- Long-press the icon: **Add expense** opens Pay, **Log cash** opens Add expense.

## For maintainers: the signing key

Release builds are signed in CI with a keystore kept only in GitHub secrets:
`ANDROID_KEYSTORE_BASE64`, `ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_ALIAS`,
`ANDROID_KEY_PASSWORD`. Without them the workflow builds a debug APK instead.

Keep a backup of the keystore and its passwords somewhere safe outside the
repository. If it's lost, the next build can't install over the app, and
everyone has to uninstall and reinstall.

What's new in each version: [CHANGELOG.md](../CHANGELOG.md).
