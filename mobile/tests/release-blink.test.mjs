import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isEyeBlinkClosed } from '../../packages/react-gaze/src/eyeSelection.js';
import { ReleaseBlinkDetector } from '../../packages/react-gaze/src/releaseBlink.js';

for (const [eye, left, right] of [['left', 0.1, 0.4], ['right', 0.4, 0.1]]) {
  test(`${eye} eye selects the frozen pre-blink target only on release`, () => {
    const detector = new ReleaseBlinkDetector();
    detector.step(0, true, true, 'back', 700);
    assert.equal(isEyeBlinkClosed(left, right), true);
    detector.step(100, true, false, 'back', 700);
    detector.step(400, true, false, 'head', 700);
    assert.equal(detector.step(800, true, false, 'head', 700).type, 'hold');
    assert.deepEqual(detector.step(850, true, true, 'head', 700),
      { type: 'select', cell: 'back', since: 100, duration: 750 });
    assert.equal(detector.step(900, true, true, 'head', 700).type, 'idle');
  });
}

test('short closure, lost face and stale camera frames cannot select', () => {
  const d = new ReleaseBlinkDetector();
  d.step(0, true, true, 'back', 700);
  d.step(100, true, false, 'back', 700);
  assert.equal(d.step(300, true, true, 'back', 700).type, 'short');
  d.step(400, true, false, 'back', 700);
  d.step(600, false, false, null, 700);
  d.step(800, true, false, 'back', 700);
  assert.equal(d.step(1100, true, true, 'back', 700).type, 'idle');
  d.step(1200, true, false, 'back', 700);
  assert.equal(d.step(1900, true, false, 'back', 700).type, 'cancel');
  assert.equal(d.step(2200, true, true, 'back', 700).type, 'idle');
});

test('hold threshold is adjustable and frozen for the current closure', () => {
  const d = new ReleaseBlinkDetector();
  d.step(0, true, true, 'back', 1000);
  d.step(100, true, false, 'back', 1000);
  d.step(400, true, false, 'back', 500);
  d.step(700, true, false, 'back', 500);
  assert.equal(d.step(850, true, true, 'back', 500).type, 'short');
});
