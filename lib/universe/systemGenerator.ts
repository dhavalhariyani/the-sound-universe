/**
 * Solar-system generation: the matter left over from star formation condenses
 * into planets, moons, rings, and asteroid belts.
 *
 * Gravity-inspired rather than N-body: orbits space out by mutual-Hill-radius
 * style multiplicative gaps, the frost line (a ∝ √L) divides rocky worlds from
 * ice/gas worlds, and each planet's type is an emergent consequence of its
 * equilibrium temperature and mass — never picked directly from the audio.
 */

import type { AudioFeatures } from "@/lib/audio/analyze";
import { childPrng, rangeFrom, type PRNG } from "./prng";
import { generateStar, type Star } from "./starGenerator";

export type PlanetType =
  | "lava"
  | "desert"
  | "rocky"
  | "super-earth"
  | "ocean"
  | "ice"
  | "gas-giant";

export interface Moon {
  radiusWorld: number;
  orbitWorld: number;
  /** Visual orbital period in seconds. */
  periodS: number;
  /** Initial mean anomaly in radians (deterministic). */
  phase0: number;
}

export interface Planet {
  type: PlanetType;
  massEarth: number;
  radiusEarth: number;
  /** Semi-major axis in AU (physics) and world units (rendering). */
  orbitAU: number;
  orbitWorld: number;
  periodS: number;
  phase0: number;
  inclination: number;
  /** Equilibrium temperature in K — what decided this planet's type. */
  temperatureK: number;
  tidallyLocked: boolean;
  color: [number, number, number];
  rings: { inner: number; outer: number; opacity: number } | null;
  moons: Moon[];
  /** Per-planet shader seed. */
  noiseSeed: number;
}

export interface AsteroidBelt {
  innerWorld: number;
  outerWorld: number;
  count: number;
  seed: number;
}

export interface SolarSystem {
  seedHex: string;
  star: Star;
  planets: Planet[];
  belt: AsteroidBelt | null;
  /** System position in the home region, world units. */
  position: [number, number, number];
}

/** Seconds for a 1-AU visual orbit around a 1 M☉ star. */
const YEAR_S = 90;

const PALETTE: Record<PlanetType, [number, number, number][]> = {
  lava: [[0.9, 0.25, 0.08], [0.75, 0.18, 0.05]],
  desert: [[0.85, 0.62, 0.35], [0.78, 0.52, 0.3]],
  rocky: [[0.55, 0.5, 0.46], [0.45, 0.42, 0.4]],
  "super-earth": [[0.5, 0.55, 0.5], [0.42, 0.5, 0.55]],
  ocean: [[0.15, 0.4, 0.75], [0.1, 0.5, 0.65]],
  ice: [[0.72, 0.82, 0.92], [0.6, 0.75, 0.9]],
  "gas-giant": [[0.75, 0.6, 0.42], [0.55, 0.62, 0.75]],
};

export function generateSystem(features: AudioFeatures, seedHex: string): SolarSystem {
  const star = generateStar(features, seedHex);
  const rng = childPrng(seedHex, "planets");

  // Disk mass: matter that didn't fall into the star. Complexity (entropy +
  // dynamics) kept more matter stirred up and out of the core.
  const complexity = features.entropy * 0.6 + features.dynamicRange * 0.4;
  const diskFraction = 0.005 + complexity * 0.06;
  const diskMassEarth = star.physics.mass * diskFraction * 333000; // M☉ → M⊕

  const planetCount = Math.max(
    1,
    Math.min(9, Math.round(1 + Math.log2(1 + diskMassEarth / 30) + rng() * 2))
  );

  const starVisualRadius = 0.6 * Math.sqrt(star.radius);

  const planets: Planet[] = [];
  let a = rangeFrom(rng, 0.25, 0.55) * Math.sqrt(star.radius);
  let gapAfter: { index: number; ratio: number } | null = null;

  for (let i = 0; i < planetCount; i++) {
    planets.push(makePlanet(a, star, features, rng, starVisualRadius));
    const gap = rangeFrom(rng, 1.45, 2.4);
    if (!gapAfter || gap > gapAfter.ratio) gapAfter = { index: i, ratio: gap };
    a *= gap;
  }

  // The widest orbital gap failed to accrete a planet → asteroid belt,
  // provided the disk was turbulent enough to keep it stirred.
  let belt: AsteroidBelt | null = null;
  if (gapAfter && gapAfter.index < planets.length - 1 && features.entropy > 0.3) {
    const inner = planets[gapAfter.index].orbitWorld;
    const outer = planets[gapAfter.index + 1].orbitWorld;
    belt = {
      innerWorld: inner + (outer - inner) * 0.35,
      outerWorld: inner + (outer - inner) * 0.65,
      count: Math.round(rangeFrom(rng, 250, 600)),
      seed: Math.floor(rng() * 0xffffffff),
    };
  }

  return { seedHex, star, planets, belt, position: star.position };
}

