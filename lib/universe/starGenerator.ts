/**
 * Star generation: audio features → physical constants → stellar properties.
 *
 * Following plan.md's physical mapping, features set physics (mass, angular
 * momentum, composition, temperature) and everything visible — radius, color,
 * luminosity, class — is derived from those constants via standard stellar
 * relations. Nothing visual is assigned directly from audio.
 */

import type { AudioFeatures } from "@/lib/audio/analyze";
import { childPrng, rangeFrom } from "./prng";

export interface StarPhysics {
  /** Solar masses. */
  mass: number;
  /** Metallicity Z, 0–1 scale (heavy-element fraction). */
  metallicity: number;
  /** Angular momentum proxy → rotation period in hours. */
  rotationHours: number;
  /** Initial cloud temperature in K (from emotional/energy content). */
  cloudTemperature: number;
  /** Turbulence 0–1 (from entropy) — drives surface activity. */
  turbulence: number;
}

export interface Star {
  physics: StarPhysics;
  /** Effective surface temperature in K. */
  temperatureK: number;
  /** Solar radii. */
  radius: number;
  /** Solar luminosities. */
  luminosity: number;
  /** Harvard spectral class. */
  spectralClass: "O" | "B" | "A" | "F" | "G" | "K" | "M";
  /** Blackbody-approximated color as linear RGB, each 0–1. */
  color: [number, number, number];
  /** Universe position (Phase 1: within the home region), in world units. */
  position: [number, number, number];
  /** Surface activity 0–1 — flares, granulation intensity. */
  activity: number;
  seedHex: string;
}

export function generateStar(features: AudioFeatures, seedHex: string): Star {
  const rng = childPrng(seedHex, "star");

  // --- Audio → physics (the mapping table from plan.md) ---
  // Energy → total mass. Duration → available matter (more matter, more mass).
  // Loud, long, dense sounds can gather enough matter for supernova
  // progenitors (M ≥ 8) and black-hole progenitors (M ≥ 20).
  const matterBudget = Math.min(1, features.duration / 120);
  const massRaw = 0.2 + features.energy * 12 + matterBudget * 10;
  // Silence → vacuum density: sparse clouds collapse into smaller stars.
  const mass = Math.max(0.08, massRaw * (1 - features.silenceRatio * 0.6));

  // Harmonics → heavy elements.
  const metallicity = 0.001 + features.harmonicity * 0.04;

  // Dynamics → angular momentum; rhythm → rotational stability.
  const spin = features.dynamicRange * (0.5 + features.rhythmStability * 0.5);
  const rotationHours = rangeFrom(rng, 200, 2000) * (1 - spin * 0.9) + 8;

  // Frequency balance shifts the collapse temperature; entropy adds turbulence.
  const brightness = Math.min(1, features.spectralCentroid / 4000);
  const cloudTemperature = 10 + brightness * 40 + features.energy * 30;

  const physics: StarPhysics = {
    mass,
    metallicity,
    rotationHours,
    cloudTemperature,
    turbulence: features.entropy,
  };

  // --- Physics → observable star (standard main-sequence relations) ---
  const luminosity = Math.pow(mass, 3.5);
  const radius = Math.pow(mass, 0.8);
  // L = 4πR²σT⁴ ⇒ T ∝ (L/R²)^¼, anchored to the Sun's 5772 K.
  const temperatureK = 5772 * Math.pow(luminosity / (radius * radius), 0.25);

  const theta = rng() * Math.PI * 2;
  const phi = Math.acos(2 * rng() - 1);
  // Spread systems well beyond each other's outermost orbits (~25 world units).
  const dist = rangeFrom(rng, 25, 150);

  return {
    physics,
    temperatureK,
    radius,
    luminosity,
    spectralClass: classify(temperatureK),
    color: blackbodyRGB(temperatureK),
    position: [
      dist * Math.sin(phi) * Math.cos(theta),
      dist * Math.cos(phi) * 0.3,
      dist * Math.sin(phi) * Math.sin(theta),
    ],
    activity: Math.min(1, physics.turbulence * 0.7 + (1 - rotationHours / 2000) * 0.3),
    seedHex,
  };
}

function classify(t: number): Star["spectralClass"] {
  if (t >= 30000) return "O";
  if (t >= 10000) return "B";
  if (t >= 7500) return "A";
  if (t >= 6000) return "F";
  if (t >= 5200) return "G";
  if (t >= 3700) return "K";
  return "M";
}

/** Approximate blackbody color (Tanner Helland fit), linear RGB 0–1. */
export function blackbodyRGB(kelvin: number): [number, number, number] {
  const t = Math.min(40000, Math.max(1000, kelvin)) / 100;
  let r: number, g: number, b: number;
  if (t <= 66) {
    r = 255;
    g = 99.47 * Math.log(t) - 161.12;
  } else {
    r = 329.7 * Math.pow(t - 60, -0.1332);
    g = 288.12 * Math.pow(t - 60, -0.0755);
  }
  if (t >= 66) b = 255;
  else if (t <= 19) b = 0;
  else b = 138.52 * Math.log(t - 10) - 305.04;
  const c = (v: number) => Math.min(1, Math.max(0, v / 255));
  return [c(r), c(g), c(b)];
}
