/**
 * Stellar evolution: every star ages along the track its mass determined at
 * birth. Time is accelerated (YEARS_PER_SECOND), and a star's state is a pure
 * function of (star, age) — no stored animation state, so evolution continues
 * correctly while nobody is watching.
 *
 *   M < 8 M☉ : protostar → main sequence → red giant → planetary nebula → white dwarf
 *   M ≥ 8 M☉ : protostar → main sequence → red supergiant → supernova →
 *              neutron star (M < 20) or black hole (M ≥ 20)
 */

import { blackbodyRGB, type Star } from "./starGenerator";
import { childPrng, rangeFrom } from "./prng";

export const YEARS_PER_SECOND = 4000;

export type StellarStage =
  | "protostar"
  | "main-sequence"
  | "red-giant"
  | "planetary-nebula"
  | "white-dwarf"
  | "red-supergiant"
  | "supernova"
  | "neutron-star"
  | "black-hole";

export interface NebulaShellState {
  /** 0–1 expansion progress; null shell once fully dissipated. */
  progress: number;
  /** Peak world-unit radius of the shell. */
  maxRadius: number;
  color: [number, number, number];
}

export interface EvolvedStar {
  stage: StellarStage;
  label: string;
  /** Multiplier on the star's visual radius. */
  radiusMul: number;
  /** Current effective surface temperature (drives color). */
  tempK: number;
  /** Multiplier on luminosity (light + bloom). */
  luminosityMul: number;
  activity: number;
  shell: NebulaShellState | null;
  /** True once the stellar body is a compact remnant. */
  isRemnant: boolean;
}

const PN_COLOR: [number, number, number] = [0.35, 0.9, 0.75];
const SN_COLOR: [number, number, number] = [1.0, 0.5, 0.28];
const SUPERNOVA_YEARS = 100_000; // flash duration
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const clamp01 = (v: number) => Math.min(1, Math.max(0, v));

export function lifetimeYears(mass: number): number {
  return 1e10 / Math.pow(mass, 2.5);
}

export function evolveStar(star: Star, ageYears: number): EvolvedStar {
  const M = star.physics.mass;
  const life = lifetimeYears(M);
  const f = ageYears / life;
  const massive = M >= 8;

  if (f < 0.02) {
    // Collapsing cloud: puffy, cool, violent.
    const p = f / 0.02;
    return state("protostar", "protostar", lerp(3, 1, p), lerp(3000, star.temperatureK, p), 0.6, 1);
  }
  if (f < 0.75) {
    const p = (f - 0.02) / 0.73;
    return state("main-sequence", "main sequence", 1, star.temperatureK, 1 + p * 0.3, star.activity);
  }

  if (!massive) {
    if (f < 0.93) {
      const p = (f - 0.75) / 0.18;
      return state("red-giant", "red giant", 1 + p * 9, lerp(star.temperatureK, 3400, p), 1 + p * 30, 0.8);
    }
    // Envelope ejection: shell expands over 12% of the lifetime, core shrinks.
    const shell = shellState(ageYears, 0.93 * life, 0.12 * life, 9, PN_COLOR);
    if (f < 1) {
      const p = (f - 0.93) / 0.07;
      return state("planetary-nebula", "planetary nebula", lerp(10, 0.12, p), lerp(3400, 26000, p), lerp(30, 0.4, p), 0.4, shell);
    }
    const coolYears = ageYears - life;
    const temp = 16000 * Math.exp(-coolYears / 3e9);
    return state("white-dwarf", "white dwarf", 0.1, Math.max(3500, temp), 0.02, 0.05, shell, true);
  }

  if (f < 0.98) {
    const p = (f - 0.75) / 0.23;
    return state("red-supergiant", "red supergiant", 1 + p * 13, lerp(star.temperatureK, 3300, p), 1 + p * 80, 0.9);
  }

  // Core collapse. The flash lasts SUPERNOVA_YEARS; the remnant shell expands
  // and fades over ~4 Myr of stellar time.
  const snAge = ageYears - 0.98 * life;
  const shell = shellState(ageYears, 0.98 * life, 4e6, 26, SN_COLOR);
  if (snAge < SUPERNOVA_YEARS) {
    const flash = Math.exp(-snAge / (SUPERNOVA_YEARS / 3));
    return state("supernova", "supernova", lerp(14, 0.05, clamp01(snAge / SUPERNOVA_YEARS)), 20000, 2000 * flash + 10, 1, shell);
  }
  if (M < 20) {
    return state("neutron-star", "neutron star", 0.035, 600000, 0.15, 1, shell, true);
  }
  return state("black-hole", "black hole", 1, 0, 0, 0, shell, true);
}

/** Convenience: current color of an evolved star. */
export function evolvedColor(e: EvolvedStar): [number, number, number] {
  return blackbodyRGB(e.tempK);
}

export interface PulsarProfile {
  isPulsar: boolean;
  /** Visual rotation period in seconds (real pulsars spin far faster). */
  periodS: number;
  /** Beam-axis tilt from the rotation axis, radians. */
  tilt: number;
}

/**
 * Rare phenomena: some neutron stars are born spinning with their magnetic
 * axis offset — pulsars. Deterministic per seed, ~1 in 3 remnants.
 */
export function pulsarProfile(seedHex: string): PulsarProfile {
  const rng = childPrng(seedHex, "pulsar");
  const isPulsar = rng() < 0.35;
  return {
    isPulsar,
    periodS: rangeFrom(rng, 0.6, 2.4),
    tilt: rangeFrom(rng, 0.35, 0.9),
  };
}

export function formatStellarAge(years: number): string {
  if (years >= 1e9) return `${(years / 1e9).toFixed(1)} Gyr`;
  if (years >= 1e6) return `${(years / 1e6).toFixed(1)} Myr`;
  if (years >= 1e3) return `${Math.round(years / 1e3)} kyr`;
  return `${Math.round(years)} yr`;
}

function shellState(
  ageYears: number,
  onsetYears: number,
  spanYears: number,
  maxRadius: number,
  color: [number, number, number]
): NebulaShellState | null {
  const p = (ageYears - onsetYears) / spanYears;
  if (p <= 0 || p >= 1) return null;
  return { progress: p, maxRadius, color };
}

function state(
  stage: StellarStage,
  label: string,
  radiusMul: number,
  tempK: number,
  luminosityMul: number,
  activity: number,
  shell: NebulaShellState | null = null,
  isRemnant = false
): EvolvedStar {
  return { stage, label, radiusMul, tempK, luminosityMul, activity, shell, isRemnant };
}
