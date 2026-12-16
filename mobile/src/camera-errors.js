export function cameraErrorMessage(error) {
  switch (error?.name) {
    case 'NotAllowedError':
    case 'SecurityError':
      return 'Camera access was not allowed. Allow Camera for Wink Wink, Nudge Nudge in Android app settings, then try again.';
    case 'NotFoundError':
    case 'OverconstrainedError':
      return 'No usable front camera was found. Check the camera and try again.';
    case 'NotReadableError':
    case 'AbortError':
      return 'The camera could not start. Close other camera apps and try again.';
    default:
      return 'Eye tracking could not start. Check the camera, connection and lighting, then try again.';
  }
}
