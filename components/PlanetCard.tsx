"use client";

/**
 * Close-up details for a selected world. The camera tracks the planet along
 * its orbit while this is open.
 */

import type { Planet, SolarSystem } from "@/lib/universe/systemGenerator";

const TYPE_LABEL: Record<string, string> = {
  lava: "lava world",
  desert: "desert world",
  rocky: "rocky world",
  "super-earth": "super-earth",
  ocean: "ocean world",
  ice: "ice world",
  "gas-giant": "gas giant",
};

export function PlanetCard({
  planet,
  system,
  onBack,
}: {
  planet: Planet;
  system: SolarSystem;
  onBack: () => void;
}) {
  return (
    <aside className="card">
      <button className="card-close" onClick={onBack} aria-label="back to system">
        ×
      </button>
      <div className="card-title">
        {TYPE_LABEL[planet.type]} · class {system.star.spectralClass} system
      </div>
      <dl>
        <div><dt>mass</dt><dd>{planet.massEarth.toFixed(2)} M⊕</dd></div>
        <div><dt>radius</dt><dd>{planet.radiusEarth.toFixed(2)} R⊕</dd></div>
        <div><dt>surface temp</dt><dd>{Math.round(planet.temperatureK)} K</dd></div>
        <div><dt>orbit</dt><dd>{planet.orbitAU.toFixed(2)} AU</dd></div>
        <div><dt>moons</dt><dd>{planet.moons.length}</dd></div>
        {planet.rings && <div><dt>rings</dt><dd>yes</dd></div>}
        {planet.tidallyLocked && <div><dt>rotation</dt><dd>tidally locked</dd></div>}
      </dl>
      <button className="pill ghost small" onClick={onBack}>
        ← back to system
      </button>
    </aside>
  );
}
