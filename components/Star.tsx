"use client";

/**
 * A star rendered from its physics: color from blackbody temperature, size
 * from derived radius, surface granulation speed/contrast from activity.
 */

import { useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import { Billboard } from "@react-three/drei";
import { SIMPLEX_3D } from "@/lib/shaders/noise.glsl";
import * as THREE from "three";
import type { Star as StarData } from "@/lib/universe/starGenerator";
import type { EvolvedStar } from "@/lib/universe/evolution";
import { evolvedColor } from "@/lib/universe/evolution";

const SURFACE_VERT = /* glsl */ `
  varying vec3 vNormal;
  varying vec3 vPos;
  void main() {
    vNormal = normalize(normalMatrix * normal);
    vPos = position;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const SURFACE_FRAG = /* glsl */ `
  uniform vec3 uColor;
  uniform float uTime;
  uniform float uActivity;
  varying vec3 vNormal;
  varying vec3 vPos;

  ${SIMPLEX_3D}

  void main() {
    float t = uTime * (0.02 + uActivity * 0.08);
    // Two octaves of drifting noise → granulation cells.
    float n = snoise(vPos * 3.0 + vec3(t, 0.0, t * 0.7)) * 0.6
            + snoise(vPos * 9.0 - vec3(0.0, t * 1.3, t)) * 0.4;
    float granulation = 0.75 + 0.25 * n * (0.4 + uActivity);

    // Limb darkening: edges of the disc are cooler and dimmer.
    vec3 viewDir = vec3(0.0, 0.0, 1.0);
    float mu = max(0.0, dot(normalize(vNormal), viewDir));
    float limb = 0.35 + 0.65 * pow(mu, 0.6);

    vec3 col = uColor * granulation * limb;
    // Hot cores glow past white.
    col += uColor * pow(mu, 3.0) * 0.6;
    gl_FragColor = vec4(col * 2.2, 1.0);
  }
`;

const CORONA_VERT = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const CORONA_FRAG = /* glsl */ `
  uniform vec3 uColor;
  varying vec2 vUv;
  void main() {
    float d = length(vUv - 0.5) * 2.0;
    float glow = pow(max(0.0, 1.0 - d), 2.5);
    gl_FragColor = vec4(uColor, glow * 0.85);
  }
`;

export function Star({ star, evolved }: { star: StarData; evolved?: EvolvedStar }) {
  const matRef = useRef<THREE.ShaderMaterial>(null);
  const color = useMemo(
    () => new THREE.Color(...(evolved ? evolvedColor(evolved) : star.color)),
    [star.color, evolved]
  );
  // Compress dynamic range for the camera; evolution scales it further.
  const visualRadius = 0.6 * Math.pow(star.radius, 0.5) * (evolved?.radiusMul ?? 1);
  const activity = evolved?.activity ?? star.activity;
  const luminosity = star.luminosity * (evolved?.luminosityMul ?? 1);

  const surfaceUniforms = useMemo(
    () => ({
      uColor: { value: color },
      uTime: { value: 0 },
      uActivity: { value: activity },
    }),
    [color, activity]
  );
  const coronaUniforms = useMemo(() => ({ uColor: { value: color } }), [color]);

  useFrame((state) => {
    if (matRef.current) matRef.current.uniforms.uTime.value = state.clock.elapsedTime;
  });

  return (
    <group position={star.position}>
      <mesh>
        <sphereGeometry args={[visualRadius, 96, 96]} />
        <shaderMaterial
          ref={matRef}
          vertexShader={SURFACE_VERT}
          fragmentShader={SURFACE_FRAG}
          uniforms={surfaceUniforms}
          toneMapped={false}
        />
      </mesh>
      <Billboard>
        <mesh>
          <planeGeometry args={[visualRadius * 7, visualRadius * 7]} />
          <shaderMaterial
            vertexShader={CORONA_VERT}
            fragmentShader={CORONA_FRAG}
            uniforms={coronaUniforms}
            transparent
            depthWrite={false}
            blending={THREE.AdditiveBlending}
            toneMapped={false}
          />
        </mesh>
      </Billboard>
      <pointLight
        color={color}
        intensity={Math.min(luminosity * 2, 600)}
        distance={80}
        decay={1.5}
      />
    </group>
  );
}
