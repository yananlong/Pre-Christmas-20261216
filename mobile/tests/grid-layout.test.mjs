import { test } from 'node:test';
import assert from 'node:assert/strict';
import { crossArea, gridLayout } from '../src/grid-layout.js';

test('browsing and default tile sets use the cross, other sets keep the 2x2 grid', () => {
  assert.equal(gridLayout(['up', 'back', 'down', 'controls']), 'cross');
  assert.equal(gridLayout(['up', 'down', 'back', 'ask']), 'cross');
  assert.equal(gridLayout(['back', 'head', 'pause', 'close']), 'grid');
  assert.equal(gridLayout(['task:a', 'task:b', 'task:c', 'menu-back']), 'grid');
  assert.equal(gridLayout(['answer:Yes', 'answer:No', 'stop']), 'grid');
  assert.equal(gridLayout(['stop']), 'grid');
  assert.equal(gridLayout(['up', 'back', 'down']), 'grid');
  assert.equal(gridLayout([]), 'grid');
});

test('cross areas place up top, back left, controls or ask right and down bottom', () => {
  assert.deepEqual(['up', 'back', 'controls', 'ask', 'down'].map(crossArea), ['n', 'w', 'e', 'e', 's']);
});
