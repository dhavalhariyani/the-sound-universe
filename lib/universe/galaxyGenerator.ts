/**
 * Galaxy generation: a user's whole body of sound shapes their galaxy.
 *
 * Morphology is not chosen — it emerges from aggregate character across every
 * contribution: rhythmic/harmonic bodies of work wind into spiral arms, strong
 * dynamics drive a central bar, chaotic ones stay irregular, and quiet, static
 * ones settle into ellipticals. The first upload is the Personal Big Bang: its
 * seed anchors the galaxy forever, and it sits nearest the core.
 */

import type { SoundRecord } from "@/lib/store/persistence";
import { childPrng, rangeFrom, type PRNG } from "./prng";

export type GalaxyType = "spiral" | "barred-spiral" | "elliptical" | "lenticular" | "irregular";

export interface Galaxy {
  /** Seed of the first upload — the Personal Big Bang. */
  seedHex: string;
  type: GalaxyType;
  /** World-unit radius of the visible disk/halo. */
  radius: number;
  armCount: number;
  soundCount: number;
}

export interface GalaxyField {
  positions: Float32Array;
  colors: Float32Array;
}

const RADIUS = 260;

export function galaxyFromRecords(records: SoundRecord[]): Galaxy | null {
  if (records.length === 0) return null;
  const seedHex = records[0].seedHex;

  const mean = (pick: (r: SoundRecord) => number) =>
    records.reduce((s, r) => s + pick(r), 0) / records.length;
  const rhythm = mean((r) => r.features.rhythmStability);
  const harmonicity = mean((r) => r.features.harmonicity);
  const entropy = mean((r) => r.features.entropy);
  const dynamics = mean((r) => r.features.dynamicRange);

  let type: GalaxyType;
  if (entropy > 0.72 && rhythm < 0.3) type = "irregular";
  else if (rhythm > 0.4 || harmonicity > 0.45) {
    type = dynamics > 0.5 ? "barred-spiral" : "spiral";
  } else if (entropy < 0.35 && dynamics < 0.35) type = "elliptical";
  else type = "lenticular";

  const rng = childPrng(seedHex, "galaxy");
  return {
    seedHex,
    type,
    radius: RADIUS,
    armCount: 2 + Math.floor(rng() * 3), // 2–4 arms when spiral
    soundCount: records.length,
  };
}

/**
 * Deterministic position for the i-th sound inside the galaxy. The first
 * (i = 0) sits nearest the core; later sounds settle further out along the
 * structure — a galaxy that literally grows outward with its creator.
 */
export function systemPosition(galaxy: Galaxy, index: number, seedHex: string): [number, number, number] {
  const rng = childPrng(seedHex, "slot");
  const rBase = 40 + (index / Math.max(1, galaxy.soundCount)) * (galaxy.radius * 0.75 - 40);
  const r = rBase * rangeFrom(rng, 0.85, 1.15);

  if (galaxy.type === "spiral" || galaxy.type === "barred-spiral") {
    const arm = index % galaxy.armCount;
    const theta = armTheta(r, arm, galaxy) + (rng() - 0.5) * 0.25;
    return [Math.cos(theta) * r, (rng() - 0.5) * 8, Math.sin(theta) * r];
  }
  if (galaxy.type === "elliptical") {
    const theta = rng() * Math.PI * 2;
    const phi = Math.acos(2 * rng() - 1);
    return [
      r * Math.sin(phi) * Math.cos(theta),
      r * Math.cos(phi) * 0.6,
      r * Math.sin(phi) * Math.sin(theta),
    ];
  }
  // Lenticular / irregular: flat disk scatter.
  const theta = rng() * Math.PI * 2;
  return [Math.cos(theta) * r, (rng() - 0.5) * (galaxy.type === "irregular" ? 30 : 10), Math.sin(theta) * r];
}

/** Logarithmic-spiral angle for radius r on a given arm. */
function armTheta(r: number, arm: number, galaxy: Galaxy): number {
  const b = 0.28; // arm winding tightness
  return Math.log(Math.max(1, r) / 8) / b + (arm * Math.PI * 2) / galaxy.armCount;
}

