// The long-blink sounds, the same design as the launch film (video/scripts/make-sfx.py), made live in Web Audio.
//
// Build-up: while the eyes stay shut, soft ticks speed up and climb in pitch over a breathy swell and a low hum.
//   It is fitted to the time left, so it peaks exactly when the pick lands, and it stops dead there.
// Confirm: the pick itself. A crisp click with a low thump under it and a short, bright two-note ring.
//
// An ordinary blink must stay silent, so the caller starts the build-up only once the eyes have been shut
// longer than a normal blink (see PICK_SOUND_GATE_MS).

/** Eyes shut for less than this are an ordinary blink: no sound. */
export const PICK_SOUND_GATE_MS = 150;

let ctx: AudioContext | null = null;
let noise: AudioBuffer | null = null;
let live: { stop: (fade: boolean) => void } | null = null;

function audio(): AudioContext | null {
  try {
    const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AC) return null;
    ctx ??= new AC();
    if (ctx.state === "suspended") void ctx.resume();
    if (!noise) {
      noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
      const d = noise.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    }
    return ctx;
  } catch {
    return null;
  }
}

/** Start the build-up so it ends `ms` from now. Returns nothing; call stopBuildUp() if the eyes open early. */
export function startBuildUp(ms: number, volume = 0.5): void {
  const ac = audio();
  if (!ac || !noise || ms < 60) return;
  stopBuildUp(true);
  const t0 = ac.currentTime, D = ms / 1000, end = t0 + D;
  const out = ac.createGain();
  out.gain.value = volume;
  out.connect(ac.destination);
  const nodes: AudioScheduledSourceNode[] = [];

  // 1. Ticks that speed up and climb (900 → 2200 Hz), getting louder. Fewer for a short hold, so it never buzzes.
  const n = Math.max(4, Math.min(12, Math.round(D / 0.075)));
  for (let k = 0; k < n; k++) {
    const u = k / n;
    const t = t0 + 0.01 + (D - 0.03) * u ** 0.7; // gaps shrink towards the end
    const f = 900 * (2200 / 900) ** u;
    const o = ac.createOscillator(), g = ac.createGain();
    o.frequency.value = f;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.12 * (0.35 + 0.65 * u ** 1.4), t + 0.002);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.018);
    o.connect(g).connect(out);
    o.start(t); o.stop(t + 0.03);
    nodes.push(o);
  }

  // 2. A breathy swell: noise through a band-pass opening from 350 to 4200 Hz, rising as it goes.
  const src = ac.createBufferSource();
  src.buffer = noise; src.loop = true;
  const bp = ac.createBiquadFilter();
  bp.type = "bandpass"; bp.Q.value = 3.2;
  bp.frequency.setValueAtTime(350, t0);
  bp.frequency.exponentialRampToValueAtTime(4200, end);
  const sg = ac.createGain();
  sg.gain.setValueAtTime(0.0001, t0);
  sg.gain.exponentialRampToValueAtTime(0.35, end);
  src.connect(bp).connect(sg).connect(out);
  src.start(t0); src.stop(end + 0.01);
  nodes.push(src);

  // 3. A low hum rising a fifth (110 → 165 Hz), with a few harmonics so it isn't a plain sine.
  const hum = ac.createOscillator();
  hum.setPeriodicWave(ac.createPeriodicWave(new Float32Array([0, 0, 0, 0]), new Float32Array([0, 1, 0.5, 0.25])));
  hum.frequency.setValueAtTime(110, t0);
  hum.frequency.exponentialRampToValueAtTime(165, end);
  const hg = ac.createGain();
  hg.gain.setValueAtTime(0.02, t0);
  hg.gain.linearRampToValueAtTime(0.1, end);
  hum.connect(hg).connect(out);
  hum.start(t0); hum.stop(end + 0.01);
  nodes.push(hum);

  // A hard stop at the end (the confirm lands in silence), or a quick fade if the eyes open early.
  out.gain.setValueAtTime(volume, end - 0.006);
  out.gain.linearRampToValueAtTime(0, end);
  const handle = {
    stop(fade: boolean) {
      const now = ac.currentTime;
      out.gain.cancelScheduledValues(now);
      out.gain.setValueAtTime(out.gain.value, now);
      out.gain.linearRampToValueAtTime(0, now + (fade ? 0.04 : 0.006));
      for (const s of nodes) try { s.stop(now + 0.06); } catch { /* already stopped */ }
      setTimeout(() => out.disconnect(), 200);
    },
  };
  live = handle;
  setTimeout(() => { if (live === handle) live = null; }, ms + 100);
}

/** The eyes opened before the pick: fade the build-up out. */
export function stopBuildUp(fade = true): void {
  live?.stop(fade);
  live = null;
}

/** The pick: a click, a thump and a short ring. */
export function playConfirm(volume = 0.55): void {
  const ac = audio();
  if (!ac || !noise) return;
  stopBuildUp(false);
  const t = ac.currentTime + 0.005;
  const out = ac.createGain();
  out.gain.value = volume;
  out.connect(ac.destination);

  // Click: 4 ms of bright noise.
  const c = ac.createBufferSource(), hp = ac.createBiquadFilter(), cg = ac.createGain();
  c.buffer = noise; hp.type = "highpass"; hp.frequency.value = 2500;
  cg.gain.setValueAtTime(0.9, t); cg.gain.exponentialRampToValueAtTime(0.0001, t + 0.004);
  c.connect(hp).connect(cg).connect(out);
  c.start(t); c.stop(t + 0.01);

  // Thump: a sine dropping from 180 to 55 Hz.
  const th = ac.createOscillator(), tg = ac.createGain();
  th.frequency.setValueAtTime(180, t); th.frequency.exponentialRampToValueAtTime(55, t + 0.07);
  tg.gain.setValueAtTime(0.0001, t); tg.gain.exponentialRampToValueAtTime(0.8, t + 0.003); tg.gain.exponentialRampToValueAtTime(0.0001, t + 0.16);
  th.connect(tg).connect(out);
  th.start(t); th.stop(t + 0.18);

  // Ring: 1320 Hz, then 1980 Hz (a fifth up) 55 ms later, each with a brief bell partial.
  for (const [dt, f, a] of [[0, 1320, 0.3], [0.055, 1980, 0.34]] as const) {
    for (const [mul, amp, dec] of [[1, a, 0.13], [2.76, a * 0.3, 0.04]] as const) {
      const o = ac.createOscillator(), g = ac.createGain(), s = t + dt;
      o.frequency.value = f * mul;
      g.gain.setValueAtTime(0.0001, s); g.gain.exponentialRampToValueAtTime(amp, s + 0.002); g.gain.exponentialRampToValueAtTime(0.0001, s + dec * 5);
      o.connect(g).connect(out);
      o.start(s); o.stop(s + dec * 5 + 0.02);
    }
  }
  setTimeout(() => out.disconnect(), 1000);
}
