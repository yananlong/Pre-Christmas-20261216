import { describe, expect, it } from "vitest";
import {
  CALIBRATION_PLAN, CALIBRATION_POINTS, VALIDATION_POINTS, laggedTarget, planDurationMs, pointAlong, quadrantOf,
  scoreValidation, stepEnd, stepStart, type PlanStep,
} from "../src/calibration";

const path = (x1: number, y1: number, x2: number, y2: number, ms = 1000): PlanStep => ({ kind: "path", from: { x: x1, y: y1 }, to: { x: x2, y: y2 }, ms });

describe("calibration plan", () => {
  it("stays on screen", () => {
    for (const s of CALIBRATION_PLAN) for (const p of [stepStart(s), stepEnd(s)]) {
      expect(p.x).toBeGreaterThan(0); expect(p.x).toBeLessThan(1);
      expect(p.y).toBeGreaterThan(0); expect(p.y).toBeLessThan(1);
    }
  });
  it("mixes points and lines and covers all four corners", () => {
    expect(CALIBRATION_PLAN.some((s) => s.kind === "point")).toBe(true);
    expect(CALIBRATION_PLAN.filter((s) => s.kind === "path").length).toBeGreaterThanOrEqual(8);
    for (const c of CALIBRATION_POINTS) {
      expect(CALIBRATION_PLAN.some((s) => s.kind === "point" && s.at.x === c.x && s.at.y === c.y)).toBe(true);
    }
  });
  it("travels in horizontal, vertical and both diagonal directions", () => {
    const dirs = new Set<string>();
    for (const s of CALIBRATION_PLAN) if (s.kind === "path") {
      const dx = Math.sign(s.to.x - s.from.x), dy = Math.sign(s.to.y - s.from.y);
      dirs.add(`${Math.abs(dx)}${Math.abs(dy)}`);
    }
    expect([...dirs].sort()).toEqual(["01", "10", "11"]);
    const sig = CALIBRATION_PLAN.filter((s) => s.kind === "path").map((s) => s.kind === "path" && `${Math.sign(s.to.x - s.from.x)},${Math.sign(s.to.y - s.from.y)}`);
    expect(new Set(sig).size).toBe(6);
  });
  it("takes a sensible amount of time", () => {
    const ms = planDurationMs(CALIBRATION_PLAN, { settle: 700, capture: 900, hop: 450, lead: 500 });
    expect(ms).toBeGreaterThan(20_000);
    expect(ms).toBeLessThan(45_000);
  });
  it("validation points sit in four different quadrants", () => {
    expect(new Set(VALIDATION_POINTS.map((p) => quadrantOf(p.x, p.y))).size).toBe(4);
  });
});

describe("pointAlong / laggedTarget", () => {
  const s = path(0.1, 0.1, 0.9, 0.5);
  it("interpolates and clamps", () => {
    expect(pointAlong(s, 0)).toEqual({ x: 0.1, y: 0.1 });
    expect(pointAlong(s, 0.5).x).toBeCloseTo(0.5);
    expect(pointAlong(s, 0.5).y).toBeCloseTo(0.3);
    expect(pointAlong(s, 2)).toEqual({ x: 0.9, y: 0.5 });
    expect(pointAlong(s, -1)).toEqual({ x: 0.1, y: 0.1 });
  });
  it("labels frames with where the dot was `lag` ago", () => {
    expect(laggedTarget(s, 500, 200).x).toBeCloseTo(0.1 + 0.8 * 0.3);
    expect(laggedTarget(s, 100, 200)).toEqual({ x: 0.1, y: 0.1 }); // before the dot left
    expect(laggedTarget(s, 5000, 200)).toEqual({ x: 0.9, y: 0.5 }); // after it arrived
  });
  it("is constant for a point step", () => {
    const p: PlanStep = { kind: "point", at: { x: 0.3, y: 0.4 } };
    expect(laggedTarget(p, 123, 180)).toEqual({ x: 0.3, y: 0.4 });
  });
});

