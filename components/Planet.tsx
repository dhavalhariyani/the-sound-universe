"use client";

/**
 * A planet rendered from its generated physics: surface shader varies by type
 * (banded flow for gas giants, noise continents for solid worlds), plus
 * optional rings and moons on analytic orbits.
 */

import { useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import type { Planet as PlanetData } from "@/lib/universe/systemGenerator";
import { planetPositionAt, planetVisualRadius } from "@/lib/universe/systemGenerator";
import { SIMPLEX_3D } from "@/lib/shaders/noise.glsl";

const PLANET_VERT = /* glsl */ `
  varying vec3 vNormal;
  varying vec3 vPos;
  varying vec3 vWorldNormal;
  void main() {
    vNormal = normalize(normalMatrix * normal);
    vWorldNormal = normalize(mat3(modelMatrix) * normal);
    vPos = position;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const PLANET_FRAG = /* glsl */ `
  uniform vec3 uColor;
  uniform float uSeed;
  uniform float uBanded;   // 1 for gas giants
  uniform float uIcy;      // brightens poles
  uniform vec3 uLightDir;  // direction from planet toward its star (world space)
  varying vec3 vNormal;
  varying vec3 vPos;
  varying vec3 vWorldNormal;

  ${SIMPLEX_3D}

  void main() {
    vec3 p = normalize(vPos);
    float n;
    if (uBanded > 0.5) {
      // Latitude bands warped by noise — giant-planet flow.
      float warp = snoise(p * 2.0 + uSeed) * 0.35;
      n = sin((p.y + warp) * 14.0 + uSeed) * 0.5 + 0.5;
      n = 0.65 + n * 0.35 + snoise(p * 6.0 + uSeed) * 0.08;
    } else {
      // Continents: ridged two-octave noise.
      float c = snoise(p * 3.0 + uSeed) * 0.6 + snoise(p * 8.0 + uSeed * 2.0) * 0.4;
      n = 0.7 + smoothstep(-0.2, 0.5, c) * 0.5;
    }
    vec3 col = uColor * n;
    // Ice caps.
    col = mix(col, vec3(0.9, 0.95, 1.0), uIcy * smoothstep(0.55, 0.85, abs(p.y)));

    // Day/night terminator lit by the system's star.
    float light = max(0.03, dot(normalize(vWorldNormal), normalize(uLightDir)));
    gl_FragColor = vec4(col * light, 1.0);
  }
`;

export function Planet({
  planet,
  epoch,
  onSelect,
}: {
  planet: PlanetData;
  epoch: number;
  onSelect?: () => void;
}) {
  const group = useRef<THREE.Group>(null);
  const body = useRef<THREE.Group>(null);
  const matRef = useRef<THREE.ShaderMaterial>(null);
  const radius = planetVisualRadius(planet);

  const uniforms = useMemo(
    () => ({
      uColor: { value: new THREE.Color(...planet.color) },
      uSeed: { value: planet.noiseSeed },
      uBanded: { value: planet.type === "gas-giant" ? 1 : 0 },
      uIcy: { value: planet.type === "ice" ? 1 : planet.type === "ocean" ? 0.5 : 0 },
      uLightDir: { value: new THREE.Vector3(1, 0, 0) },
    }),
    [planet]
  );

  useFrame((state) => {
    const t = epoch + state.clock.elapsedTime;
    if (group.current) {
      group.current.position.set(...planetPositionAt(planet, t));
      // The star sits at the system origin — light comes from -position.
      if (matRef.current) {
        matRef.current.uniforms.uLightDir.value
          .copy(group.current.position)
          .multiplyScalar(-1)
          .normalize();
      }
    }
    if (body.current) {
      body.current.rotation.y = planet.tidallyLocked ? 0 : t * 0.15;
    }
    if (body.current) {
      // Moons on analytic circular orbits.
      body.current.children.forEach((child, i) => {
        const moon = planet.moons[i - 1]; // child 0 is the planet mesh
        if (!moon) return;
        const ma = moon.phase0 + (2 * Math.PI * t) / moon.periodS;
        child.position.set(Math.cos(ma) * moon.orbitWorld, 0, Math.sin(ma) * moon.orbitWorld);
      });
    }
  });

  return (
    <group ref={group}>
      <group ref={body}>
        <mesh
          onClick={
            onSelect
              ? (e) => {
                  e.stopPropagation();
                  onSelect();
                }
              : undefined
          }
        >
          <sphereGeometry args={[radius, 48, 48]} />
          <shaderMaterial
            ref={matRef}
            vertexShader={PLANET_VERT}
            fragmentShader={PLANET_FRAG}
            uniforms={uniforms}
          />
        </mesh>
        {planet.moons.map((moon, i) => (
          <mesh key={i}>
            <sphereGeometry args={[moon.radiusWorld, 16, 16]} />
            <meshStandardMaterial color="#8a8a92" roughness={0.9} />
          </mesh>
        ))}
      </group>
      {planet.rings && (
        <mesh rotation={[Math.PI / 2 + 0.25, 0, 0]}>
          <ringGeometry args={[planet.rings.inner, planet.rings.outer, 64]} />
          <meshBasicMaterial
            color={new THREE.Color(...planet.color).multiplyScalar(0.8)}
            side={THREE.DoubleSide}
            transparent
            opacity={planet.rings.opacity}
            depthWrite={false}
          />
        </mesh>
      )}
    </group>
  );
}
