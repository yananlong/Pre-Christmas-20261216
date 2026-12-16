# Android app

Wink Wink, Nudge Nudge's Android app embeds its browser in a separate native `WebView`. The
React app shell and the browser do not share a JavaScript bridge: a website
cannot call Capacitor plugins or read the provider key held by the app shell.
An optional Android overlay session can display action tiles over another app.

## Requirements

- Node.js 22 or later and npm.
- Rust and Cargo, with the `wasm32-unknown-unknown` target installed (the
  build bundles the on-device task state machine as WebAssembly).
- JDK 17 or later (the project has been built with JDK 21).
- Android SDK Platform 36, Android SDK Build Tools, and Platform Tools (`adb`).
- An Android device or emulator running Android 7.0 / API 24 or later. Eye
  tracking needs a working front-facing camera; the camera feature is optional,
  and the on-screen controls remain available without it.

Set `JAVA_HOME` and `ANDROID_HOME` (or `ANDROID_SDK_ROOT`) for your machine.
Run `rustup target add wasm32-unknown-unknown` if needed. No Android Studio
project setup is required; Gradle uses the checked-in wrapper.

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
adb shell monkey -p org.eyenav.mobile 1
```

An optional GitHub Actions workflow is provided as
`mobile/ci/android-debug.yml.example`. A maintainer with GitHub's `workflow`
permission can place it under `.github/workflows/` to build pull requests and
upload an APK plus checksum as a 14-day artifact. The example is not active in
this branch. Builds are debug-signed, not signed for release.

The `assets` build step may fetch the pinned MediaPipe face model on a fresh
checkout. It verifies the downloaded file's SHA-256 before using it.

## Device smoke check

1. Open a HTTPS site, rotate the device, scroll the app if needed, and use the
   browser back control. The browser surface should stay aligned with its
   visible pane.
2. Try an HTTP address. Wink Wink, Nudge Nudge should reject it. HTTPS pages that redirect to
   HTTP, request camera/microphone access, or try to open a popup should also
   be blocked.
3. On first launch follow eye setup: grant camera access, position your face,
   follow the calibration dot and try the eye-selection practice. Check denial,
   retry, cancellation and **Replay eye setup** in settings. Calibration is
   session-only; stopping the camera or rotating the device requires
   calibration again, and rotation pauses a cross-app session rather than using
   stale geometry. The tracker requests the front camera at an ideal 640×480
   with audio disabled.
4. Start a browser task and verify the consent prompts and resulting screenshot
   are legible. Background and foreground the app to check that the browser
   surface returns in the same position.
5. Grant **Display over other apps** from the app's Android settings screen,
   then start the overlay from Wink Wink, Nudge Nudge. The persistent notification contains
   a Stop action.
6. To enable cross-app controls, open Android Accessibility settings and
   explicitly enable **Wink Wink, Nudge Nudge app detection and gestures**. Switch
   to another app. Wink Wink, Nudge Nudge should clear the old tiles, pause, and ask whether to
   use Wink Wink, Nudge Nudge in the newly identified app. Choose **Keep paused** and confirm
   no actions are sent. Start a fresh overlay session and choose **Use in this
   app**. The prompt also supports eye holds: look left for Use and right for
   Keep paused. In browsing mode the overlay draws a cross over any
   approved app: Scroll up at top-centre, Scroll down at bottom-centre, Back at
   the left edge and Controls at the right edge, with the centre of the screen
   left clear. Only the label tiles take taps. Gaze at the top/bottom edge for
   500 ms also scrolls; return to the middle before repeating. Open the
   Controls tile to show four choices: Back, Head motion, Pause and Close
   controls. Instagram and Deliveroo replace the browsing cross with their own
   (up to four) workflow choices in a fixed 2x2 quadrant grid, as does the
   Controls menu. Bringing this app itself to the front never shows an
   app-switch prompt; the session stays paused until you switch to another
   app. Keyboard windows (enabled input methods) are not treated as an app
   switch, so typing in an approved app does not trigger a prompt.
   Confirm scrolling is disabled while those choices are visible. Select a
   control by holding either eye closed for the configured time (700 ms by
   default) and releasing, twice over the same tile within eight seconds.
   A short closure, loss of face, or a gap in camera frames cancels the hold.
   Adjust the hold time from 500 to 1500 ms in Task & settings. If the background
   camera stream is suspended, two deliberate taps on the same tile are the
   native fallback. Switch apps again and confirm the new app is paused for
   approval. Stop from the notification action.
7. Open Controls and use **Head motion On/Off**. When On, the first valid
   head pose becomes neutral and subsequent movement adds a bounded offset to
   gaze focus. The switch never sends navigation; when Off, gaze and blink
   selection remain available. This experimental focus assist needs testing on
   a real device; head motion alone never selects a control.

The native Java module can be checked without a device using:

```sh
cd mobile/android
./gradlew :app:compileDebugJavaWithJavac
./gradlew :app:testDebugUnitTest
```

Workflow capabilities (a snapshot of an allow-listed app, node click/scroll, and
at most four choices) are described in `src/workflows/README.md`. On a device,
after approving an allow-listed app, verify that `getForegroundSnapshot()` returns
labels but no password or typed text, that switching apps pauses and invalidates
earlier node ids, and that stopping the overlay makes every call return
`blocked`.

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
  to the website in the separate browser view. A Modal API key is the same:
  the proxy token (`wk-….ws-…`), an https endpoint URL and a model name. It
  replaces the vision model key whenever it is filled in, including when a
  vision model key is also present.
  The key is sent only to that https endpoint. OpenRouter is unchanged.
- The browser agent's task state machine and action validation run in a local
  Rust/WASM module. JavaScript handles browser operations and provider network
  I/O; task inputs and model replies are still sent to the selected provider.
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
- The system overlay requires the user to grant Android's **Display over
  other apps** special access. A foreground service keeps the user-started
  overlay alive and shows a persistent notification with a Stop action. On
  Android 14 and later, the service uses the `specialUse` foreground-service
  type with a declared overlay-session purpose; Android may restrict this type
  and store/device behavior varies. See [Android's special-use service type
  reference](https://developer.android.com/reference/android/content/pm/ServiceInfo#FOREGROUND_SERVICE_TYPE_SPECIAL_USE).
- Overlay drawing works without Accessibility. Cross-app target matching,
  the built-in Scroll/Back actions and workflow capabilities require a separate,
  optional Accessibility service that the user enables in Android settings. It
  subscribes only to window-state events, which give source package names, and
  sends only explicitly confirmed scroll, Back or node actions. A gaze dwell in
  browsing can send a scroll, while Back requires deliberate confirmation. When a foreground
  package changes, Wink Wink, Nudge Nudge pauses, discards old tiles and held nodes, and asks
  before binding the newly detected app. If the service is disconnected or
  cannot identify a package, it fails closed. An event's package is its source,
  not a guaranteed foreground query: delayed, absent, or non-activity events can
  leave the last reported package stale. This check cannot guarantee detection
  of every app switch, especially on OEM Android versions. App names may fall
  back to package IDs when Android does not expose a label. See [Android's
  AccessibilityEvent reference](https://developer.android.com/reference/android/view/accessibility/AccessibilityEvent).
- The service declares `canRetrieveWindowContent` so workflow modules can read
  the visible labels of an approved app (see `src/workflows/README.md`). A read
  happens only on request, only while an overlay session is active and unpaused,
  only for the approved foreground app, and only if its package is on a native
  allow-list. It returns a short, cleaned subset of fields (text, content
  description, resource id, bounds, class, and click/scroll flags), omits password
  fields, and hides the text of editable fields. There is no keystroke
  capture, text entry or screenshot. Node references are discarded on any app
  switch, pause or stop, and a node is only clicked or scrolled if it is unchanged
  since it was read.
- Cross-app controls are generic Scroll/Back/Pause/Stop controls, plus up to
  four choices that a workflow module can offer. The native layer has no
  model-driven actions for other apps. This build does not capture another
  app's screen and does not send accessibility text to a provider on its own. After the user starts eye tracking,
  Android also attempts a camera foreground service while the overlay session
  is active. The shared WebView gaze loop can then highlight and select a
  control with two deliberate holds and releases of either eye, or scroll in
  browsing mode with a gaze dwell; native
  two-tap selection remains available if the camera stream pauses. This
  background camera path and blink selection have **not been tested on a
  physical Android device** and may be blocked or suspended by Android, the
  WebView, or the device vendor. Do not consider cross-app gaze selection
  verified until the device smoke check passes.
- Accessibility APIs are sensitive and may require review for store
  distribution. The service does not declare `isAccessibilityTool`; Google's
  [AccessibilityService policy](https://support.google.com/googleplay/android-developer/answer/10964491?hl=en)
  explains the limited accessibility-tool exception and automation rules.
- The declared minimum is API 24, but this environment has no attached Android
  device, so overlay permission flows, package-change events, OEM WebView
  differences, camera behavior, and visual alignment still need hardware
  testing. Protected apps may hide overlays or reject injected gestures; Wink Wink, Nudge Nudge
  does not bypass those platform protections.
