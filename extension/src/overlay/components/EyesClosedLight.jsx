import { useOverlay } from "../store.js";

// Feedback you can see with your eyes closed. Eyelids let through a little light, mostly red,
// so colour is lost but a change in brightness across the whole screen still comes through.
//
// 1. Eyes close on a tile: the screen goes dark. You feel the glow drop, so you know the hold started.
// 2. While you hold, it brightens with the timer, but only part way, so the end stays distinct.
// 3. The moment the choice is made: one strong white flash, held for a quarter of a second so it comes
//    through the eyelids, timed with the confirm click. Then the chosen tile settles. Open your eyes.
//
// Safety: one flash per selection, never a strobe (WCAG 2.3.1 allows at most three a second).
// The flash is white, never saturated red, which is the riskiest colour for photosensitive seizures.
export function EyesClosedLight() {
  const holding = useOverlay((s) => s.grid.visible && s.gaze.closed && s.gaze.progress > 0 && !s.lightSpent);
  const progress = useOverlay((s) => s.gaze.progress);
  const flash = useOverlay((s) => s.flash);
  return (
    <>
      <div className="layer eyes-dim" data-on={holding || undefined} style={{ "--p": holding ? progress : 0 }} />
      {flash > 0 && <div key={flash} className="layer eyes-flash" />}
    </>
  );
}
