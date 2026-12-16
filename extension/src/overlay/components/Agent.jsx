import { useEffect, useRef } from "react";
import { useOverlay } from "../store.js";

// What the Holo agent is doing: a cursor that moves to each target, a label for the step,
// a ripple on click, type or drag, a status pill at the top, and a thin frame round the page while it runs.
export function AgentCursor() {
  const cur = useOverlay((s) => s.agent.cursor);
  const ripple = useRef(null);

  useEffect(() => {
    if (!cur || !["click", "type", "drag"].includes(cur.kind)) return;
    const t = setTimeout(() => {
      const el = ripple.current;
      if (!el) return;
      el.style.left = `${cur.x}px`; el.style.top = `${cur.y}px`;
      el.classList.remove("go"); void el.offsetWidth; el.classList.add("go");
    }, 420); // just as the cursor arrives
    return () => clearTimeout(t);
  }, [cur]);

  return (
    <>
      <div ref={ripple} className="ripple" />
      {cur && (
        <svg className="agent-cursor" viewBox="0 0 28 28" style={{ left: `${cur.x - 4}px`, top: `${cur.y - 2}px` }}>
          <path d="M4 2 L4 22 L9.5 17 L13 25 L16.5 23.5 L13 15.5 L21 15.5 Z" fill="#fff" stroke="#141414" strokeWidth="2" strokeLinejoin="round" />
        </svg>
      )}
      {cur?.label && (
        <div className="cursor-label" style={{ left: `${Math.min(innerWidth - 330, cur.x + 22)}px`, top: `${cur.y + 18}px` }}>{cur.label}</div>
      )}
    </>
  );
}

export function AgentStatus() {
  const st = useOverlay((s) => s.agent.status);
  if (!st?.state) return null;
  return (
    <>
      {st.state === "running" && <div className="agent-edge" />}
      <div className="agent-status surface" data-state={st.state} role="status">
        <div className="spin" />
        <span>{st.text}</span>
      </div>
    </>
  );
}
