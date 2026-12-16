# Android app

Glance's Android app embeds its browser in a separate native `WebView`. The
React app shell and the browser do not share a JavaScript bridge: a website
cannot call Capacitor plugins or read the provider key held by the app shell.
The app currently controls pages only inside this browser; it does not draw
over other apps or use an Accessibility service.

## Requirements

- Node.js 22 or later and npm.
- JDK 17 or later (the project has been built with JDK 21).
- Android SDK Platform 36, Android SDK Build Tools, and Platform Tools (`adb`).
- An Android device or emulator running Android 7.0 / API 24 or later. Eye
  tracking needs a working front-facing camera; the camera feature is optional,
  and the on-screen controls remain available without it.

Set `JAVA_HOME` and `ANDROID_HOME` (or `ANDROID_SDK_ROOT`) for your machine.
No Android Studio project setup is required; Gradle uses the checked-in wrapper.

## Build and install a debug APK

From the repository root:

```sh
cd mobile
npm ci
npm run build
npx cap sync android
cd android
./gradlew assembleDebug
```

The APK is written to
`mobile/android/app/build/outputs/apk/debug/app-debug.apk`. Install it on a
connected device or running emulator with:

```sh
adb install -r app/build/outputs/apk/debug/app-debug.apk
adb shell monkey -p org.glance.mobile 1
```

The `assets` build step may fetch the pinned MediaPipe face model on a fresh
checkout. It verifies the downloaded file's SHA-256 before using it.

## Device smoke check

1. Open a HTTPS site, rotate the device, scroll the app if needed, and use the
   browser back control. The browser surface should stay aligned with its
   visible pane.
2. Try an HTTP address. Glance should reject it. HTTPS pages that redirect to
   HTTP, request camera/microphone access, or try to open a popup should also
   be blocked.
3. Start eye tracking and grant the Android camera permission. Confirm that
   calibration and gaze selection work, then stop tracking and confirm camera
   access ends. The gaze model requests the front camera at an ideal 640×480
   resolution with audio disabled.
4. Start a browser task and verify the consent prompts and resulting screenshot
   are legible. Background and foreground the app to check that the browser
   surface returns in the same position.

The native Java module can be checked without a device using:

```sh
cd mobile/android
./gradlew :app:compileDebugJavaWithJavac
```

## Privacy and limits

- The Android camera permission is requested when eye tracking starts. Camera
  frames are processed locally for gaze tracking and are not sent to a model
  provider. The in-app browser independently denies all website camera and
  microphone permission requests.
- A browser task sends the current page URL and screenshots to the provider
  selected in the app. Screenshots may contain personal information. Review
  the page before starting a task and the provider's data handling terms.
- The provider API key is held in app memory for the current session and is
  sent to that provider in the request authorization header. It is not exposed
  to the website in the separate browser view.
- Top-level browser navigation is restricted to HTTPS. File and content URL
  access, mixed content, popups, TLS certificate exceptions, and third-party
  cookies are disabled. Some sites that depend on third-party cookies or
  popups may not work.
- The browser permits JavaScript and first-party site storage so websites can
  work normally. It is not a private-browsing session: site cookies and local
  storage can persist on the device. Android app backup is disabled.
- Screenshots are limited to the visible browser pane and downscaled to at
  most 1280 pixels wide. On Android versions before API 26 the app uses the
  WebView drawing fallback, whose captures may differ from the newer
  PixelCopy path.
- The declared minimum is API 24, but this environment has no attached Android
  device, so camera behavior, OEM WebView differences, and on-device visual
  alignment still need hardware testing.
