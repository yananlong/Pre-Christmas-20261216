import { test } from 'node:test';
import assert from 'node:assert/strict';
import { headFocus } from '../src/head-focus.js';

test('head motion is optional, bounded and only adjusts focus', () => {
  const state = { enabled: false, anchor: null };
  assert.deepEqual(headFocus(0.4, 0.6, [0.8, -0.8, 0], state), { x: 0.4, y: 0.6 });
  state.enabled = true;
  assert.deepEqual(headFocus(0.4, 0.6, [0, 0, -1], state), { x: 0.4, y: 0.6 });
  const moved = headFocus(0.4, 0.6, [0.5, -0.5, -1], state);
  assert.ok(Math.abs(moved.x - 0.6) < 1e-9 && Math.abs(moved.y - 0.4) < 1e-9);
  state.enabled = false;
  assert.deepEqual(headFocus(0.4, 0.6, [0.5, -0.5, -1], state), { x: 0.4, y: 0.6 });
  assert.equal(state.anchor, null);
});

test('missing pose resets the neutral reference and the next sample recentres', () => {
  const state = { enabled: true, anchor: null };
  headFocus(0.4, 0.6, [0, 0, -1], state);
  assert.deepEqual(headFocus(0.4, 0.6, null, state), { x: 0.4, y: 0.6 });
  assert.deepEqual(headFocus(0.4, 0.6, [0.5, 0.5, -1], state), { x: 0.4, y: 0.6 });
});
