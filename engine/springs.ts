// Ressorts en forme fermée, sans état : la même image sort toujours au même instant.

export type Ressort = { w: number; z: number };

export function stepR(tau: number, { w, z }: Ressort): number {
  if (tau <= 0) return 0;
  if (z >= 1) {
    const x = w * tau;
    return 1 - Math.exp(-x) * (1 + x);
  }
  const wd = w * Math.sqrt(1 - z * z);
  return 1 - Math.exp(-z * w * tau) * (Math.cos(wd * tau) + ((z * w) / wd) * Math.sin(wd * tau));
}

// Une piste = valeur de départ + des changements, chacun porté par son ressort.
export class Piste {
  private ev: [number, number, Ressort][] = [];
  private cur: number;
  constructor(private v0: number) {
    this.cur = v0;
  }
  to(t: number, v: number, r: Ressort) {
    if (v !== this.cur) {
      this.ev.push([t, v - this.cur, r]);
      this.cur = v;
    }
    return this;
  }
  at(t: number) {
    let v = this.v0;
    for (const [ti, d, r] of this.ev) v += d * stepR(t - ti, r);
    return v;
  }
}

export const clamp = (x: number, a = 0, b = 1) => Math.max(a, Math.min(b, x));

// Entrée sur ressort avec flou, sortie courte et nette.
export function vis(t: number, tin: number, tout: number | null, dOut = 0.14) {
  const e = stepR(t - tin, { w: 22, z: 1 });
  const x = tout == null ? 0 : clamp((t - tout) / dOut);
  const xo = x * x;
  return { o: e * (1 - xo), b: (1 - e) * 12 + xo * 12, dy: (1 - e) * 22 - xo * 14, e };
}
