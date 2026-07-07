"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import dynamic from "next/dynamic";
import { useSession } from "next-auth/react";
import { SoundDrop } from "@/components/SoundDrop";
import { SystemCard } from "@/components/SystemCard";
import { PlanetCard } from "@/components/PlanetCard";
import { Navigator } from "@/components/Navigator";
import { Discoveries } from "@/components/Discoveries";
import { AccountBadge } from "@/components/AccountBadge";
import { ClaimBanner } from "@/components/ClaimBanner";
import { generateSystem, type SolarSystem } from "@/lib/universe/systemGenerator";
import { galaxyFromRecords, systemPosition } from "@/lib/universe/galaxyGenerator";
import { loadRecords, getAudio, type SoundRecord } from "@/lib/store/persistence";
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

async function blobToBase64(blob: Blob): Promise<string> {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  let binary = "";
  for (let i = 0; i < bytes.length; i++) binary += String.fromCharCode(bytes[i]);
  return btoa(binary);
}

export default function Home() {
  const { data: authSession, status: authStatus } = useSession();
  const [localRecords, setLocalRecords] = useState<SoundRecord[]>([]);
  const [remoteRecords, setRemoteRecords] = useState<SoundRecord[] | null>(null);
  const [focusSeed, setFocusSeed] = useState<string | null>(null);
  const [overview, setOverview] = useState(false);
  const [live, setLive] = useState<LiveLevels | null>(null);
  const [warpKey, setWarpKey] = useState(0);
  const [selectedPlanet, setSelectedPlanet] = useState<PlanetSelection | null>(null);

  // Always read this browser's local data — it's both the anonymous source
  // of truth and how a signed-in visitor's pre-account sounds get noticed.
  useEffect(() => {
    setLocalRecords(loadRecords());
  }, []);

  // Signed-in visitors' canonical records live server-side.
  const refetchRemote = useCallback(async () => {
    const res = await fetch("/api/galaxy");
    const { records } = await res.json();
    setRemoteRecords(records);
  }, []);
  useEffect(() => {
    if (authStatus === "authenticated") refetchRemote();
    else setRemoteRecords(null);
  }, [authStatus, refetchRemote]);

  // Nothing disappears: local sounds not yet on the server stay visible and
  // claimable rather than vanishing the moment someone signs in.
  const unclaimed = useMemo(() => {
    if (authStatus !== "authenticated") return [];
    const known = new Set((remoteRecords ?? []).map((r) => r.seedHex));
    return localRecords.filter((r) => !known.has(r.seedHex));
  }, [authStatus, remoteRecords, localRecords]);

  const records = useMemo(() => {
    if (authStatus === "authenticated") return [...(remoteRecords ?? []), ...unclaimed];
    return localRecords; // anonymous: exactly today's behavior
  }, [authStatus, remoteRecords, unclaimed, localRecords]);

  // Fly to the most recent system once data settles, so returning visitors
  // arrive somewhere instead of at an empty origin.
  useEffect(() => {
    if (records.length > 0 && !focusSeed) setFocusSeed(records[records.length - 1].seedHex);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [records.length]);

  const handleImportLegacy = useCallback(async () => {
    const items = await Promise.all(
      unclaimed.map(async (r) => {
        const blob = await getAudio(r.seedHex);
        return {
          seedHex: r.seedHex,
          features: r.features,
          createdAt: r.createdAt,
          mimeType: r.mimeType,
          audioBase64: blob ? await blobToBase64(blob) : undefined,
        };
      })
    );
    await fetch("/api/sounds/import-legacy", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ items }),
    });
    await refetchRemote();
  }, [unclaimed, refetchRemote]);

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

  // The similarity layer: kinships and wormholes across all systems. Computed
  // locally (not from the server's cached copy) so filament/portal positions
  // always match the galaxy-assigned positions actually on screen.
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

  const handleBorn = useCallback(
    (_system: SolarSystem, record: SoundRecord) => {
      if (authSession?.user) {
        setRemoteRecords((prev) =>
          prev?.some((r) => r.seedHex === record.seedHex) ? prev : [...(prev ?? []), record]
        );
      } else {
        setLocalRecords((prev) =>
          prev.some((r) => r.seedHex === record.seedHex) ? prev : [...prev, record]
        );
      }
      setFocusSeed(record.seedHex);
      setOverview(false);
    },
    [authSession]
  );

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
      <div className="top-right-stack">
        <AccountBadge />
        <ClaimBanner
          count={authStatus === "authenticated" ? unclaimed.length : localRecords.length}
          signedIn={authStatus === "authenticated"}
          onImport={handleImportLegacy}
        />
        <Discoveries
          entries={entries.map((e) => ({ system: e.system, createdAt: e.record.createdAt }))}
          links={links}
          onSelect={handleSelect}
        />
      </div>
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
