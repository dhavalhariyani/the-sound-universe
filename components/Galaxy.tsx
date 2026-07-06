"use client";

/**
 * The user's galaxy: a deterministic point-cloud of ambient suns shaped by
 * the galaxy's morphology, slowly rotating as one body.
 */

import { useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import type { Galaxy as GalaxyData } from "@/lib/universe/galaxyGenerator";
import { generateField } from "@/lib/universe/galaxyGenerator";

export function Galaxy({ galaxy }: { galaxy: GalaxyData }) {
  const group = useRef<THREE.Group>(null);
  const field = useMemo(() => generateField(galaxy), [galaxy]);

  useFrame((_, delta) => {
    // Whole-body rotation — slow enough that systems stay visually anchored
    // to their arms within a session, but the galaxy is never truly still.
    if (group.current) group.current.rotation.y += delta * 0.0008;
  });

  return (
    <group ref={group}>
      <points>
        <bufferGeometry>
          <bufferAttribute attach="attributes-position" args={[field.positions, 3]} />
          <bufferAttribute attach="attributes-color" args={[field.colors, 3]} />
        </bufferGeometry>
        <pointsMaterial
          vertexColors
          size={1.1}
          sizeAttenuation={false}
          transparent
          opacity={0.55}
          depthWrite={false}
          blending={THREE.AdditiveBlending}
        />
      </points>
    </group>
  );
}
