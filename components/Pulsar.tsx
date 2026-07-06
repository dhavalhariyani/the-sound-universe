"use client";

/**
 * A pulsar: neutron-star remnant whose offset magnetic axis sweeps two
 * lighthouse beams through space. Brightness pulses as a beam crosses the
 * viewer's line of sight.
 */

import { useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import type { PulsarProfile } from "@/lib/universe/evolution";

const BEAM_LENGTH = 9;

export function Pulsar({ profile }: { profile: PulsarProfile }) {
  const spinGroup = useRef<THREE.Group>(null);
  const light = useRef<THREE.PointLight>(null);
  const coreMat = useRef<THREE.MeshBasicMaterial>(null);

  const beamMaterial = useMemo(
    () =>
      new THREE.MeshBasicMaterial({
        color: new THREE.Color(0.6, 0.85, 2.2),
        transparent: true,
        opacity: 0.4,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        toneMapped: false,
      }),
    []
  );

  useFrame((state) => {
    const t = state.clock.elapsedTime;
    const phase = (t / profile.periodS) * Math.PI * 2;
    if (spinGroup.current) spinGroup.current.rotation.y = phase;
    // Pulse as the beam sweeps past the camera's general direction.
    const pulse = Math.pow(Math.max(0, Math.cos(phase)), 8);
    if (light.current) light.current.intensity = 6 + pulse * 90;
    if (coreMat.current) {
      coreMat.current.color.setRGB(1.2 + pulse * 2.5, 1.3 + pulse * 2.5, 1.8 + pulse * 3);
    }
  });

  return (
    <group>
      {/* The spinning body: core + two beams along the tilted magnetic axis. */}
      <group ref={spinGroup}>
        <group rotation={[profile.tilt, 0, 0]}>
          <mesh>
            <sphereGeometry args={[0.12, 24, 24]} />
            <meshBasicMaterial ref={coreMat} toneMapped={false} />
          </mesh>
          {[1, -1].map((dir) => (
            <mesh
              key={dir}
              position={[0, (dir * BEAM_LENGTH) / 2, 0]}
              rotation={[dir === 1 ? Math.PI : 0, 0, 0]} // apex sits at the star, beam flares outward
              material={beamMaterial}
            >
              {/* Cone flaring outward from the pole. */}
              <coneGeometry args={[0.9, BEAM_LENGTH, 20, 1, true]} />
            </mesh>
          ))}
        </group>
      </group>
      <pointLight ref={light} color="#bcd4ff" distance={50} decay={1.6} />
    </group>
  );
}
