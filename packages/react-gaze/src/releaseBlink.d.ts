export type ReleaseBlinkResult<T> =
  | { type: 'idle' | 'cancel' }
  | { type: 'short' | 'select'; cell: T | null; since: number; duration: number }
  | { type: 'hold'; cell: T | null; since: number; duration: number; progress: number; thresholdMs: number };

export class ReleaseBlinkDetector<T> {
  constructor(maxGapMs?: number);
  reset(): void;
  step(now: number, face: boolean, open: boolean, cell: T | null, thresholdMs: number): ReleaseBlinkResult<T>;
}
