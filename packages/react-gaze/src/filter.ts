/** One Euro filter (Casiez et al., CHI 2012) on a 2D point, plus a fixation dead-zone. */
class LowPass {
  y: number | null = null;
  filter(x: number, a: number) { return (this.y = this.y === null ? x : a * x + (1 - a) * this.y); }
}
const alpha = (cutoff: number, dt: number) => 1 / (1 + 1 / (2 * Math.PI * cutoff * dt));

export class OneEuro2D {
  minCutoff = 0.5;
  beta = 0.004;
  dCutoff = 1;
  /** Fixation lock radius in the same units as the input (px). 0 disables. */
  deadzone = 20;
  private x = new LowPass(); private y = new LowPass();
  private dx = new LowPass(); private dy = new LowPass();
  private last: { x: number; y: number; t: number } | null = null;
  private anchor: { x: number; y: number } | null = null;

  reset() {
    this.x = new LowPass(); this.y = new LowPass(); this.dx = new LowPass(); this.dy = new LowPass();
    this.last = null; this.anchor = null;
  }

  /** @param t timestamp in ms */
  filter(x: number, y: number, t: number): [number, number] {
    const dt = this.last ? Math.min(0.25, Math.max(0.005, (t - this.last.t) / 1000)) : 1 / 30;
    const vx = this.last ? (x - this.last.x) / dt : 0;
    const vy = this.last ? (y - this.last.y) / dt : 0;
    this.last = { x, y, t };
    const ad = alpha(this.dCutoff, dt);
    const speed = Math.hypot(this.dx.filter(vx, ad), this.dy.filter(vy, ad));
    const a = alpha(this.minCutoff + this.beta * speed, dt);
    const fx = this.x.filter(x, a), fy = this.y.filter(y, a);
    // Fixation lock: hold still until the filtered point leaves the dead-zone, then follow from its edge.
    if (this.deadzone > 0) {
      if (!this.anchor) this.anchor = { x: fx, y: fy };
      const d = Math.hypot(fx - this.anchor.x, fy - this.anchor.y);
      if (d > this.deadzone) {
        const k = (d - this.deadzone) / d;
        this.anchor = { x: this.anchor.x + (fx - this.anchor.x) * k, y: this.anchor.y + (fy - this.anchor.y) * k };
      }
      return [this.anchor.x, this.anchor.y];
    }
    return [fx, fy];
  }
}
