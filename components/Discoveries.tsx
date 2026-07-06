"use client";

/**
 * The discovery system: the universe continuously finds hidden structure —
 * wormholes, kinships, stellar deaths, rare phenomena — and surfaces it here.
 * Clicking a discovery travels to it.
 */

import { useMemo, useState } from "react";
import type { SolarSystem } from "@/lib/universe/systemGenerator";
import type { Link } from "@/lib/universe/similarity";
import {
  evolveStar,
  pulsarProfile,
  YEARS_PER_SECOND,
} from "@/lib/universe/evolution";

export interface DiscoveryEntry {
  system: SolarSystem;
  createdAt: number;
}

interface Discovery {
  icon: string;
  title: string;
  detail: string;
  seedHex: string;
}

const short = (seed: string) => seed.slice(0, 6);

export function Discoveries({
  entries,
  links,
  onSelect,
}: {
  entries: DiscoveryEntry[];
  links: Link[];
  onSelect: (seedHex: string) => void;
}) {
  const [open, setOpen] = useState(false);

  const discoveries = useMemo(() => {
    const found: Discovery[] = [];
    const now = Date.now();

    for (const link of links.filter((l) => l.wormhole)) {
      found.push({
        icon: "◉",
        title: "wormhole",
        detail: `${short(link.a.seedHex)} ⇄ ${short(link.b.seedHex)}`,
        seedHex: link.a.seedHex,
      });
    }

    for (const { system, createdAt } of entries) {
      const age = ((now - createdAt) / 1000) * YEARS_PER_SECOND;
      const evolved = evolveStar(system.star, age);
      if (evolved.stage === "black-hole") {
        found.push({
          icon: "●",
          title: "black hole",
          detail: `${system.star.physics.mass.toFixed(1)} M☉ collapsed`,
          seedHex: system.seedHex,
        });
      } else if (evolved.stage === "neutron-star") {
        const pulsar = pulsarProfile(system.seedHex);
        found.push(
          pulsar.isPulsar
            ? { icon: "✦", title: "pulsar", detail: `beams every ${pulsar.periodS.toFixed(1)} s`, seedHex: system.seedHex }
            : { icon: "•", title: "neutron star", detail: "silent remnant", seedHex: system.seedHex }
        );
      } else if (evolved.stage === "supernova") {
        found.push({
          icon: "✺",
          title: "supernova in progress",
          detail: "visible across the universe",
          seedHex: system.seedHex,
        });
      }
    }

    for (const link of links.filter((l) => !l.wormhole && l.similarity >= 0.88)) {
      found.push({
        icon: "∿",
        title: "sound twins",
        detail: `${short(link.a.seedHex)} ~ ${short(link.b.seedHex)} · ${(link.similarity * 100).toFixed(1)}%`,
        seedHex: link.b.seedHex,
      });
    }

    return found;
  }, [entries, links]);

  if (discoveries.length === 0) return null;

  return (
    <div className="discoveries">
      <button className="pill ghost nav-toggle" onClick={() => setOpen((o) => !o)}>
        ✧ discoveries · {discoveries.length}
      </button>
      {open && (
        <div className="nav-panel">
          <div className="nav-list">
            {discoveries.map((d, i) => (
              <button key={i} className="nav-item" onClick={() => onSelect(d.seedHex)}>
                <span className="nav-item-title">
                  {d.icon} {d.title}
                </span>
                <span className="nav-item-meta">{d.detail}</span>
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
