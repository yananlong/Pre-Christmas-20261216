// Run: node --test drafts/gaze-overlay/tests/doubleBlink.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { createDoubleBlink, WINDOW_MS, REFRACTORY_MS, MIN_BLINK_MS } from "../../../packages/glance-ui/src/doubleBlink.js";

const setup = () => { const fired = []; return { fired, d: createDoubleBlink((c) => fired.push(c)) }; };

test("two short blinks on the same cell inside the window fire once", () => {
  const { fired, d } = setup();
  assert.equal(d.blink(7, 120, 1000), false);
  assert.equal(d.blink(7, 120, 1000 + WINDOW_MS), true);
  assert.deepEqual(fired, [7]);
});

test("a single blink never fires", () => {
  const { fired, d } = setup();
  d.blink(6, 150, 1000);
  assert.deepEqual(fired, []);
});

test("blinks further apart than the window do not pair, but the second can start a new pair", () => {
  const { fired, d } = setup();
  d.blink(3, 120, 1000);
  assert.equal(d.blink(3, 120, 1000 + WINDOW_MS + 1), false);
  assert.equal(d.blink(3, 120, 1000 + WINDOW_MS + 300), true);
  assert.deepEqual(fired, [3]);
});

test("blinks on different cells do not pair", () => {
  const { fired, d } = setup();
  d.blink(6, 120, 1000);
  assert.equal(d.blink(8, 120, 1300), false);
  assert.equal(d.blink(8, 120, 1600), true);
  assert.deepEqual(fired, [8]);
});

test("tracker noise shorter than a blink is ignored", () => {
  const { fired, d } = setup();
  d.blink(5, MIN_BLINK_MS - 1, 1000);
  d.blink(5, MIN_BLINK_MS - 1, 1200);
  assert.deepEqual(fired, []);
});

test("three quick blinks fire once, and blinks during the refractory pause are dropped", () => {
  const { fired, d } = setup();
  d.blink(7, 120, 1000);
  d.blink(7, 120, 1300);
  assert.equal(d.blink(7, 120, 1600), false);
  assert.equal(d.blink(7, 120, 1300 + REFRACTORY_MS - 1), false);
  assert.deepEqual(fired, [7]);
});

test("after the refractory pause a new double blink fires again", () => {
  const { fired, d } = setup();
  d.blink(7, 120, 1000); d.blink(7, 120, 1300);
  const t = 1300 + REFRACTORY_MS;
  d.blink(7, 120, t); d.blink(7, 120, t + 300);
  assert.deepEqual(fired, [7, 7]);
});
