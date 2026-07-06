"use client";

/**
 * A full solar system: star at origin, planets on analytic Kepler-style
 * orbits, faint orbit lines, and an asteroid-belt point cloud. `epoch` is the
 * system's age in seconds at page load — orbits pick up exactly where physics
 * says they should be, so the universe keeps moving while nobody watches.
 */

import { useMemo, useRef, useState } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { sfc32, splitmix32 } from "@/lib/universe/prng";
import type { SolarSystem as SystemData } from "@/lib/universe/systemGenerator";
import {
  evolveStar,
  pulsarProfile,
  YEARS_PER_SECOND,
  type EvolvedStar,
} from "@/lib/universe/evolution";
import { Star } from "./Star";
import { Planet } from "./Planet";
import { BlackHole } from "./BlackHole";
import { NebulaShell } from "./NebulaShell";
import { Pulsar } from "./Pulsar";

function OrbitLine({ radius, inclination }: { radius: number; inclination: number }) {
  const geometry = useMemo(() => {
    const pts: THREE.Vector3[] = [];
    for (let i = 0; i <= 128; i++) {
      const a = (i / 128) * Math.PI * 2;
      pts.push(
        new THREE.Vector3(
          Math.cos(a) * radius,
          Math.sin(a) * radius * Math.sin(inclination),
          Math.sin(a) * radius
        )
      );
    }
    return new THREE.BufferGeometry().setFromPoints(pts);
  }, [radius, inclination]);

  return (
    <primitive
      object={
        new THREE.Line(
          geometry,
          new THREE.LineBasicMaterial({ color: "#4a5a9a", transparent: true, opacity: 0.18 })
        )
      }
    />
  );
}

function Belt({ inner, outer, count, seed }: { inner: number; outer: number; count: number; seed: number }) {
  const positions = useMemo(() => {
    const mix = splitmix32(seed);
    const rng = sfc32(mix(), mix(), mix(), mix());
    const pos = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      const a = rng() * Math.PI * 2;
      const r = inner + rng() * (outer - inner);
      pos[i * 3] = Math.cos(a) * r;
      pos[i * 3 + 1] = (rng() - 0.5) * 0.15;
      pos[i * 3 + 2] = Math.sin(a) * r;
    }
    return pos;
  }, [inner, outer, count, seed]);

  return (
    <points>
      <bufferGeometry>
        <bufferAttribute attach="attributes-position" args={[positions, 3]} />
      </bufferGeometry>
      <pointsMaterial color="#9a917f" size={1.4} sizeAttenuation={false} transparent opacity={0.55} depthWrite={false} />
    </points>
  );
}

export function SolarSystem({ system, epoch }: { system: SystemData; epoch: number }) {
  // Evolve the star from its age; re-evaluate twice a second so slow stages
  // are cheap but supernova flashes still animate.
  const [evolved, setEvolved] = useState<EvolvedStar>(() =>
    evolveStar(system.star, epoch * YEARS_PER_SECOND)
  );
  const lastEval = useRef(0);
  useFrame((state) => {
    if (state.clock.elapsedTime - lastEval.current < 0.5) return;
    lastEval.current = state.clock.elapsedTime;
    setEvolved(evolveStar(system.star, (epoch + state.clock.elapsedTime) * YEARS_PER_SECOND));
  });

  return (
    <group position={system.position}>
      {/* Star renders at the group origin; its own position is the system's. */}
      {evolved.stage === "black-hole" ? (
        <BlackHole massSolar={system.star.physics.mass} />
      ) : evolved.stage === "neutron-star" && pulsarProfile(system.seedHex).isPulsar ? (
        <Pulsar profile={pulsarProfile(system.seedHex)} />
      ) : (
        <Star star={{ ...system.star, position: [0, 0, 0] }} evolved={evolved} />
      )}
      {evolved.shell && <NebulaShell shell={evolved.shell} seedHex={system.seedHex} />}
      {system.planets.map((p, i) => (
        <OrbitLine key={`o${i}`} radius={p.orbitWorld} inclination={p.inclination} />
      ))}
      {system.planets.map((p, i) => (
        <Planet key={i} planet={p} epoch={epoch} />
      ))}
      {system.belt && (
        <Belt
          inner={system.belt.innerWorld}
          outer={system.belt.outerWorld}
          count={system.belt.count}
          seed={system.belt.seed}
        />
      )}
    </group>
  );
}
