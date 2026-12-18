# Building the PesoLens Android app

PesoLens wraps the existing web app in a native Android shell using
[Capacitor](https://capacitorjs.com). Same web code — same correctness
rules, same privacy posture, same CSP — just packaged as an `.apk` you can
install on a phone or publish to Google Play.

> This document covers Android only. For iOS see
> [IOS-BUILD.md](IOS-BUILD.md) — same Capacitor pin, different toolchain
> (Xcode and Swift Package Manager on a Mac).

## What you need (one-time)

All free, all via Homebrew. The versions below are the ones that
produced the first working APK on 2026-12-17.

```bash
brew install openjdk@21                        # Capacitor 8 needs JDK 21, not 17
brew install --cask android-commandlinetools   # sdkmanager, adb, build-tools
brew install --cask android-studio             # optional: the IDE
```

Then accept the SDK licenses and download the three SDK pieces
Capacitor 8 scaffolded against:

```bash
export ANDROID_SDK_ROOT=/opt/homebrew/share/android-commandlinetools
export ANDROID_HOME=$ANDROID_SDK_ROOT
yes | sdkmanager --licenses
sdkmanager "platforms;android-36" "build-tools;36.0.0" "platform-tools"
```

Point Gradle at that SDK (one-time, gitignored):

```bash
echo "sdk.dir=/opt/homebrew/share/android-commandlinetools" \
  > android/local.properties
```

Make sure the project's npm deps are installed in the project itself,
not only in a scratchpad copy — Gradle reads `@capacitor/android` from
`node_modules/` at the project root:

```bash
npm install
```

PesoLens runs on Node 22+ (`node -v`); you already have that. A Google
Play Developer account is a separate $25 one-time fee and is only
needed to publish on the Play Store, not to install the app on your
own phone.

## Build a debug APK

From the project root, after each change to the web app:

```bash
npm run cap:sync
```

That rebuilds `dist/` and copies it into `android/app/src/main/assets/public/`.

Then produce the APK with either path.

### A. In Android Studio

1. Open Android Studio → **Open** → pick the project's `android/` folder.
2. Wait for Gradle sync to finish (first time: several minutes).
3. **Build → Build Bundle(s) / APK(s) → Build APK(s)**.
4. Click **locate** in the toast to open
   `android/app/build/outputs/apk/debug/app-debug.apk`.

### B. From the command line

```bash
export JAVA_HOME=/opt/homebrew/opt/openjdk@21
export PATH=$JAVA_HOME/bin:$PATH
cd android && ./gradlew assembleDebug --no-daemon
```

The APK lands at `android/app/build/outputs/apk/debug/app-debug.apk`
(about 12 MB on the first build; Gradle itself downloads ~160 MB the
first time and caches ~500 MB of AndroidX under `~/.gradle`).

## Install on your phone

1. On the phone: **Settings → About phone** → tap **Build number** seven
   times to enable Developer options.
2. **Developer options → USB debugging: on**.
3. Plug the phone into the Mac with a USB cable, accept the trust prompt
   on the phone.
4. `adb install -r android/app/build/outputs/apk/debug/app-debug.apk`

Or copy the `.apk` to the phone (AirDrop → Files app on Android is not a
thing; use a cable, email, or a cloud drive), then open it there and tap
**Install** (you may need to allow "Install unknown apps" for the app you
opened it from).

## What this debug APK does today

- Opens PesoLens full screen as an app from the launcher, same look as the
  web app does.
- Keeps everything offline. All code and assets are bundled in the APK.
  No network calls happen at runtime (see `src/test/network-guard.test.js`
  and `scripts/scan-bundle.mjs` for the gates).
- Stores records in the WebView's IndexedDB. This is the same storage the
  web app uses — same `.peso` backups, same OCR, same CSV / Excel / PDF
  import.

## What it does not do yet

- **App icon**: default Capacitor "C" placeholder. The real PesoLens icon
  goes in with `@capacitor/assets` in a follow-up.
- **`.peso` file open from Files / Share Sheet**: needs an Android intent
  filter + a small bridge to feed the file into the existing `importPeso`
  flow. Not wired yet — you can still open a `.peso` from inside the app.
- **Camera capture for receipts**: uses the browser `getUserMedia` today.
  Works on most Android WebViews but a `@capacitor/camera` replacement is
  more reliable; follow-up.
- **"Time to record" reminder**: the service-worker notification runs inside
  the WebView, so it only fires while the app is open. A
  `@capacitor/local-notifications` replacement makes it fire when the app
  is closed; follow-up.
- **Play Store signing and listing**: a debug APK is signed with a debug
  key. A release APK/AAB for the Play Store needs a real keystore, which
  must be stored outside this repository and never committed. That is a
  separate step, tracked in `context/2026-12-17_Store-Publishing-Plan.md`.

## Rebuild after a web change

```bash
npm run cap:sync
cd android && ./gradlew assembleDebug
```

## Rules this project keeps

Capacitor must not weaken the privacy guarantees of the web app. Every
one of these is enforced by a test in `src/test/capacitorConfig.test.js`:

- `webDir: "dist"` — the app is always loaded from the bundled build,
  never from a remote URL (no `server.url`).
- `server.cleartext: false` and `android.allowMixedContent: false` — no
  plain HTTP.
- `server.androidScheme: "https"` — the app origin is `https://localhost`
  so the CSP's `connect-src 'self'` still protects us inside the WebView.
- `android.webContentsDebuggingEnabled: false` — the Chrome DevTools bridge
  stays off on release builds.
- No `server.allowNavigation` — the shell is never allowed to navigate to
  another origin.

See also `context/2026-12-17_Store-Publishing-Plan.md` for the full route
from here to the Play Store and App Store.