function makePlanet(
  aAU: number,
  star: Star,
  features: AudioFeatures,
  rng: PRNG,
  starVisualRadius: number
): Planet {
  const frostLineAU = 2.7 * Math.sqrt(star.luminosity);
  const beyondFrost = aAU > frostLineAU;

  // Equilibrium temperature: Earth sits at ~278 K for L=1, a=1 AU.
  const temperatureK = (278 * Math.pow(star.luminosity, 0.25)) / Math.sqrt(aAU);

  // Mass: beyond the frost line ices bulk up cores until they capture gas.
  let massEarth: number;
  if (beyondFrost) {
    massEarth = rng() < 0.65 ? rangeFrom(rng, 15, 350) : rangeFrom(rng, 0.5, 8);
  } else {
    massEarth = rangeFrom(rng, 0.15, 8);
  }

  let type: PlanetType;
  if (massEarth > 12) type = "gas-giant";
  else if (temperatureK < 160) type = "ice";
  else if (temperatureK > 650) type = "lava";
  else if (temperatureK > 380) type = "desert";
  else if (
    temperatureK > 230 &&
    features.harmonicity > 0.35 &&
    features.bands.mid > 0.3 &&
    rng() < 0.75
  )
    type = "ocean"; // harmonic, mid-rich sound → volatile-rich inner disk
  else type = massEarth > 2 ? "super-earth" : "rocky";

  const radiusEarth =
    type === "gas-giant"
      ? rangeFrom(rng, 8, 13) * Math.pow(massEarth / 300, 0.06)
      : Math.pow(massEarth, 0.27);

  // Log compression keeps 200 AU systems within ~25 world units.
  const orbitWorld = starVisualRadius * 2.5 + Math.log1p(aAU) * 4.5;
  const periodS = (YEAR_S * Math.pow(aAU, 1.5)) / Math.sqrt(star.physics.mass);
  const radiusWorld = 0.05 + Math.sqrt(radiusEarth) * 0.045;

  // Moons: giants hold big families; rocky worlds capture few, close ones none.
  const moonBudget =
    type === "gas-giant" ? Math.round(rangeFrom(rng, 2, 5)) : rng() < 0.4 && aAU > 0.3 ? 1 : 0;
  const moons: Moon[] = [];
  for (let m = 0; m < moonBudget; m++) {
    moons.push({
      radiusWorld: radiusWorld * rangeFrom(rng, 0.12, 0.28),
      orbitWorld: radiusWorld * (1.8 + m * rangeFrom(rng, 0.7, 1.1)),
      periodS: rangeFrom(rng, 8, 30) * (1 + m),
      phase0: rng() * Math.PI * 2,
    });
  }

  const rings =
    type === "gas-giant" && rng() < 0.45
      ? {
          inner: radiusWorld * 1.4,
          outer: radiusWorld * rangeFrom(rng, 2.0, 2.8),
          opacity: rangeFrom(rng, 0.25, 0.6),
        }
      : null;

  const base = PALETTE[type][rng() < 0.5 ? 0 : 1];
  const jitter = () => 1 + (rng() - 0.5) * 0.15;

  return {
    type,
    massEarth,
    radiusEarth,
    orbitAU: aAU,
    orbitWorld,
    periodS,
    phase0: rng() * Math.PI * 2,
    inclination: (rng() - 0.5) * 0.12,
    temperatureK,
    tidallyLocked: aAU < 0.12 * Math.sqrt(star.luminosity),
    color: [base[0] * jitter(), base[1] * jitter(), base[2] * jitter()],
    rings,
    moons,
    noiseSeed: rng() * 100,
  };
}

/** Visual radius of a planet in world units (shared by renderer + labels). */
export function planetVisualRadius(p: Planet): number {
  return 0.05 + Math.sqrt(p.radiusEarth) * 0.045;
}

/**
 * Analytic position of a planet at time t (seconds since system birth),
 * relative to its star. Orbits are pure functions of time — the renderer and
 * the camera can both ask where a world is without simulating anything.
 */
export function planetPositionAt(p: Planet, t: number): [number, number, number] {
  const angle = p.phase0 + (2 * Math.PI * t) / p.periodS;
  return [
    Math.cos(angle) * p.orbitWorld,
    Math.sin(angle) * p.orbitWorld * Math.sin(p.inclination),
    Math.sin(angle) * p.orbitWorld,
  ];
}
