export function openCamera(
  mediaDevices: MediaDevices,
  makeVideo: () => HTMLVideoElement,
  isCurrent: () => boolean,
): Promise<{ video: HTMLVideoElement; stream: MediaStream } | null>;
