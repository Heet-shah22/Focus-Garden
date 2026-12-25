# Focus Garden — Native Android App (Kotlin)

A real native Android app with custom focus durations and an **optional Accessibility-based App Blocker** that pauses distracting apps (Instagram, YouTube, WhatsApp, Discord, games, etc.) while your focus timer is running.

## Features
- **Custom Focus Durations:** Quick presets (`15m`, `25m`, `45m`, `60m`) + custom minute input (`1–180 min`) saved in `SharedPreferences`.
- **Optional Focus Lock:**
  - Toggle **Focus Lock** ON/OFF anytime (starts **OFF**).
  - Real installed-app picker lets you choose any distracting apps to pause.
  - Shows a calm botanical dark-green reminder screen with live countdown whenever a blocked app is opened during an active session.
  - **Built-in safety:** System apps, Settings, Phone/Dialer, your launcher, and Focus Garden itself can never be blocked. Automatically unlocks when the timer pauses, resets, expires, or **Emergency Unlock** is tapped.
- **Privacy:** Does not read screen text, requires no internet, and sends zero data off your phone.

## How to Build & Install on Your Phone (Android Studio)
1. Install **Android Studio** (includes JDK 17 + Android SDK automatically).
2. Open this folder:
   ```text
   Documents\Skydive\focus-garden\android-app
   ```
3. Let Gradle sync finish (automatically downloads Kotlin, AGP, and Material 3 dependencies).
4. Connect your Android phone with **USB Debugging** enabled (or click **Build → Build Bundle(s) / APK(s) → Build APK(s)** to get `app-debug.apk` and copy it to your phone).
5. Install and open **Focus Garden**:
   - Tap **Enable App Blocker Access** → enable **Focus Garden** in Android Accessibility Settings.
   - Tap **Choose Blocked Apps** → check distracting apps (e.g., Instagram, YouTube, WhatsApp).
   - Turn ON **Focus Lock**, pick your time, and tap **Start**!

> **Android 13+ note:** If Android grays out the Accessibility toggle for sideloaded APKs (*"Restricted setting"*), go to **Settings → Apps → Focus Garden → ⋮ menu (top-right) → Allow restricted settings**, then enable Accessibility.
