"use client";

/**
 * The universe canvas: deterministic background starfield, slow idle camera
 * drift, bloom, and every solar system born so far. Clicking a system's star
 * travels the camera to it.
 */

import { useEffect, useMemo, useRef } from "react";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { OrbitControls } from "@react-three/drei";
import { Bloom, EffectComposer } from "@react-three/postprocessing";
import * as THREE from "three";
import type { OrbitControls as OrbitControlsImpl } from "three-stdlib";
import { sfc32 } from "@/lib/universe/prng";
import type { SolarSystem as SystemData } from "@/lib/universe/systemGenerator";
import { planetPositionAt } from "@/lib/universe/systemGenerator";
import type { Galaxy as GalaxyData } from "@/lib/universe/galaxyGenerator";
import type { LiveLevels } from "@/lib/audio/live";
import type { Link } from "@/lib/universe/similarity";
import { SolarSystem } from "./SolarSystem";
import { Galaxy } from "./Galaxy";
import { LiveForge } from "./LiveForge";
import { CosmicWeb } from "./CosmicWeb";
import { DistantGalaxies } from "./DistantGalaxies";

/** Where new matter condenses during a live session: above the galactic core. */
export const FORGE_POSITION: [number, number, number] = [0, 55, 0];

export interface UniverseSystem {
  system: SystemData;
  /** Age of the system in seconds at page load. */
  epoch: number;
}

export interface PlanetSelection {
  seedHex: string;
  index: number;
}

/** Fixed-seed distant starfield — the cosmic background, same for everyone. */
function Background() {
  const { positions, colors } = useMemo(() => {
    const rng = sfc32(0x5eed, 0xcafe, 0xbeef, 0xf00d);
    const n = 6000;
    const positions = new Float32Array(n * 3);
    const colors = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      // Uniform on a thick shell so stars surround the camera at every zoom.
      const r = 900 + rng() * 900;
      const theta = rng() * Math.PI * 2;
      const phi = Math.acos(2 * rng() - 1);
      positions[i * 3] = r * Math.sin(phi) * Math.cos(theta);
      positions[i * 3 + 1] = r * Math.cos(phi);
      positions[i * 3 + 2] = r * Math.sin(phi) * Math.sin(theta);
      const warm = rng();
      colors[i * 3] = 0.7 + warm * 0.3;
      colors[i * 3 + 1] = 0.75 + rng() * 0.2;
      colors[i * 3 + 2] = 0.85 + (1 - warm) * 0.15;
    }
    return { positions, colors };
  }, []);

  return (
    <points>
      <bufferGeometry>
        <bufferAttribute attach="attributes-position" args={[positions, 3]} />
        <bufferAttribute attach="attributes-color" args={[colors, 3]} />
      </bufferGeometry>
      <pointsMaterial
        vertexColors
        size={1.6}
        sizeAttenuation={false}
        transparent
        opacity={0.85}
        depthWrite={false}
        blending={THREE.AdditiveBlending}
      />
    </points>
  );
}

/**
 * Camera rig: slow cinematic drift while idle, smooth travel when a system
 * is selected, orbit controls always live.
 */
function CameraRig({
  focus,
  focusFn,
  approach,
  overview,
  overviewDistance,
  warpKey,
}: {
  focus: [number, number, number] | null;
  /** Dynamic focus (e.g. a planet moving on its orbit), evaluated per frame. */
  focusFn: ((elapsed: number) => [number, number, number]) | null;
  /** Viewing distance to settle at when traveling to the focus. */
  approach: number;
  overview: boolean;
  overviewDistance: number;
  warpKey: number;
}) {
  const controls = useRef<OrbitControlsImpl>(null);
  const idleTime = useRef(0);
  const target = useRef(new THREE.Vector3());
  const { camera } = useThree();

  // Wormhole travel is instant: snap camera to the destination.
  useEffect(() => {
    if (warpKey === 0 || !focus || !controls.current) return;
    const dest = new THREE.Vector3(...focus);
    controls.current.target.copy(dest);
    camera.position.copy(dest.clone().add(new THREE.Vector3(6, 4, 16)));
  }, [warpKey]); // eslint-disable-line react-hooks/exhaustive-deps

  useFrame((state, delta) => {
    const c = controls.current;
    if (!c) return;
    idleTime.current += delta;
    const focusNow = focusFn ? focusFn(state.clock.elapsedTime) : focus;

    if (overview) {
      const lerp = 1 - Math.pow(0.001, delta);
      c.target.lerp(target.current.set(0, 0, 0), lerp);
      const dist = camera.position.distanceTo(c.target);
      if (Math.abs(dist - overviewDistance) > 5) {
        const dir = camera.position.clone().sub(c.target).normalize();
        dir.y = Math.max(dir.y, 0.45); // approach from above the disk
        dir.normalize();
        camera.position.lerp(c.target.clone().add(dir.multiplyScalar(overviewDistance)), lerp * 0.7);
      }
    } else if (focusNow) {
      target.current.set(...focusNow);
      const lerp = 1 - Math.pow(0.001, delta); // frame-rate independent ease
      c.target.lerp(target.current, lerp);
      // Keep a respectful viewing distance while traveling.
      const dist = camera.position.distanceTo(c.target);
      if (dist > approach * 1.2) {
        const dir = camera.position.clone().sub(c.target).normalize();
        camera.position.lerp(c.target.clone().add(dir.multiplyScalar(approach)), lerp * 0.8);
      }
    } else if (idleTime.current > 2) {
      const drift = Math.min(1, (idleTime.current - 2) / 6) * delta;
      c.setAzimuthalAngle(c.getAzimuthalAngle() + drift * 0.05);
    }
  });

  return (
    <OrbitControls
      ref={controls}
      enableDamping
      dampingFactor={0.04}
      rotateSpeed={0.4}
      minDistance={0.4}
      maxDistance={1200}
      onStart={() => (idleTime.current = 0)}
    />
  );
}

