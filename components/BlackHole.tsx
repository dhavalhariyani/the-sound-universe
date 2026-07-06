"use client";

/**
 * A stellar-mass black hole: pure black event horizon, hot accretion disk
 * with doppler beaming (one side approaches, brighter), and a thin photon
 * ring hugging the horizon.
 */

import { useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { SIMPLEX_3D } from "@/lib/shaders/noise.glsl";

const DISK_VERT = /* glsl */ `
  varying vec2 vUv;
  varying vec3 vPos;
  void main() {
    vUv = uv;
    vPos = position;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const DISK_FRAG = /* glsl */ `
  uniform float uTime;
  uniform float uInner;
  uniform float uOuter;
  varying vec2 vUv;
  varying vec3 vPos;

  ${SIMPLEX_3D}

  void main() {
    float r = length(vPos.xy);
    float t = (r - uInner) / (uOuter - uInner);
    if (t < 0.0 || t > 1.0) discard;
    float angle = atan(vPos.y, vPos.x);

    // Orbiting hot streaks: inner material circles faster (Keplerian shear).
    float speed = 3.0 / pow(max(r / uInner, 1.0), 1.5);
    float streaks = snoise(vec3(cos(angle - uTime * speed) * r, sin(angle - uTime * speed) * r, uTime * 0.1)) * 0.5 + 0.5;

    // Hotter inward: white-hot at the ISCO, deep orange at the rim.
    vec3 hot = mix(vec3(1.0, 0.96, 0.9), vec3(1.0, 0.45, 0.12), t);
    float fade = (1.0 - t) * smoothstep(0.0, 0.08, t);

    // Doppler beaming: the approaching side outshines the receding side.
    float doppler = 1.0 + 0.7 * sin(angle);

    vec3 col = hot * (0.4 + streaks * 0.9) * fade * doppler;
    gl_FragColor = vec4(col * 2.5, fade);
  }
`;

export function BlackHole({ massSolar }: { massSolar: number }) {
  const matRef = useRef<THREE.ShaderMaterial>(null);
  // Visual horizon radius grows gently with mass.
  const horizon = 0.25 + Math.sqrt(massSolar) * 0.04;
  const inner = horizon * 1.6;
  const outer = horizon * 5.5;

  const uniforms = useMemo(
    () => ({
      uTime: { value: 0 },
      uInner: { value: inner },
      uOuter: { value: outer },
    }),
    [inner, outer]
  );

  useFrame((state) => {
    if (matRef.current) matRef.current.uniforms.uTime.value = state.clock.elapsedTime;
  });

  return (
    <group>
      {/* Event horizon: perfectly black, in front of everything behind it. */}
      <mesh>
        <sphereGeometry args={[horizon, 48, 48]} />
        <meshBasicMaterial color="#000000" />
      </mesh>
      {/* Photon ring. */}
      <mesh>
        <torusGeometry args={[horizon * 1.08, horizon * 0.02, 8, 96]} />
        <meshBasicMaterial color={new THREE.Color(2.5, 2.2, 1.8)} toneMapped={false} />
      </mesh>
      {/* Accretion disk, slightly tilted toward the viewer. */}
      <mesh rotation={[Math.PI / 2 - 0.35, 0, 0]}>
        <ringGeometry args={[inner, outer, 96, 4]} />
        <shaderMaterial
          ref={matRef}
          vertexShader={DISK_VERT}
          fragmentShader={DISK_FRAG}
          uniforms={uniforms}
          transparent
          side={THREE.DoubleSide}
          depthWrite={false}
          blending={THREE.AdditiveBlending}
          toneMapped={false}
        />
      </mesh>
      <pointLight color="#ffb070" intensity={30} distance={40} decay={1.8} />
    </group>
  );
}
