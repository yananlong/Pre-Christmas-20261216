import { test } from 'node:test';
import assert from 'node:assert/strict';
import { openCamera } from '../../packages/react-gaze/src/cameraSession.js';

test('a camera granted after cancellation is stopped before video starts', async () => {
  let allow, stopped = 0, played = 0, live = true;
  const pending = new Promise((resolve) => { allow = resolve; });
  const camera = openCamera({ getUserMedia: () => pending }, () => ({ play: async () => { played++; } }), () => live);
  live = false;
  allow({ getTracks: () => [{ stop: () => { stopped++; } }] });
  assert.equal(await camera, null);
  assert.equal(stopped, 1);
  assert.equal(played, 0);
});

test('a video playback failure or cancellation while starting closes the camera', async () => {
  let stopped = 0;
  const media = { getUserMedia: async () => ({ getTracks: () => [{ stop: () => { stopped++; } }] }) };
  await assert.rejects(openCamera(media, () => ({ play: async () => { throw new Error('play failed'); } }), () => true));
  assert.equal(stopped, 1);
  let live = true;
  assert.equal(await openCamera(media, () => ({ play: async () => { live = false; } }), () => live), null);
  assert.equal(stopped, 2);
});
