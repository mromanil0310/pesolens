# Building the PesoLens iOS app

PesoLens wraps the existing web app in a native iOS shell using
[Capacitor](https://capacitorjs.com). Same web code — same correctness
rules, same privacy posture, same CSP — just packaged as an iOS app you
can run in the iOS Simulator, install on your own iPhone through Xcode,
or publish to the App Store.

> See [ANDROID-BUILD.md](ANDROID-BUILD.md) for the Android side. The two
> platforms share one `capacitor.config.json` and one Capacitor version
> pin (8.7.1).

## What you need (one-time)

iOS development requires **macOS**. Windows and Linux cannot build or
sign iOS apps.

| Piece | What it is | Cost |
|---|---|---|
| **Xcode** | Apple's IDE, ships with the iOS SDK and iOS Simulator | Free, Mac App Store, ~10 GB download |
| **Node.js 22+** | Same version used for the web build (`node -v`) | Free |
| **Free Apple ID** | Signs a build for your *own* iPhone, certificate expires every 7 days | Free |
| **Apple Developer Program** | Signs builds for *other* iPhones (TestFlight), App Store publishing, 1-year certificates | $99/year |

Capacitor 8 on iOS uses **Swift Package Manager**, not CocoaPods — no
`pod install` step. Xcode downloads the Swift packages on first open.

## Build and run in the iOS Simulator (no iPhone needed)

The iOS Simulator is a virtual iPhone that runs on your Mac. It is
bundled with Xcode and does not need any Apple account.

From the project root, after any change to the web app:

```bash
npm run cap:sync
```

Open the generated Xcode project:

```bash
npx cap open ios
```

Xcode opens `ios/App/App.xcodeproj`. In Xcode's top toolbar:

1. Pick a Simulator device from the scheme menu — e.g. **iPhone 15**.
2. Click the ▶ Run button, or press ⌘R.

The first build downloads the Capacitor Swift package (~20 seconds) and
then launches the Simulator. PesoLens loads the bundled web app at
`https://localhost/` inside the WKWebView.

## Install on your own iPhone (free, no Apple Developer account)

1. Plug your iPhone into your Mac with a cable, unlock it, trust the
   Mac if prompted.
2. In Xcode: **Settings → Accounts → +** and sign in with your Apple ID.
3. In the Xcode project navigator, select the **App** target →
   **Signing & Capabilities** → **Team** → pick your Apple ID team
   (**Personal Team**).
4. Change the **Bundle Identifier** if Xcode warns that
   `com.pesolens.app` is already taken by someone else (for a personal
   build, something like `com.<yourname>.pesolens` works).
5. From the device menu pick your real iPhone, click ▶ Run.
6. On the iPhone: **Settings → General → VPN & Device Management →**
   trust the developer certificate.

The free personal-team certificate expires after **7 days**. When the
app refuses to launch, rebuild from Xcode to refresh it.

## Publish to TestFlight or the App Store

Requires the **$99/year Apple Developer Program** account. Sign up on
your own; this document does not do that for you.

Then:

1. In Xcode, pick the **Any iOS Device (arm64)** scheme destination.
2. **Product → Archive**.
3. Xcode's Organizer opens the archive; **Distribute App → App Store
   Connect → Upload**.
4. On App Store Connect, add builds to **TestFlight** for internal and
   external testers, or submit for App Store review.

The listing needs: app icons (1024 × 1024 for the store), screenshots
for each device size, a privacy policy URL, and an app-review
submission with notes.

## Privacy and security posture

These are fixed in `capacitor.config.json` and enforced by
`src/test/capacitorConfig.test.js`:

- **`server.iosScheme: "https"`** — bundled app is served at
  `https://localhost/`, keeping the CSP's `connect-src 'self'` effective
  inside the WebView. Capacitor's default is `capacitor://`, which
  would weaken CSP and break feature parity with Android.
- **`server.cleartext: false`** — no plain HTTP.
- **No `server.url`** — the app never loads from a remote origin. All
  code is bundled.
- **No `server.allowNavigation`** — the WebView cannot navigate off
  the bundled origin.
- **`ios.webContentsDebuggingEnabled: false`** — Safari's Web
  Inspector cannot attach to a release build.

Any change to these needs a matching test update. The guard is there so
the next person has to flip a setting on purpose, not by accident.

## Follow-ups not in this pass

- A real PesoLens app icon (`npx @capacitor/assets generate` from a
  1024 × 1024 PNG). Current icons are the Capacitor placeholder.
- `WKAppBoundDomains` in `Info.plist` plus
  `ios.limitsNavigationsToAppBoundDomains: true` for defence in depth.
- Native file-open for `.peso` via a UTI declaration and the Files app
  share sheet.
- `@capacitor/share`, `@capacitor/camera`, `@capacitor/local-notifications`
  plugins to replace the web versions where the native UX is better.
- A release build signed with a production certificate and
  provisioning profile from App Store Connect.