describe("quadrantOf", () => {
  it("maps the four quadrants", () => {
    expect([quadrantOf(0.2, 0.2), quadrantOf(0.8, 0.2), quadrantOf(0.2, 0.8), quadrantOf(0.8, 0.8)]).toEqual([0, 1, 2, 3]);
  });
  it("has hysteresis at the midline", () => {
    expect(quadrantOf(0.52, 0.2, 0)).toBe(0); // stays left until clearly past the line
    expect(quadrantOf(0.56, 0.2, 0)).toBe(1);
    expect(quadrantOf(0.48, 0.2, 1)).toBe(1);
  });
});

describe("scoreValidation", () => {
  const W = 1000, H = 800;
  const exact = VALIDATION_POINTS.map((p) => Array.from({ length: 5 }, () => [p.x, p.y] as [number, number]));

  it("reports a perfect run as good with ~0 error and the measured positions", () => {
    const s = scoreValidation(VALIDATION_POINTS, exact, W, H);
    expect(s).toMatchObject({ hits: 4, total: 4, quality: "good", accepted: true });
    expect(s.errorPx).toBeCloseTo(0);
    expect(s.perPoint[0].gotPoint).toEqual(VALIDATION_POINTS[0]);
  });
  it("converts fractional error to pixels", () => {
    const off = VALIDATION_POINTS.map((p) => Array.from({ length: 5 }, () => [p.x + 0.05, p.y] as [number, number]));
    expect(scoreValidation(VALIDATION_POINTS, off, W, H).errorPx).toBeCloseTo(50);
  });
  it("grades one wrong quadrant as ok and more as poor", () => {
    const one = exact.map((p, i) => (i === 0 ? p.map(() => [0.1, 0.9] as [number, number]) : p));
    expect(scoreValidation(VALIDATION_POINTS, one, W, H)).toMatchObject({ hits: 3, quality: "ok" });
    const two = exact.map((p, i) => (i < 2 ? p.map(() => [0.1, 0.9] as [number, number]) : p));
    expect(scoreValidation(VALIDATION_POINTS, two, W, H).quality).toBe("poor");
  });
  it("uses the median so a stray frame does not matter", () => {
    const noisy = exact.map((p) => [...p, [0.0, 0.0] as [number, number]]);
    expect(scoreValidation(VALIDATION_POINTS, noisy, W, H).hits).toBe(4);
  });
  it("treats too few frames as a miss, and rejects a run with no data", () => {
    const sparse = exact.map((p, i) => (i === 0 ? p.slice(0, 2) : p));
    const s = scoreValidation(VALIDATION_POINTS, sparse, W, H);
    expect(s.perPoint[0]).toMatchObject({ got: null, gotPoint: null });
    expect(s.hits).toBe(3);
    const none = scoreValidation(VALIDATION_POINTS, VALIDATION_POINTS.map(() => []), W, H);
    expect(none.accepted).toBe(false);
    expect(none.errorPx).toBe(Infinity);
  });
});

describe("3x3 grid", () => {
  it("maps points to row-major cells", async () => {
    const { cellOf, cellCentres } = await import("../src/calibration");
    expect(cellOf(0.1, 0.1, 3)).toBe(0);
    expect(cellOf(0.5, 0.5, 3)).toBe(4);
    expect(cellOf(0.9, 0.9, 3)).toBe(8);
    expect(cellCentres(3).map((p) => cellOf(p.x, p.y, 3))).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8]);
  });
  it("sticks to the previous cell near a border", async () => {
    const { cellOf } = await import("../src/calibration");
    expect(cellOf(0.35, 0.5, 3, 3)).toBe(3); // was in the left cell: stays
    expect(cellOf(0.35, 0.5, 3, null)).toBe(4); // no history: plain bucket
    expect(cellOf(0.45, 0.5, 3, 3)).toBe(4); // clearly past the border: moves
  });
  it("gives the top row 40% of the height", async () => {
    const { cellOf } = await import("../src/calibration");
    expect(cellOf(0.5, 0.38, 3)).toBe(1);
    expect(cellOf(0.5, 0.42, 3)).toBe(4);
    expect(cellOf(0.5, 0.72, 3)).toBe(7);
  });
});
