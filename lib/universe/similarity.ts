/**
 * The similarity layer: every sound has a mathematical fingerprint, and the
 * universe continuously discovers hidden structure between them.
 *
 * Kinships (cosine similarity above a threshold, or a system's closest
 * neighbor) become cosmic-web filaments. Near-identical fingerprints —
 * not necessarily similar-sounding audio — tear open wormholes.
 * Everything here is a pure function of the records: deterministic.
 */

import type { AudioFeatures } from "@/lib/audio/analyze";

export interface SystemRef {
  seedHex: string;
  features: AudioFeatures;
  position: [number, number, number];
}

export interface Link {
  a: SystemRef;
  b: SystemRef;
  similarity: number;
  wormhole: boolean;
}

/** Filaments appear at this kinship level… */
export const FILAMENT_THRESHOLD = 0.88;
/** …wormholes only for near-identical mathematical fingerprints. */
export const WORMHOLE_THRESHOLD = 0.985;

export function featureVector(f: AudioFeatures): number[] {
  return [
    f.energy,
    f.dynamicRange,
    Math.min(1, f.spectralCentroid / 8000),
    f.bands.low,
    f.bands.mid,
    f.bands.high,
    f.zcr,
    f.entropy,
    f.harmonicity,
    f.silenceRatio,
    f.rhythmStability,
    Math.min(1, f.tempo / 220),
    Math.min(1, f.duration / 120),
  ];
}

export function cosineSimilarity(a: number[], b: number[]): number {
  let dot = 0, na = 0, nb = 0;
  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i];
    na += a[i] * a[i];
    nb += b[i] * b[i];
  }
  return na > 0 && nb > 0 ? dot / Math.sqrt(na * nb) : 0;
}

/**
 * Compute the cosmic web. Every pair above FILAMENT_THRESHOLD links up, and
 * each system additionally links to its single closest kin (so no system is
 * an island once the galaxy has company). Pairs above WORMHOLE_THRESHOLD are
 * wormholes.
 */
export function computeLinks(systems: SystemRef[]): Link[] {
  const vectors = systems.map((s) => featureVector(s.features));
  const links = new Map<string, Link>();
  const key = (i: number, j: number) => (i < j ? `${i}:${j}` : `${j}:${i}`);

  const addLink = (i: number, j: number, sim: number) => {
    links.set(key(i, j), {
      a: systems[Math.min(i, j)],
      b: systems[Math.max(i, j)],
      similarity: sim,
      wormhole: sim >= WORMHOLE_THRESHOLD,
    });
  };

  for (let i = 0; i < systems.length; i++) {
    let bestJ = -1, bestSim = -1;
    for (let j = 0; j < systems.length; j++) {
      if (i === j) continue;
      const sim = cosineSimilarity(vectors[i], vectors[j]);
      if (sim > bestSim) {
        bestSim = sim;
        bestJ = j;
      }
      if (j > i && sim >= FILAMENT_THRESHOLD) addLink(i, j, sim);
    }
    if (bestJ >= 0 && !links.has(key(i, bestJ))) addLink(i, bestJ, bestSim);
  }

  return [...links.values()];
}
