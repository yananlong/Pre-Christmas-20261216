import { useEffect, useMemo, useRef } from "react";
import { GlanceUI, Overlay, createMockAgent } from "glance-ui";
import "glance-ui/overlay.css";

/*
 * The two surfaces of the design system, rendered full-window with ?surface=… (used by the gallery's
 * Surfaces section in iframes). Both run in mouse mode: hover = look, click = long blink,
 * double-click = double blink.
 */

/** The gallery's mouse input: getPoint returns the pointer position; mode = "mouse". */
export function useMouseInput() {
  const input = useRef(null);
  const mouseRef = useRef(null);
  useEffect(() => {
    const move = (e) => { mouseRef.current = { x: e.clientX, y: e.clientY }; };
    const leave = () => { mouseRef.current = null; };
    addEventListener("mousemove", move);
    document.addEventListener("mouseleave", leave);
    return () => { removeEventListener("mousemove", move); document.removeEventListener("mouseleave", leave); };
  }, []);
  input.current = { mode: "mouse", getPoint: () => mouseRef.current };
  return input;
}

/** A plain stand-in website behind the overlay: a few headings and paragraphs. */
function StandInPage() {
  const s = {
    page: { maxWidth: 880, margin: "0 auto", padding: "48px 32px", color: "#141414", background: "#ffffff", minHeight: "100vh", fontFamily: "system-ui, sans-serif" },
    h1: { fontSize: 40, margin: "0 0 8px" },
    h2: { fontSize: 26, margin: "36px 0 10px" },
    p: { fontSize: 17, lineHeight: 1.6, margin: "0 0 12px", color: "#3F3C38" },
    nav: { display: "flex", gap: 24, fontSize: 15, padding: "18px 32px", borderBottom: "1px solid rgba(20,20,20,.16)" },
  };
  return (
    <div style={s.page}>
      <nav style={s.nav}><b>Kettle &amp; Home</b><span>Orders</span><span>Help</span><span>Account</span></nav>
      <h1 style={s.h1}>Your order KH-48213</h1>
      <p>The Sage ceramic table lamp arrived on 25 November, seven days after the 18 November date given at checkout.</p>
      <h2 style={s.h2}>What you can do</h2>
      <p>Track the order, start a return, report damage, ask for a refund or request a replacement.</p>
      <h2 style={s.h2}>Delivery details</h2>
      <p>Delivered to your address on 25 November. Signature not required.</p>
      <p>Questions about this order can be sent from the contact form.</p>
    </div>
  );
}

function GlanceSurface() {
  const input = useMouseInput();
  const agent = useMemo(() => createMockAgent(), []);
  return (
    <div className="app">
      <GlanceUI grid={3} input={input} agent={agent} />
    </div>
  );
}

function OverlaySurface() {
  const input = useMouseInput();
  return (
    <>
      <StandInPage />
      <Overlay input={input} question="Shall I check you in now?" onSay={() => {}} />
    </>
  );
}

export function Surface({ kind }) {
  return kind === "glance" ? <GlanceSurface /> : <OverlaySurface />;
}
