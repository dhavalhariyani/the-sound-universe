"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import dynamic from "next/dynamic";
import { SoundDrop } from "@/components/SoundDrop";
import { SystemCard } from "@/components/SystemCard";
import { PlanetCard } from "@/components/PlanetCard";
import { Navigator } from "@/components/Navigator";
import { Discoveries } from "@/components/Discoveries";
import { generateSystem, type SolarSystem } from "@/lib/universe/systemGenerator";
import { galaxyFromRecords, systemPosition } from "@/lib/universe/galaxyGenerator";
import { loadRecords, type SoundRecord } from "@/lib/store/persistence";
import { computeLinks } from "@/lib/universe/similarity";
import type { LiveLevels } from "@/lib/audio/live";
import type { PlanetSelection, UniverseSystem } from "@/components/Universe";

const Universe = dynamic(
  () => import("@/components/Universe").then((m) => m.Universe),
  { ssr: false }
);

interface Entry extends UniverseSystem {
  record: SoundRecord;
}

export default function Home() {
  const [records, setRecords] = useState<SoundRecord[]>([]);
  const [focusSeed, setFocusSeed] = useState<string | null>(null);
  const [overview, setOverview] = useState(false);
  const [live, setLive] = useState<LiveLevels | null>(null);
  const [warpKey, setWarpKey] = useState(0);
  const [selectedPlanet, setSelectedPlanet] = useState<PlanetSelection | null>(null);

  // Rebuild everything from persisted records — the universe never forgets.
  useEffect(() => {
    const loaded = loadRecords();
    setRecords(loaded);
    // Fly to the most recent system so returning visitors arrive somewhere.
    if (loaded.length > 0) setFocusSeed(loaded[loaded.length - 1].seedHex);
  }, []);

  // The galaxy's shape is an aggregate of every contribution, and each system
  // lives at a deterministic slot inside that structure.
  const { galaxy, entries } = useMemo(() => {
    const galaxy = galaxyFromRecords(records);
    const now = Date.now();
    const entries: Entry[] = records.map((record, i) => {
      const system = generateSystem(record.features, record.seedHex);
      if (galaxy) system.position = systemPosition(galaxy, i, record.seedHex);
      return { record, system, epoch: (now - record.createdAt) / 1000 };
    });
    return { galaxy, entries };
  }, [records]);

  // The similarity layer: kinships and wormholes across all systems.
  const links = useMemo(
    () =>
      computeLinks(
        entries.map((e) => ({
          seedHex: e.system.seedHex,
          features: e.record.features,
          position: e.system.position,
        }))
      ),
    [entries]
  );

  const handleWarp = useCallback((seedHex: string) => {
    setFocusSeed(seedHex);
    setOverview(false);
    setSelectedPlanet(null);
    setWarpKey((k) => k + 1); // instant travel, not a lerp
  }, []);

  const handleSelectPlanet = useCallback((seedHex: string, index: number) => {
    setFocusSeed(seedHex);
    setOverview(false);
    setSelectedPlanet({ seedHex, index });
  }, []);

  const handleBorn = useCallback((_system: SolarSystem, record: SoundRecord) => {
    setRecords((prev) =>
      prev.some((r) => r.seedHex === record.seedHex) ? prev : [...prev, record]
    );
    setFocusSeed(record.seedHex);
    setOverview(false);
  }, []);

  const handleSelect = useCallback((seedHex: string) => {
    setFocusSeed(seedHex);
    setOverview(false);
    setSelectedPlanet(null);
  }, []);

  const focused = entries.find((e) => e.record.seedHex === focusSeed);

  return (
    <main>
      <Universe
        systems={entries}
        galaxy={galaxy}
        focusSeed={overview ? null : focusSeed}
        overview={overview}
        live={live}
        links={links}
        warpKey={warpKey}
        selectedPlanet={selectedPlanet}
        onSelect={handleSelect}
        onSelectPlanet={handleSelectPlanet}
        onWarp={handleWarp}
      />
      <SoundDrop onBorn={handleBorn} onLive={setLive} />
      <Discoveries
        entries={entries.map((e) => ({ system: e.system, createdAt: e.record.createdAt }))}
        links={links}
        onSelect={handleSelect}
      />
      {galaxy && (
        <Navigator
          galaxy={galaxy}
          entries={entries.map((e) => ({ system: e.system, createdAt: e.record.createdAt }))}
          focusSeed={focusSeed}
          onSelect={handleSelect}
          onOverview={() => {
            setOverview(true);
            setFocusSeed(null);
          }}
        />
      )}
      {focused && !overview && !live && selectedPlanet && (
        <PlanetCard
          planet={focused.system.planets[selectedPlanet.index]}
          system={focused.system}
          onBack={() => setSelectedPlanet(null)}
        />
      )}
      {focused && !overview && !live && !selectedPlanet && (
        <SystemCard
          system={focused.system}
          bornAt={focused.record.createdAt}
          onSelectPlanet={(i) => handleSelectPlanet(focused.record.seedHex, i)}
          onClose={() => setFocusSeed(null)}
        />
      )}
    </main>
  );
}
