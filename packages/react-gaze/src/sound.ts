// Selection confirmation: one short sine tone per cell, walking up the C major scale from the
// top-left cell (row-major). 2x2: C D E F. 3x3: C D E F G A B C D.
const C4 = 261.6256;
const MAJOR = [0, 2, 4, 5, 7, 9, 11]; // semitone offsets of the major scale
const NOTE_NAMES = ["C", "D", "E", "F", "G", "A", "B"];

/** Semitones above C4 for the n-th note of the C major scale (continues into the next octave). */
const semis = (i: number) => MAJOR[i % 7] + 12 * Math.floor(i / 7);

/** Frequency (Hz) of the confirmation tone for a cell. Top-left (0) is C4. */
export const cellFrequency = (cell: number): number => C4 * 2 ** (semis(cell) / 12);
/** Note name of a cell, e.g. "C", "D"; the second octave is marked: "C′". */
export const cellNote = (cell: number): string => NOTE_NAMES[cell % 7] + (cell >= 7 ? "′" : "");

let ctx: AudioContext | null = null;

/** Play the short sine confirmation for `cell`. Safe to call anywhere: it silently does nothing if audio is blocked. */
export function playCellTone(cell: number, ms = 220, volume = 0.22): void {
  try {
    const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AC) return;
    ctx ??= new AC();
    if (ctx.state === "suspended") void ctx.resume();
    const t = ctx.currentTime, d = ms / 1000;
    const osc = ctx.createOscillator(), gain = ctx.createGain();
    osc.type = "sine";
    osc.frequency.value = cellFrequency(cell);
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.exponentialRampToValueAtTime(volume, t + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + d);
    osc.connect(gain).connect(ctx.destination);
    osc.start(t);
    osc.stop(t + d + 0.02);
  } catch { /* audio unavailable */ }
}
