import { FaceLandmarker, FilesetResolver, DrawingUtils, FaceLandmarkerResult } from "@mediapipe/tasks-vision";

// References
// https://ai.google.dev/edge/mediapipe/solutions/vision/face_landmarker/web_js#video
export default class FaceLandmarkerClient {
  private faceLandmarker: any;

  // The person we track: their nose position in the last frame. Other faces are ignored.
  private lock: { x: number; y: number; t: number } | null = null;

  constructor() {
  }

  async initialize() {
    // Hosts that cannot load remote code (e.g. Chrome MV3 extensions) can serve these files
    // themselves: globalThis.__REACT_GAZE_ASSETS__ = { wasm: "<dir>", faceModel: "<url>" }.
    const assets = (globalThis as any).__REACT_GAZE_ASSETS__ ?? {};
    const filesetResolver = await FilesetResolver.forVisionTasks(
      assets.wasm ?? "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.3/wasm"
    );
    this.faceLandmarker = await FaceLandmarker.createFromOptions(filesetResolver, {
      baseOptions: {
        modelAssetPath: assets.faceModel ?? `https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task`,
        delegate: "GPU",
      },
      outputFaceBlendshapes: true,
      outputFacialTransformationMatrixes: true,
      runningMode: "IMAGE",
      numFaces: 3, // look at up to 3, but track only one person (see processFrame)
    });
  }

  async processFrame(frame: ImageData): Promise<FaceLandmarkerResult | null> {
    if (!this.faceLandmarker) {
      console.error("FaceLandmarker is not loaded yet.");
      return null;
    }

    let result: FaceLandmarkerResult;
    result = await this.faceLandmarker.detect(frame);
    return this.keepOnePerson(result);
  }

  /** Keep only one face: the one nearest the tracked person; if none is locked (or they left for >1.5s), the biggest. */
  private keepOnePerson(result: FaceLandmarkerResult): FaceLandmarkerResult {
    const faces = result?.faceLandmarks ?? [];
    if (faces.length === 0) return result;
    const now = performance.now();
    const nose = (f: any[]) => ({ x: f[1].x, y: f[1].y });
    const size = (f: any[]) => Math.hypot(f[234].x - f[454].x, f[234].y - f[454].y); // cheek to cheek
    let pick = 0;
    if (this.lock && now - this.lock.t < 1500) {
      const L = this.lock;
      let best = Infinity;
      faces.forEach((f, i) => { const n = nose(f); const d = Math.hypot(n.x - L.x, n.y - L.y); if (d < best) { best = d; pick = i; } });
      // Someone else far from the locked spot: the person left, so wait (only re-lock after the timeout).
      if (best > 0.25) return { ...result, faceLandmarks: [], faceBlendshapes: [], facialTransformationMatrixes: [] } as FaceLandmarkerResult;
    } else {
      let big = -1;
      faces.forEach((f, i) => { const z = size(f); if (z > big) { big = z; pick = i; } });
    }
    const n = nose(faces[pick]);
    this.lock = { x: n.x, y: n.y, t: now };
    const one = <T,>(a: T[] | undefined) => (a && a[pick] !== undefined ? [a[pick]] : []);
    return { ...result, faceLandmarks: [faces[pick]], faceBlendshapes: one(result.faceBlendshapes), facialTransformationMatrixes: one(result.facialTransformationMatrixes) } as FaceLandmarkerResult;
  }
}
