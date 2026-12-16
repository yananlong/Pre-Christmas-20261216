# Glance for iPhone and iPad

Glance is a Capacitor app with a local React interface, a separate native `WKWebView` for HTTPS pages, and a Rust agent state machine compiled to WebAssembly. The website view has no Capacitor bridge; the agent can read its screenshots and ask it to perform a small set of approved actions.

## Build prerequisites

- macOS with Xcode and an iOS 15 or newer iPhone or iPad target.
- Node.js 22.12 or newer, npm, Rust stable through `rustup`, and the `wasm32-unknown-unknown` target.
- An Apple signing team to install the app on a device.
- Network access for npm dependencies and the first MediaPipe face model download. The selected model API also needs network access at runtime.

Install the Rust WebAssembly target once, then build the app bundle:

```sh
cd mobile
rustup target add wasm32-unknown-unknown
npm ci
npm run build
npx cap sync ios
```

`npm run build` copies the local gaze assets, compiles `core/` to WebAssembly, places the generated module under `public/agent/`, and creates the Vite production bundle in `dist/`. The generated Rust target files, WASM file, gaze assets, and `dist/` are build outputs. The first asset build downloads the MediaPipe face landmark model and checks its SHA-256 before use.

To run the local Vite preview, use `npm run dev`. The pre-dev step prepares the same gaze assets and compiles the Rust module. The browser preview has no native browser plugin and cannot perform mobile browser tasks.

## Xcode and device run

Open `ios/App/App.xcodeproj` in Xcode. Select the `App` scheme, choose a signing team in Signing & Capabilities, then build and run on a connected iPhone or iPad. The project targets iOS 15 and supports both device families. On a device, trust the development profile if iOS asks.

For an unsigned simulator build on macOS:

```sh
xcodebuild -project ios/App/App.xcodeproj -scheme App \
  -destination 'generic/platform=iOS Simulator' \
  CODE_SIGNING_ALLOWED=NO build
```

The iOS Simulator is useful for layout and browser checks, but eye tracking requires a working front camera and should be verified on a real device.

## Device checks

1. Install and open Glance. Confirm the initial HTTPS page appears in the in-app browser.
2. Tap **Start eye tracking**. Confirm iOS asks for camera access, allow it, and finish calibration. Verify a long blink with only the left eye and with only the right eye; each should arm the tile selected by the gaze point from before eyelid closure, and a second long blink on that tile should confirm it. Denying camera access should leave browsing available and show an eye-tracking error; permission can be changed in iOS Settings.
3. Enter an HTTPS address and open it. HTTP, credential-bearing URLs, and non-HTTPS top-level redirects should be rejected.
4. Open **Task & settings**, choose a model provider, enter an API key, and start a task. Confirm that the app describes the screenshot and current website URL as information sent to that provider. Decline a proposed action and verify that the browser does not perform it; approve a click or navigation and verify the next screenshot reflects the result.
5. Move Glance to the background while eye tracking or a task is active. The camera stream and active task should stop, and the browser view should hide. Return to Glance and check that the browser is placed inside its slot again.
6. On iPad, rotate the device and resize the app in Split View. Check that the native browser remains aligned with the visible browser slot.
7. Check that VoiceOver and Switch Control can reach the labeled buttons and fields. On supported hardware, Apple's built-in Eye Tracking can control standard on-screen items with dwell; it is an iOS/iPadOS accessibility feature independent of Glance's tracker. Glance does not receive its gaze data. See Apple's [iPhone Eye Tracking guide](https://support.apple.com/en-gb/guide/iphone/iph66057d0f6/27/ios/27) and [iPad Eye Tracking guide](https://support.apple.com/en-ie/guide/ipad/ipad2cd35723/27/ipados/27).

The on-device Rust tests and JavaScript/WASM integration tests run with:

```sh
npm test
```

## Privacy and limits

- The front camera is used only by the local gaze tracker after the user starts it and grants the iOS camera permission. Frames are processed on the device by the bundled gaze model; they are not sent to the model provider. Glance does not request microphone access.
- The native browser is a separate `WKWebView` with an in-memory website data store, no Capacitor message handlers, and camera/microphone capture explicitly denied. Main-page navigation and redirects must use HTTPS. Site scripts still run as part of normal website browsing.
- Starting an assistant task sends the task text, current page URL, and screenshots to the selected model provider. Screenshots can contain private information. The API key stays in app memory for the session and is sent directly to that provider; it is not stored in the Rust module or website view.
- Rust/WASM validates agent actions, URL schemes, input bounds, approval tokens, user answers, session state, and cancellation. JavaScript and Swift still perform provider and browser I/O. Cancellation invalidates unapproved work, but cannot undo a browser action that has already been issued. Clicks and text entry are synthetic DOM events; some sites reject them or behave differently, and the app cannot guarantee that a website accepted an action.
- Glance's app controls use standard labeled HTML buttons and fields, so system accessibility input can select them. UIKit's [accessibility API](https://developer.apple.com/documentation/uikit/uiaccessibility-protocol) describes an app's own views; Glance does not receive Apple's system Eye Tracking data or another app's accessibility tree.
- **The iOS/iPadOS build does not meet the app-agnostic, cross-app requirement.** Its gaze tracker and separate `WKWebView` work while Glance is in the foreground. Public iOS/iPadOS APIs do not let an ordinary app draw Glance's interactive controls over unrelated apps or inject touch/accessibility actions into them.
- Apple's iOS 27 ScreenCaptureKit sample adds a user-picked full-display stream that can continue in the background with the `screen-capture` background mode. The stream provides screen pixels, but its public frame metadata does not identify the foreground app or report app switches. A one-time full-display permission therefore cannot enforce Glance's required pause-and-approve flow when the user changes apps. This build does not start such a stream or send captured screens to a provider. See Apple's [iOS ScreenCaptureKit sample](https://developer.apple.com/documentation/screencapturekit/capturing-screen-content-on-ios) and [frame metadata reference](https://developer.apple.com/documentation/screencapturekit/scstreamframeinfo).
- Apple's built-in Eye Tracking, AssistiveTouch, VoiceOver, and Switch Control are system accessibility tools. They can help a person use the iOS/iPadOS interface, but Glance cannot read their gaze or use them to inspect, overlay, or operate another app. A user-created Switch Control panel/recipe or a Mac companion has not been integrated as a Glance cross-app control path.
- A possible Mac companion would be a separate product: Apple's [iPhone Mirroring](https://support.apple.com/en-la/120421) is started from a paired Mac, requires the iPhone to remain locked, and has regional and hardware requirements. Apple's [macOS accessibility API](https://developer.apple.com/documentation/applicationservices/axuielement_h) is a Mac assistive-app API, not a capability this iOS app can call. [App Intents](https://developer.apple.com/documentation/appintents) expose actions that an app provides itself; they do not grant general control of other developers' apps. Glance has no macOS companion or iPhone Mirroring integration.

## Current validation environment

The repository's iOS project is checked in and the Swift plugin is listed in the Xcode target, but Xcode and Apple SDKs are required to compile it, sign it, and test camera/WebKit behavior on a device. A Linux build host can run the Rust, JavaScript, and Vite checks; it cannot complete those Apple-platform checks.
