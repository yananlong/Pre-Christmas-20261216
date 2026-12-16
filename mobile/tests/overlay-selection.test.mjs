import { test } from 'node:test';
import assert from 'node:assert/strict';
import { confirmAction, overlayFocusAt, preBlinkAction } from '../src/overlay-selection.js';

test('overlay and paused consent regions map to their visible controls', () => {
  assert.deepEqual([overlayFocusAt(.25, .17), overlayFocusAt(.75, .17), overlayFocusAt(.25, .5),
    overlayFocusAt(.75, .5), overlayFocusAt(.25, .83), overlayFocusAt(.75, .83)],
  ['back', 'head', 'up', 'down', 'pause', 'stop']);
  assert.equal(overlayFocusAt(.2, .5, true), 'approve');
  assert.equal(overlayFocusAt(.8, .5, true), 'decline');
  assert.equal(overlayFocusAt(.8, .05, true), 'head');
});

test('confirmation requires the same pre-blink target twice within eight seconds', () => {
  const id = preBlinkAction([{ t: 100, id: 'back' }, { t: 350, id: 'head' }], 500);
  assert.equal(id, 'back');
  const first = confirmAction(null, id, 1200);
  assert.equal(first.confirmed, false);
  assert.equal(confirmAction(first.armed, 'head', 2400).confirmed, false);
  assert.equal(confirmAction(first.armed, 'back', 2400).confirmed, true);
  assert.equal(confirmAction(first.armed, 'back', 9200).confirmed, false);
  assert.equal(preBlinkAction([{ t: 100, id: 'back' }], 1200), null);
});
