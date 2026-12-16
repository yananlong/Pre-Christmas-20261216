import { createRef, useEffect, useRef } from "react";
import { createRoot } from "react-dom/client";
import { Overlay } from "glance-ui";
import glanceCss from "glance-ui/glance.css?inline";
import overlayCss from "glance-ui/overlay.css?inline";

/*
 * Wink Wink, Nudge Nudge content script: mounts the answer board (<Overlay> from the glance-ui design system)
 * inside a Shadow DOM root, so the board floats over any website without leaking styles either way.
 *
 * Input: mouse by default — pointer = look, click = long blink (choose), double-click = double
 * blink (command). The eye-tracking adapter lives in ./eyes.js (see README, "Eye tracking").
 *
 * Show/hide: the board starts hidden (only the •• Show tab). The toolbar icon or Alt+G toggles it
 * (background worker → chrome.tabs.sendMessage → the "glance:toggle" listener below).
 */

if (window.top === window && !window.__glanceExtension) {
  window.__glanceExtension = true;

  mount();
}

function mount() {
  // Inclusive Sans once at document level: @font-face does not work inside a shadow root.
  if (!document.getElementById("glance-font")) {
    const link = document.createElement("link");
    link.id = "glance-font";
    link.rel = "stylesheet";
    link.href = "https://fonts.googleapis.com/css2?family=Inclusive+Sans:wght@400;500&display=swap";
    document.head.appendChild(link);
  }

  const host = document.createElement("div");
  host.id = "glance-extension-host";
  document.documentElement.appendChild(host);
  const shadow = host.attachShadow({ mode: "open" });

  // Tokens are declared on :root, :host in glance.css, so they apply inside the shadow root.
  const style = document.createElement("style");
  style.textContent = glanceCss + "\n" + overlayCss;
  shadow.appendChild(style);

  const container = document.createElement("div");
  shadow.appendChild(container);
  createRoot(container).render(<GlanceBoard />);
}

function GlanceBoard() {
  const ui = useRef(null);
  const input = useRef(null);
  const mouse = useRef(null);

  // Input ref, same pattern as drafts/gaze-overlay/src/App.jsx: read every frame by the dwell
  // engine, so updating it never re-renders. Mouse mode: pointer = look, click = long blink
  // (choose), double-click = double blink (command).
  input.current = {
    mode: "mouse",
    getPoint: () => mouse.current,
    getBlink: () => 0,
  };

  useEffect(() => {
    const move = (e) => { mouse.current = { x: e.clientX, y: e.clientY }; };
    const leave = () => { mouse.current = null; };
    window.addEventListener("mousemove", move, true);
    document.addEventListener("mouseleave", leave);
    return () => {
      window.removeEventListener("mousemove", move, true);
      document.removeEventListener("mouseleave", leave);
    };
  }, []);

  // Toolbar icon / Alt+G arrive here from the background service worker.
  useEffect(() => {
    const onMessage = (msg) => {
      if (msg?.type === "glance:toggle") ui.current?.toggle();
    };
    chrome.runtime.onMessage.addListener(onMessage);
    return () => chrome.runtime.onMessage.removeListener(onMessage);
  }, []);

  // Test hook (used by tests/cdp-check.mjs): window.__glance.toggle() etc.
  useEffect(() => {
    window.__glance = {
      toggle: () => ui.current?.toggle(),
      show: () => ui.current?.show(),
      hide: () => ui.current?.hide(),
      ui,
      input,
    };
  }, []);

  const onSay = ({ bank, mode, label }) => {
    if ("speechSynthesis" in window) {
      speechSynthesis.cancel();
      speechSynthesis.speak(new SpeechSynthesisUtterance(label));
    }
    // Backend hook: the background worker logs every "glance:say" (see README for the contract).
    chrome.runtime.sendMessage({ type: "glance:say", bank, mode, label, url: location.href }).catch(() => {});
  };

  return <Overlay ref={ui} input={input} onSay={onSay} startHidden />;
}