export function Universe({
  systems,
  galaxy,
  focusSeed,
  overview,
  live,
  links,
  warpKey,
  selectedPlanet,
  onSelect,
  onSelectPlanet,
  onWarp,
}: {
  systems: UniverseSystem[];
  galaxy: GalaxyData | null;
  focusSeed: string | null;
  overview: boolean;
  live: LiveLevels | null;
  links: Link[];
  warpKey: number;
  selectedPlanet: PlanetSelection | null;
  onSelect: (seedHex: string) => void;
  onSelectPlanet: (seedHex: string, index: number) => void;
  onWarp: (seedHex: string) => void;
}) {
  const focus = useMemo(() => {
    if (live) return FORGE_POSITION;
    const hit = systems.find((s) => s.system.seedHex === focusSeed);
    return hit ? hit.system.position : null;
  }, [systems, focusSeed, live]);

  // A selected planet is a moving target: track it along its analytic orbit.
  const focusFn = useMemo(() => {
    if (live || !selectedPlanet) return null;
    const hit = systems.find((s) => s.system.seedHex === selectedPlanet.seedHex);
    const planet = hit?.system.planets[selectedPlanet.index];
    if (!hit || !planet) return null;
    const [sx, sy, sz] = hit.system.position;
    return (elapsed: number): [number, number, number] => {
      const [px, py, pz] = planetPositionAt(planet, hit.epoch + elapsed);
      return [sx + px, sy + py, sz + pz];
    };
  }, [systems, selectedPlanet, live]);

  return (
    <Canvas
      camera={{ position: [0, 4, 18], fov: 55, near: 0.1, far: 6000 }}
      gl={{ antialias: true }}
      style={{ position: "fixed", inset: 0, background: "#02020a" }}
    >
      <color attach="background" args={["#02020a"]} />
      <fog attach="fog" args={["#02020a", 700, 2400]} />
      <ambientLight intensity={0.04} />
      <Background />
      <DistantGalaxies />
      {galaxy && <Galaxy galaxy={galaxy} />}
      <CosmicWeb links={links} onWarp={onWarp} />
      {live && <LiveForge levels={live} position={FORGE_POSITION} />}
      {systems.map(({ system, epoch }) => (
        <group
          key={system.seedHex}
          onClick={(e) => {
            e.stopPropagation();
            onSelect(system.seedHex);
          }}
          onPointerOver={() => (document.body.style.cursor = "pointer")}
          onPointerOut={() => (document.body.style.cursor = "auto")}
        >
          <SolarSystem
            system={system}
            epoch={epoch}
            onSelectPlanet={(i) => onSelectPlanet(system.seedHex, i)}
          />
        </group>
      ))}
      <CameraRig
        focus={focus}
        focusFn={focusFn}
        approach={focusFn ? 2.2 : 22}
        overview={overview && !live}
        overviewDistance={(galaxy?.radius ?? 260) * 1.8}
        warpKey={warpKey}
      />
      <EffectComposer>
        <Bloom intensity={1.1} luminanceThreshold={0.35} luminanceSmoothing={0.7} mipmapBlur />
      </EffectComposer>
    </Canvas>
  );
}
