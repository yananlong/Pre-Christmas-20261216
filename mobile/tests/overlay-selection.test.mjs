import { test } from 'node:test';
import assert from 'node:assert/strict';
import { browseFocusAt, confirmAction, GazeScroll, overlayFocusAt, preBlinkAction } from '../src/overlay-selection.js';

test('choice quadrants and consent map to the visible controls', () => {
  assert.deepEqual([overlayFocusAt(.25, .25), overlayFocusAt(.75, .25), overlayFocusAt(.25, .75),
    overlayFocusAt(.75, .75)], ['back', 'head', 'pause', 'close']);
  assert.equal(overlayFocusAt(.2, .5, true), 'approve');
  assert.equal(overlayFocusAt(.8, .5, true), 'decline');
});

test('browsing is a cross: back left, controls right, scroll zones and corners select nothing', () => {
  assert.equal(browseFocusAt(.1, .5), 'back');
  assert.equal(browseFocusAt(.29, .3), 'back');
  assert.equal(browseFocusAt(.9, .5), 'controls');
  assert.equal(browseFocusAt(.71, .7), 'controls');
  assert.equal(browseFocusAt(.25, .25), 'back', 'edge of the middle band still selects');
  assert.equal(browseFocusAt(.75, .75), 'controls');
  assert.equal(browseFocusAt(.5, .05), null, 'top centre scrolls, it never selects');
  assert.equal(browseFocusAt(.5, .95), null, 'bottom centre scrolls, it never selects');
  assert.equal(browseFocusAt(.5, .5), null, 'centre is empty');
  assert.equal(browseFocusAt(.5, .2), null, 'between scroll zone and centre is empty');
  assert.equal(browseFocusAt(.05, .05), null, 'top-left corner is empty');
  assert.equal(browseFocusAt(.95, .05), null);
  assert.equal(browseFocusAt(.05, .95), null);
  assert.equal(browseFocusAt(.95, .95), null);
  assert.equal(browseFocusAt(.1, .2), null, 'above the middle band');
  assert.equal(browseFocusAt(.9, .8), null, 'below the middle band');
});

test('gaze scrolling requires a continuous dwell, cooldown and return to neutral', () => {
  const scroll = new GazeScroll();
  assert.equal(scroll.step(0, .5, .05, true), null); // initially requires neutral
  scroll.step(10, .5, .5, true);
  scroll.step(100, .5, .05, true);
  scroll.step(400, .5, .05, true);
  assert.equal(scroll.step(600, .5, .05, true), 'up');
  assert.equal(scroll.step(900, .5, .05, true), null); // held gaze does not repeat
  scroll.step(1000, .5, .5, true);
  scroll.step(1100, .5, .95, true);
  scroll.step(1400, .5, .95, true);
  assert.equal(scroll.step(1600, .5, .95, true), 'down');
  scroll.reset();
  assert.equal(scroll.step(2400, .5, .95, true), null);
});

test('disabled modes, lost tracking and stale frame gaps prevent scrolling', () => {
  const scroll = new GazeScroll();
  scroll.step(0, .5, .5, true);
  scroll.step(100, .5, .05, true);
  assert.equal(scroll.step(700, .5, .05, true), null); // missing frames restart the dwell
  assert.equal(scroll.step(900, .5, .05, false), null); // choice mode or pause
  assert.equal(scroll.step(1500, .5, .05, true), null); // neutral required again
});

test('returning to neutral cannot bypass the scroll cooldown', () => {
  const scroll = new GazeScroll();
  scroll.step(0, .5, .5, true);
  scroll.step(100, .5, .05, true);
  scroll.step(400, .5, .05, true);
  assert.equal(scroll.step(600, .5, .05, true), 'up');
  scroll.step(610, .5, .5, true);
  scroll.step(620, .5, .95, true);
  scroll.step(920, .5, .95, true);
  assert.equal(scroll.step(1120, .5, .95, true), null);
  assert.equal(scroll.step(1400, .5, .95, true), 'down');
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
