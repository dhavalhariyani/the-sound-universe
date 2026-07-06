"use client";

/**
 * An expanding shell of ejected stellar material — planetary nebula or
 * supernova remnant. Radius and fade are driven purely by the evolution
 * state's progress, so the shell is exactly where its age says it should be.
 */

import { useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { childPrng } from "@/lib/universe/prng";
import type { NebulaShellState } from "@/lib/universe/evolution";

const COUNT = 1200;

export function NebulaShell({ shell, seedHex }: { shell: NebulaShellState; seedHex: string }) {
  const points = useRef<THREE.Points>(null);
  const material = useRef<THREE.PointsMaterial>(null);

  // Unit directions with slight radial scatter — fixed per system.
  const { dirs, scatter } = useMemo(() => {
    const rng = childPrng(seedHex, "shell");
    const dirs = new Float32Array(COUNT * 3);
    const scatter = new Float32Array(COUNT);
    for (let i = 0; i < COUNT; i++) {
      const theta = rng() * Math.PI * 2;
      const phi = Math.acos(2 * rng() - 1);
      dirs[i * 3] = Math.sin(phi) * Math.cos(theta);
      dirs[i * 3 + 1] = Math.cos(phi);
      dirs[i * 3 + 2] = Math.sin(phi) * Math.sin(theta);
      scatter[i] = 0.8 + rng() * 0.4;
    }
    return { dirs, scatter };
  }, [seedHex]);

  const positions = useMemo(() => new Float32Array(COUNT * 3), []);
  const color = useMemo(() => new THREE.Color(...shell.color), [shell.color]);

  useFrame(() => {
    // Decelerating expansion: fast ejection, then coasting into the void.
    const r = shell.maxRadius * (1 - Math.pow(1 - shell.progress, 2.2));
    for (let i = 0; i < COUNT; i++) {
      const rr = r * scatter[i];
      positions[i * 3] = dirs[i * 3] * rr;
      positions[i * 3 + 1] = dirs[i * 3 + 1] * rr;
      positions[i * 3 + 2] = dirs[i * 3 + 2] * rr;
    }
    if (points.current) {
      const attr = points.current.geometry.getAttribute("position") as THREE.BufferAttribute;
      attr.needsUpdate = true;
    }
    if (material.current) {
      material.current.opacity = 0.85 * Math.pow(1 - shell.progress, 1.4);
    }
  });

  return (
    <points ref={points}>
      <bufferGeometry>
        <bufferAttribute attach="attributes-position" args={[positions, 3]} />
      </bufferGeometry>
      <pointsMaterial
        ref={material}
        color={color}
        size={2.2}
        sizeAttenuation={false}
        transparent
        depthWrite={false}
        blending={THREE.AdditiveBlending}
      />
    </points>
  );
}
