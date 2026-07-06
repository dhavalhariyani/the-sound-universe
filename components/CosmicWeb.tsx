"use client";

/**
 * The cosmic web: glowing filaments between kindred systems, and wormhole
 * portals where two fingerprints are nearly identical. Clicking a portal
 * warps instantly to the twin system.
 */

import { useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import type { Link } from "@/lib/universe/similarity";

function Filament({ link }: { link: Link }) {
  const line = useMemo(() => {
    const a = new THREE.Vector3(...link.a.position);
    const b = new THREE.Vector3(...link.b.position);
    // Gentle arc lifted off the straight line, sagging toward the disk plane.
    const mid = a.clone().add(b).multiplyScalar(0.5);
    mid.y += a.distanceTo(b) * 0.08;
    const curve = new THREE.QuadraticBezierCurve3(a, mid, b);
    const geometry = new THREE.BufferGeometry().setFromPoints(curve.getPoints(32));
    const material = new THREE.LineBasicMaterial({
      color: "#8fa5ff",
      transparent: true,
      opacity: 0.1 + (link.similarity - 0.7) * 0.5,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    return new THREE.Line(geometry, material);
  }, [link]);

  return <primitive object={line} />;
}

/** A swirling portal ring hovering above a wormhole endpoint. */
function Portal({
  at,
  onWarp,
}: {
  at: [number, number, number];
  onWarp: () => void;
}) {
  const ring = useRef<THREE.Group>(null);

  useFrame((state, delta) => {
    if (!ring.current) return;
    ring.current.rotation.z += delta * 1.2;
    const s = 1 + Math.sin(state.clock.elapsedTime * 2.4) * 0.06;
    ring.current.scale.setScalar(s);
  });

  return (
    <group
      position={[at[0], at[1] + 6, at[2]]}
      onClick={(e) => {
        e.stopPropagation();
        onWarp();
      }}
      onPointerOver={() => (document.body.style.cursor = "pointer")}
      onPointerOut={() => (document.body.style.cursor = "auto")}
    >
      <group ref={ring}>
        <mesh>
          <torusGeometry args={[1.6, 0.09, 12, 48]} />
          <meshBasicMaterial color={new THREE.Color(1.6, 0.9, 2.4)} toneMapped={false} />
        </mesh>
        <mesh>
          <circleGeometry args={[1.45, 32]} />
          <meshBasicMaterial
            color={new THREE.Color(0.35, 0.2, 0.7)}
            transparent
            opacity={0.55}
            side={THREE.DoubleSide}
            blending={THREE.AdditiveBlending}
            depthWrite={false}
          />
        </mesh>
      </group>
      <pointLight color="#c9a0ff" intensity={5} distance={18} decay={1.8} />
    </group>
  );
}

export function CosmicWeb({
  links,
  onWarp,
}: {
  links: Link[];
  onWarp: (toSeedHex: string) => void;
}) {
  return (
    <group>
      {links.map((link, i) => (
        <Filament key={i} link={link} />
      ))}
      {links
        .filter((l) => l.wormhole)
        .map((link, i) => (
          <group key={`w${i}`}>
            <Portal at={link.a.position} onWarp={() => onWarp(link.b.seedHex)} />
            <Portal at={link.b.position} onWarp={() => onWarp(link.a.seedHex)} />
          </group>
        ))}
    </group>
  );
}
