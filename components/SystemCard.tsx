"use client";

/**
 * Details panel for the selected solar system: its star's physics, the worlds
 * that condensed from the disk, and playback of the sound that created it all.
 */

import { useCallback, useEffect, useRef, useState } from "react";
import type { SolarSystem } from "@/lib/universe/systemGenerator";
import { getAudio } from "@/lib/store/persistence";
import {
  evolveStar,
  formatStellarAge,
  lifetimeYears,
  pulsarProfile,
  YEARS_PER_SECOND,
} from "@/lib/universe/evolution";

const TYPE_LABEL: Record<string, string> = {
  lava: "lava world",
  desert: "desert world",
  rocky: "rocky world",
  "super-earth": "super-earth",
  ocean: "ocean world",
  ice: "ice world",
  "gas-giant": "gas giant",
};

export function SystemCard({
  system,
  bornAt,
  onSelectPlanet,
  onClose,
}: {
  system: SolarSystem;
  bornAt: number;
  onSelectPlanet?: (index: number) => void;
  onClose: () => void;
}) {
  const [playing, setPlaying] = useState(false);
  const audioRef = useRef<HTMLAudioElement | null>(null);

  useEffect(() => {
    return () => {
      audioRef.current?.pause();
      if (audioRef.current?.src) URL.revokeObjectURL(audioRef.current.src);
      audioRef.current = null;
    };
  }, [system.seedHex]);

  const togglePlay = useCallback(async () => {
    if (audioRef.current && !audioRef.current.paused) {
      audioRef.current.pause();
      setPlaying(false);
      return;
    }
    if (!audioRef.current) {
      const blob = await getAudio(system.seedHex);
      if (!blob) return;
      const audio = new Audio(URL.createObjectURL(blob));
      audio.onended = () => setPlaying(false);
      audioRef.current = audio;
    }
    await audioRef.current.play();
    setPlaying(true);
  }, [system.seedHex]);

  const stellarYears = ((Date.now() - bornAt) / 1000) * YEARS_PER_SECOND;
  const evolved = evolveStar(system.star, stellarYears);
  const life = lifetimeYears(system.star.physics.mass);
  const stageLabel =
    evolved.stage === "neutron-star" && pulsarProfile(system.seedHex).isPulsar
      ? "pulsar"
      : evolved.label;

  return (
    <aside className="card">
      <button className="card-close" onClick={onClose} aria-label="close">
        ×
      </button>
      <div className="card-title">
        class {system.star.spectralClass} system · {stageLabel}
      </div>
      <dl>
        <div><dt>stellar age</dt><dd>{formatStellarAge(stellarYears)}</dd></div>
        <div><dt>lifespan</dt><dd>{formatStellarAge(life)}</dd></div>
        <div><dt>star mass</dt><dd>{system.star.physics.mass.toFixed(2)} M☉</dd></div>
        <div><dt>surface</dt><dd>{Math.round(system.star.temperatureK).toLocaleString()} K</dd></div>
        <div><dt>luminosity</dt><dd>{system.star.luminosity.toFixed(2)} L☉</dd></div>
      </dl>
      <div className="worlds">
        {system.planets.map((p, i) => (
          <button
            className="world world-link"
            key={i}
            onClick={() => onSelectPlanet?.(i)}
            title="visit this world"
          >
            <span
              className="world-dot"
              style={{
                background: `rgb(${p.color.map((c) => Math.round(c * 255)).join(",")})`,
              }}
            />
            <span className="world-name">{TYPE_LABEL[p.type]}</span>
            <span className="world-meta">
              {p.orbitAU.toFixed(2)} AU
              {p.moons.length > 0 && ` · ${p.moons.length} moon${p.moons.length === 1 ? "" : "s"}`}
              {p.rings && " · rings"}
            </span>
          </button>
        ))}
        {system.belt && (
          <div className="world">
            <span className="world-dot belt-dot" />
            <span className="world-name">asteroid belt</span>
          </div>
        )}
      </div>
      <button className="pill ghost small" onClick={togglePlay}>
        {playing ? "◼ stop" : "▶ hear its origin"}
      </button>
      <div className="seed" title="universe seed">
        {system.seedHex.slice(0, 16)}…
      </div>
    </aside>
  );
}
