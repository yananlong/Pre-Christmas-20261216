import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isEyeBlinkClosed, selectPreBlinkCell } from '../../packages/react-gaze/src/eyeSelection.js';

const history = [
  { t: 600, q: 'up' },
  { t: 800, q: 'down' },
  { t: 1000, q: 'back' },
];

test('left-eye-only closure confirms the gaze cell from before eyelid closure', () => {
  assert.equal(isEyeBlinkClosed(0.1, 0.4), true);
  assert.equal(selectPreBlinkCell(history, 1300, 'pause'), 'back');
});

test('right-eye-only closure confirms the gaze cell from before eyelid closure', () => {
  assert.equal(isEyeBlinkClosed(0.4, 0.1), true);
  assert.equal(selectPreBlinkCell(history, 1300, 'pause'), 'back');
});

test('two open eyes and invalid eye measurements do not trigger blink confirmation', () => {
  assert.equal(isEyeBlinkClosed(0.3, 0.4), false);
  assert.equal(isEyeBlinkClosed(Number.NaN, 0.1), false);
});
