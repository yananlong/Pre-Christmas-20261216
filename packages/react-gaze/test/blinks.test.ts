import { describe, expect, it } from "vitest";
import { TripleBlinkDetector } from "../src/blinks";

/** Frames at `fps`; `pattern` is a list of [closedMs, openMs] pairs starting with open frames. */
function run(pattern: [number, number][], { fps = 30, lead = 300, face = true, det = new TripleBlinkDetector(), t0 = 1000 } = {}) {
  const dt = 1000 / fps; let t = t0, fired = 0;
  const feed = (ms: number, open: boolean) => { for (let e = t + ms; t < e; t += dt) if (det.push(t, face, open)) fired++; };
  feed(lead, true);
  for (const [c, o] of pattern) { feed(c, false); feed(o, true); }
  return fired;
}

describe("TripleBlinkDetector", () => {
  it("fires on three quick blinks", () => expect(run([[120, 160], [120, 160], [120, 300]])).toBe(1));
  it("fires at 15 fps, where a blink is only a few frames", () => expect(run([[130, 200], [130, 200], [130, 300]], { fps: 15 })).toBe(1));
  it("fires with slow-ish deliberate blinks", () => expect(run([[250, 350], [250, 350], [250, 300]])).toBe(1));
  it("does not fire on two blinks", () => expect(run([[120, 160], [120, 600]])).toBe(0));
  it("does not fire when the blinks are too far apart", () => expect(run([[120, 900], [120, 900], [120, 400]])).toBe(0));
  it("does not fire when one of the three is a long blink", () => expect(run([[120, 160], [600, 160], [120, 400]])).toBe(0));
  it("does not count a single-frame glitch as a blink", () => expect(run([[20, 120], [120, 160], [120, 400]])).toBe(0));
  it("does not split one blink on a one-frame open glitch", () => {
    // closed 60, open 33 (one frame), closed 60 is ONE blink, so with one more blink that is only two
    expect(run([[60, 33], [60, 160], [120, 600]], { fps: 30 })).toBe(0);
    // ...and with two more it is three
    expect(run([[60, 33], [60, 160], [120, 160], [120, 300]], { fps: 30 })).toBe(1);
  });
  it("does not fire on a lost face", () => expect(run([[120, 160], [120, 160], [120, 300]], { face: false })).toBe(0));
  it("fires only once for four blinks", () => expect(run([[120, 160], [120, 160], [120, 160], [120, 300]])).toBe(1));
  it("can fire again after the cooldown", () => expect(run([[120, 160], [120, 160], [120, 2000], [120, 160], [120, 160], [120, 300]])).toBe(2));
  it("resets when the feed stalls", () => {
    const d = new TripleBlinkDetector();
    run([[120, 160], [120, 160]], { det: d });
    d.push(10_000, true, false); // stall: sequence is wiped
    expect(d.count).toBe(0);
  });
  it("reports progress", () => {
    const d = new TripleBlinkDetector();
    run([[120, 160]], { det: d });
    expect(d.count).toBe(1);
  });
});
