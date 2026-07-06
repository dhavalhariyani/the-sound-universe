/**
 * Deterministic seeded PRNG (sfc32) + seed expansion (splitmix32).
 * Same seed always yields the same sequence — the universe's core guarantee.
 */

export type PRNG = () => number;

/** Expand a 32-bit integer into a well-mixed stream of 32-bit integers. */
export function splitmix32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x9e3779b9) | 0;
    let t = a ^ (a >>> 16);
    t = Math.imul(t, 0x21f0aaad);
    t = t ^ (t >>> 15);
    t = Math.imul(t, 0x735a2d97);
    return (t = t ^ (t >>> 15)) >>> 0;
  };
}

/** sfc32: fast, high-quality 128-bit-state PRNG returning floats in [0, 1). */
export function sfc32(a: number, b: number, c: number, d: number): PRNG {
  return () => {
    a >>>= 0; b >>>= 0; c >>>= 0; d >>>= 0;
    const t = (a + b) | 0;
    a = b ^ (b >>> 9);
    b = (c + (c << 3)) | 0;
    c = (c << 21) | (c >>> 11);
    d = (d + 1) | 0;
    const out = (t + d) | 0;
    c = (c + out) | 0;
    return (out >>> 0) / 4294967296;
  };
}

/** Build a PRNG from a hex seed string (e.g. a SHA-256 digest). */
export function prngFromHex(hex: string): PRNG {
  const mix = splitmix32(parseInt(hex.slice(0, 8), 16) >>> 0);
  return sfc32(mix(), mix(), mix(), mix());
}

/** Derive an independent child PRNG for a named subsystem (star, planets, …). */
export function childPrng(hex: string, label: string): PRNG {
  let h = 0x811c9dc5;
  for (let i = 0; i < label.length; i++) {
    h ^= label.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  const base = parseInt(hex.slice(0, 8), 16) >>> 0;
  const mix = splitmix32((base ^ h) >>> 0);
  return sfc32(mix(), mix(), mix(), mix());
}

export function rangeFrom(rng: PRNG, min: number, max: number): number {
  return min + rng() * (max - min);
}
