export interface GazeHistoryEntry<T> {
  t: number;
  q: T | null;
}

export function isEyeBlinkClosed(leftEAR: number, rightEAR: number, threshold?: number): boolean;
export function selectPreBlinkCell<T>(history: readonly GazeHistoryEntry<T>[], now: number, fallback: T | null, lagMs?: number): T | null;