/** The ambient star field — tens of thousands of unnamed suns. */
export function generateField(galaxy: Galaxy): GalaxyField {
  const rng = childPrng(galaxy.seedHex, "field");
  const pts: number[] = [];
  const cols: number[] = [];

  const push = (x: number, y: number, z: number, c: [number, number, number], jitter = 0.12) => {
    pts.push(x, y, z);
    const j = 1 + (rng() - 0.5) * jitter * 2;
    cols.push(Math.min(1, c[0] * j), Math.min(1, c[1] * j), Math.min(1, c[2] * j));
  };

  const WARM: [number, number, number] = [1.0, 0.82, 0.6];
  const BLUE: [number, number, number] = [0.62, 0.72, 1.0];
  const PINK: [number, number, number] = [1.0, 0.55, 0.7];
  const GOLD: [number, number, number] = [1.0, 0.88, 0.66];

  const bulge = (count: number, sigma: number, flatten: number, color: [number, number, number]) => {
    for (let i = 0; i < count; i++) {
      const [gx, gy, gz] = gauss3(rng);
      push(gx * sigma, gy * sigma * flatten, gz * sigma, color);
    }
  };

  const disk = (count: number, color: [number, number, number]) => {
    for (let i = 0; i < count; i++) {
      const r = Math.sqrt(rng()) * galaxy.radius;
      const theta = rng() * Math.PI * 2;
      push(Math.cos(theta) * r, gauss1(rng) * 4, Math.sin(theta) * r, color);
    }
  };

  switch (galaxy.type) {
    case "spiral":
    case "barred-spiral": {
      bulge(5000, 26, 0.7, WARM);
      if (galaxy.type === "barred-spiral") {
        // Central bar: elongated warm distribution.
        for (let i = 0; i < 3000; i++) {
          const [gx, gy, gz] = gauss3(rng);
          push(gx * 55, gy * 6, gz * 12, WARM);
        }
      }
      // Arms: stars scattered around the log-spiral spine, denser inward.
      for (let i = 0; i < 14000; i++) {
        const arm = i % galaxy.armCount;
        const r = 20 + Math.pow(rng(), 0.7) * (galaxy.radius - 20);
        const spread = 0.08 + (r / galaxy.radius) * 0.22;
        const theta = armTheta(r, arm, galaxy) + gauss1(rng) * spread;
        const c = rng() < 0.06 ? PINK : BLUE; // sparse HII regions
        push(Math.cos(theta) * r, gauss1(rng) * 3.5, Math.sin(theta) * r, c);
      }
      disk(5000, [0.8, 0.82, 0.9]);
      break;
    }
    case "elliptical": {
      for (let i = 0; i < 22000; i++) {
        const [gx, gy, gz] = gauss3(rng);
        const s = galaxy.radius * 0.45;
        push(gx * s, gy * s * 0.62, gz * s, GOLD, 0.08);
      }
      break;
    }
    case "lenticular": {
      bulge(7000, 34, 0.55, WARM);
      disk(15000, [0.88, 0.86, 0.82]);
      break;
    }
    case "irregular": {
      const clumps = 3 + Math.floor(rng() * 4);
      for (let c = 0; c < clumps; c++) {
        const cx = (rng() - 0.5) * galaxy.radius * 1.2;
        const cy = (rng() - 0.5) * galaxy.radius * 0.4;
        const cz = (rng() - 0.5) * galaxy.radius * 1.2;
        const size = rangeFrom(rng, 20, 70);
        const tint: [number, number, number] = [
          0.55 + rng() * 0.45,
          0.55 + rng() * 0.35,
          0.7 + rng() * 0.3,
        ];
        const n = Math.floor(22000 / clumps);
        for (let i = 0; i < n; i++) {
          const [gx, gy, gz] = gauss3(rng);
          push(cx + gx * size, cy + gy * size * 0.7, cz + gz * size, tint);
        }
      }
      break;
    }
  }

  return { positions: new Float32Array(pts), colors: new Float32Array(cols) };
}

/** Box–Muller, one standard normal sample. */
function gauss1(rng: PRNG): number {
  const u = Math.max(1e-9, rng());
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * rng());
}

function gauss3(rng: PRNG): [number, number, number] {
  return [gauss1(rng), gauss1(rng), gauss1(rng)];
}
