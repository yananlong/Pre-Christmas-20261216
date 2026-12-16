import "./gallery.css";
import { Tokens } from "./sections/Tokens.jsx";
import { Gesture } from "./sections/Gesture.jsx";
import { Components } from "./sections/Components.jsx";
import { Surfaces } from "./sections/Surfaces.jsx";
import { Rules } from "./sections/Rules.jsx";

/*
 * The glance-ui gallery: the visual reference for building new features. Everything on this page is
 * live and built ONLY from glance-ui components and tokens; the page chrome below uses the same
 * tokens (paper, ink, Inclusive Sans, radius, gaps) and no other colours or fonts.
 */

const SECTIONS = [
  ["tokens", "Tokens"],
  ["gesture", "Gesture grammar"],
  ["components", "Components"],
  ["surfaces", "Surfaces"],
  ["rules", "Rules"],
];

/** One gallery section: heading, when to use it, a live example, and the props used, as plain <pre>. */
export function Section({ id, title, blurb, code, children }) {
  return (
    <section className="sec" id={id}>
      <h2>{title}</h2>
      <p className="blurb">{blurb}</p>
      <div className="live">{children}</div>
      {code && <pre className="code">{code}</pre>}
    </section>
  );
}

export default function App() {
  return (
    <div className="gallery">
      <aside className="index">
        <div className="index-inner">
          <div className="brand"><span className="eye" />glance-ui</div>
          <p className="index-sub">gallery · visual reference</p>
          <nav>
            {SECTIONS.map(([id, label]) => <a key={id} href={`#${id}`}>{label}</a>)}
          </nav>
          <p className="index-note">Mouse: hover = look, click = long blink, double-click = double blink.</p>
        </div>
      </aside>
      <main className="col">
        <h1>The Wink Wink, Nudge Nudge design system</h1>
        <p className="lede">
          One package for every Wink Wink, Nudge Nudge surface. Build new features by composing these pieces and passing
          data — don't write new CSS. Each section below is live: what you see is the component itself.
        </p>
        <Tokens />
        <Gesture />
        <Components />
        <Surfaces />
        <Rules />
      </main>
    </div>
  );
}
