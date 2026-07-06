"use client";

/**
 * Navigation and search across the user's galaxy: filter systems by spectral
 * class, world types, or features ("ocean", "rings", "belt", "class b"),
 * jump to any system, or pull back to see the whole galaxy.
 */

import { useMemo, useState } from "react";
import type { Galaxy } from "@/lib/universe/galaxyGenerator";
import type { SolarSystem } from "@/lib/universe/systemGenerator";

export interface NavEntry {
  system: SolarSystem;
  createdAt: number;
}

const GALAXY_LABEL: Record<Galaxy["type"], string> = {
  spiral: "spiral galaxy",
  "barred-spiral": "barred spiral galaxy",
  elliptical: "elliptical galaxy",
  lenticular: "lenticular galaxy",
  irregular: "irregular galaxy",
};

function searchText(e: NavEntry): string {
  const s = e.system;
  return [
    `class ${s.star.spectralClass}`,
    ...s.planets.map((p) => p.type.replace("-", " ")),
    s.planets.some((p) => p.rings) ? "rings" : "",
    s.planets.some((p) => p.moons.length) ? "moons" : "",
    s.belt ? "belt asteroid" : "",
    new Date(e.createdAt).toLocaleDateString(),
  ]
    .join(" ")
    .toLowerCase();
}

export function Navigator({
  galaxy,
  entries,
  focusSeed,
  onSelect,
  onOverview,
}: {
  galaxy: Galaxy;
  entries: NavEntry[];
  focusSeed: string | null;
  onSelect: (seedHex: string) => void;
  onOverview: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return entries;
    return entries.filter((e) => searchText(e).includes(q));
  }, [entries, query]);

  return (
    <div className="nav">
      <button className="pill ghost nav-toggle" onClick={() => setOpen((o) => !o)}>
        {GALAXY_LABEL[galaxy.type]} · {galaxy.soundCount} sound{galaxy.soundCount === 1 ? "" : "s"}
      </button>
      {open && (
        <div className="nav-panel">
          <input
            className="nav-search"
            placeholder="search… (ocean, rings, class b)"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
          <div className="nav-list">
            {filtered.map((e, i) => (
              <button
                key={e.system.seedHex}
                className={`nav-item${e.system.seedHex === focusSeed ? " active" : ""}`}
                onClick={() => onSelect(e.system.seedHex)}
              >
                <span className="nav-item-title">
                  {i === 0 && !query ? "✶ " : ""}class {e.system.star.spectralClass} ·{" "}
                  {e.system.planets.length} worlds
                </span>
                <span className="nav-item-meta">
                  {new Date(e.createdAt).toLocaleDateString()}
                </span>
              </button>
            ))}
            {filtered.length === 0 && <div className="nav-empty">nothing in this region</div>}
          </div>
          <button className="pill ghost small" onClick={onOverview}>
            ✧ view whole galaxy
          </button>
        </div>
      )}
    </div>
  );
}
