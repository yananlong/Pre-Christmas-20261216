/** Acquire a camera without leaving it running if startup is cancelled or fails. */
export async function openCamera(mediaDevices, makeVideo, isCurrent) {
  const video = makeVideo();
  video.muted = true;
  video.playsInline = true;
  const stream = await mediaDevices.getUserMedia({
    video: { width: { ideal: 640 }, height: { ideal: 480 }, facingMode: 'user' }, audio: false,
  });
  const stop = () => stream.getTracks().forEach((track) => track.stop());
  if (!isCurrent()) { stop(); return null; }
  try {
    video.srcObject = stream;
    await video.play();
    if (!isCurrent()) { stop(); return null; }
    return { video, stream };
  } catch (error) {
    stop();
    throw error;
  }
}
