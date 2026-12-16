import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cameraErrorMessage } from '../src/camera-errors.js';

test('camera failures provide actionable guidance without exposing error internals', () => {
  assert.match(cameraErrorMessage({ name: 'NotAllowedError' }), /Allow Camera/);
  assert.match(cameraErrorMessage({ name: 'NotFoundError' }), /front camera/);
  assert.match(cameraErrorMessage({ name: 'NotReadableError' }), /other camera apps/);
  assert.doesNotMatch(cameraErrorMessage({ message: 'secret detail' }), /secret detail/);
});
