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
2. Tap **Start eye tracking**. Confirm iOS asks for camera access, allow it, and finish calibration. Denying camera access should leave browsing available and show an eye-tracking error; permission can be changed in iOS Settings.
3. Enter an HTTPS address and open it. HTTP, credential-bearing URLs, and non-HTTPS top-level redirects should be rejected.
4. Open **Task & settings**, choose a model provider, enter an API key, and start a task. Confirm that the app describes the screenshot and current website URL as information sent to that provider. Decline a proposed action and verify that the browser does not perform it; approve a click or navigation and verify the next screenshot reflects the result.
5. Move Glance to the background while eye tracking or a task is active. The camera stream and active task should stop, and the browser view should hide. Return to Glance and check that the browser is placed inside its slot again.
6. On iPad, rotate the device and resize the app in Split View. Check that the native browser remains aligned with the visible browser slot.

The on-device Rust tests and JavaScript/WASM integration tests run with:

```sh
npm test
```

## Privacy and limits

- The front camera is used only by the local gaze tracker after the user starts it and grants the iOS camera permission. Frames are processed on the device by the bundled gaze model; they are not sent to the model provider. Glance does not request microphone access.
- The native browser is a separate `WKWebView` with an in-memory website data store, no Capacitor message handlers, and camera/microphone capture explicitly denied. Main-page navigation and redirects must use HTTPS. Site scripts still run as part of normal website browsing.
- Starting an assistant task sends the task text, current page URL, and screenshots to the selected model provider. Screenshots can contain private information. The API key stays in app memory for the session and is sent directly to that provider; it is not stored in the Rust module or website view.
- Rust/WASM validates agent actions, URL schemes, input bounds, approval tokens, user answers, session state, and cancellation. JavaScript and Swift still perform provider and browser I/O. Clicks and text entry are synthetic DOM events; some sites reject them or behave differently, and the app cannot guarantee that a website accepted an action.
- The in-app browser and gaze controls work only while Glance is foregrounded. Public iOS/iPadOS app APIs do not let an ordinary app draw an interactive overlay over unrelated apps such as Instagram or control their screens and inputs. This iOS build cannot provide cross-app quadrants or automation.

## Current validation environment

The repository's iOS project is checked in and the Swift plugin is listed in the Xcode target, but Xcode and Apple SDKs are required to compile it, sign it, and test camera/WebKit behavior on a device. A Linux build host can run the Rust, JavaScript, and Vite checks; it cannot complete those Apple-platform checks.
