"use client";

/**
 * The forge: while a live sound plays, creation happens in real time.
 * The molecular cloud swirls and collapses; once enough matter gathers the
 * protostar ignites; keep going and worlds condense out of the disk one by
 * one, settling into orbits. Loudness feeds accretion, pitch colors the core,
 * noisiness stirs turbulence. Presentation only — the permanent system is
 * generated deterministically from the recording afterward.
 */

import { useMemo, useRef, useState } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { sfc32 } from "@/lib/universe/prng";
import { blackbodyRGB } from "@/lib/universe/starGenerator";
import {
  condensedWorlds,
  IGNITION_MATTER,
  MAX_LIVE_WORLDS,
  type LiveLevels,
} from "@/lib/audio/live";

const COUNT = 3000;
const CLOUD_R = 14;

interface LiveWorld {
  orbit: number;
  radius: number;
  color: THREE.Color;
  angle: number;
  speed: number;
  /** 0→1 condensation scale-in. */
  growth: number;
}

export function LiveForge({
  levels,
  position,
}: {
  levels: LiveLevels;
  position: [number, number, number];
}) {
  const points = useRef<THREE.Points>(null);
  const core = useRef<THREE.Mesh>(null);
  const coreMat = useRef<THREE.MeshBasicMaterial>(null);
  const light = useRef<THREE.PointLight>(null);
  const worldsGroup = useRef<THREE.Group>(null);
  const ringsGroup = useRef<THREE.Group>(null);
  const ignitionFlash = useRef(0);
  const worldsRef = useRef<LiveWorld[]>([]);
  const lastSpawnAt = useRef(-10);
  const [worldCount, setWorldCount] = useState(0);

  // Cloud particles in cylindrical coordinates. Fixed seed: the cloud's shape
  // is the same for everyone — the sound only drives its motion. The same
  // stream also decides where each condensing world settles.
  const { cloud, worldRng } = useMemo(() => {
    const rng = sfc32(0xf0a6e, 0x51a2, 0xc10d, 0x0b1e);
    const radius = new Float32Array(COUNT);
    const angle = new Float32Array(COUNT);
    const height = new Float32Array(COUNT);
    const speed = new Float32Array(COUNT);
    for (let i = 0; i < COUNT; i++) {
      radius[i] = 1.5 + Math.pow(rng(), 0.6) * CLOUD_R;
      angle[i] = rng() * Math.PI * 2;
      height[i] = (rng() - 0.5) * 5;
      speed[i] = 0.5 + rng();
    }
    return { cloud: { radius, angle, height, speed }, worldRng: rng };
  }, []);

  const positions = useMemo(() => new Float32Array(COUNT * 3), []);
  const color = useMemo(() => new THREE.Color(1, 0.7, 0.4), []);

  useFrame((state, delta) => {
    const { level, noisiness, cumulative, onset, pitchHz } = levels;
    const t = state.clock.elapsedTime;
    const ignited = cumulative >= IGNITION_MATTER;
    const coreRadius = Math.min(2.4, 0.25 + Math.sqrt(cumulative) * 0.28);

    // Melody position: where in the pitch range the sound currently sits.
    // Low notes live near the star, high notes far out — a sung melody
    // literally paints the system's layout.
    const pitchT = pitchHz > 0
      ? Math.min(1, Math.max(0, Math.log2(pitchHz / 80) / Math.log2(2500 / 80)))
      : 0.4;

    // --- creation events ---
    const spawn = (strength: number) => {
      const [r, g, b] = blackbodyRGB(2200 + pitchT * 10000);
      worldsRef.current.push({
        orbit: 3.2 + pitchT * 9 + worldRng() * 0.7,
        radius: 0.1 + strength * 0.2 + worldRng() * 0.06,
        color: new THREE.Color(r, g, b).multiplyScalar(0.85),
        angle: worldRng() * Math.PI * 2,
        speed: 1.6 / Math.pow(1 + pitchT * 2.2, 1.5),
        growth: 0,
      });
      lastSpawnAt.current = t;
      ignitionFlash.current = Math.max(ignitionFlash.current, 0.4 + strength * 0.4);
      setWorldCount(worldsRef.current.length);
    };

    const canSpawn = ignited && worldsRef.current.length < MAX_LIVE_WORLDS;
    // Musical events drive creation: a strong onset (beat, drum hit, note
    // attack) condenses a world at the current melody's orbit.
    if (canSpawn && onset > 0.45 && t - lastSpawnAt.current > 0.9) {
      spawn(onset);
    }
    // Fallback for beatless drones: steady matter still condenses slowly.
    if (canSpawn && worldsRef.current.length < condensedWorlds(cumulative)) {
      spawn(0.45);
    }
    if (ignited && ignitionFlash.current === 0 && cumulative < IGNITION_MATTER + 0.25) {
      ignitionFlash.current = 1; // first light
    }
    ignitionFlash.current = Math.max(0, ignitionFlash.current - delta * 0.8);

    // --- cloud dynamics ---
    // Tonal, ordered sound herds the cloud into two spiral arms; noise
    // scatters it. Each song sculpts its own cloud.
    const coherence = Math.max(0, 1 - noisiness * 2.5) * (ignited ? 1 : 0.3);
    for (let i = 0; i < COUNT; i++) {
      cloud.angle[i] += delta * cloud.speed[i] * (0.15 + level * 1.6) * (8 / (1 + cloud.radius[i]));
      cloud.radius[i] -= delta * level * 0.9 * cloud.speed[i];
      cloud.height[i] += (Math.sin(cloud.angle[i] * 3 + i) * noisiness - cloud.height[i] * 0.1) * delta * 2;
      if (coherence > 0.05) {
        // Pull toward the nearest branch of a two-armed log spiral.
        const target = Math.log(Math.max(1, cloud.radius[i]) / 1.2) / 0.3 + (i % 2) * Math.PI;
        let diff = (target - cloud.angle[i]) % (Math.PI * 2);
        if (diff > Math.PI) diff -= Math.PI * 2;
        if (diff < -Math.PI) diff += Math.PI * 2;
        cloud.angle[i] += diff * coherence * delta * 1.4;
      }
      if (cloud.radius[i] < coreRadius) {
        cloud.radius[i] = CLOUD_R * (0.85 + 0.3 * ((i % 97) / 97));
      }
      positions[i * 3] = Math.cos(cloud.angle[i]) * cloud.radius[i];
      positions[i * 3 + 1] = cloud.height[i];
      positions[i * 3 + 2] = Math.sin(cloud.angle[i]) * cloud.radius[i];
    }
    if (points.current) {
      (points.current.geometry.getAttribute("position") as THREE.BufferAttribute).needsUpdate = true;
    }

    // --- worlds orbit and grow in ---
    worldsRef.current.forEach((w, i) => {
      w.growth = Math.min(1, w.growth + delta * 1.2);
      w.angle += delta * w.speed * (0.6 + level * 0.8);
      const mesh = worldsGroup.current?.children[i] as THREE.Mesh | undefined;
      if (mesh) {
        mesh.position.set(Math.cos(w.angle) * w.orbit, 0, Math.sin(w.angle) * w.orbit);
        // Ease-out pop as the world condenses.
        const s = w.radius * (1 - Math.pow(1 - w.growth, 3));
        mesh.scale.setScalar(Math.max(0.001, s));
      }
      const ring = ringsGroup.current?.children[i] as THREE.Mesh | undefined;
      if (ring) {
        (ring.material as THREE.MeshBasicMaterial).opacity = 0.16 * w.growth;
      }
    });

    // --- core: pre-ignition ember vs burning star, following the melody ---
    const [r, g, b] = blackbodyRGB(2500 + pitchT * 12000);
    color.setRGB(r, g, b);
    if (!ignited) color.multiplyScalar(0.35).offsetHSL(0, 0.05, -0.05); // dull ember
    if (core.current) {
      core.current.scale.setScalar(coreRadius * (1 + level * 0.15)); // breathes with the sound
    }
    if (coreMat.current) {
      const flash = 1 + ignitionFlash.current * 4;
      coreMat.current.color.copy(color).multiplyScalar((ignited ? 1.6 : 0.7) * flash + level * 1.5);
    }
    if (light.current) {
      light.current.color.copy(color);
      light.current.intensity =
        (ignited ? 6 : 1.5) + cumulative * 2 + level * 20 + ignitionFlash.current * 120;
    }
  });

  return (
    <group position={position}>
      <points ref={points}>
        <bufferGeometry>
          <bufferAttribute attach="attributes-position" args={[positions, 3]} />
        </bufferGeometry>
        <pointsMaterial
          color="#c9b7ff"
          size={1.8}
          sizeAttenuation={false}
          transparent
          opacity={0.75}
          depthWrite={false}
          blending={THREE.AdditiveBlending}
        />
      </points>
      <mesh ref={core}>
        <sphereGeometry args={[1, 48, 48]} />
        <meshBasicMaterial ref={coreMat} toneMapped={false} />
      </mesh>
      <group ref={worldsGroup}>
        {worldsRef.current.slice(0, worldCount).map((w, i) => (
          <mesh key={i}>
            <sphereGeometry args={[1, 24, 24]} />
            <meshStandardMaterial color={w.color} roughness={0.75} />
          </mesh>
        ))}
      </group>
      <group ref={ringsGroup}>
        {worldsRef.current.slice(0, worldCount).map((w, i) => (
          <mesh key={`ring${i}`} rotation={[Math.PI / 2, 0, 0]}>
            <ringGeometry args={[w.orbit - 0.02, w.orbit + 0.02, 96]} />
            <meshBasicMaterial
              color="#7f95ff"
              transparent
              opacity={0}
              side={THREE.DoubleSide}
              depthWrite={false}
              blending={THREE.AdditiveBlending}
            />
          </mesh>
        ))}
      </group>
      <pointLight ref={light} distance={70} decay={1.6} />
    </group>
  );
}
