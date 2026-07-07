"use client";

/**
 * The observable universe beyond the home galaxy: thousands of distant
 * galaxies rendered as soft elliptical glows in a single draw call. Fixed
 * seed — the same deep sky for everyone. Placeholders for other creators'
 * galaxies until the universe goes multi-user.
 */

import { useMemo } from "react";
import * as THREE from "three";
import { sfc32 } from "@/lib/universe/prng";

const COUNT = 2800;

const VERT = /* glsl */ `
  attribute float size;
  attribute vec3 tint;
  attribute float rot;
  attribute float aspect;
  varying vec3 vTint;
  varying float vRot;
  varying float vAspect;
  void main() {
    vTint = tint;
    vRot = rot;
    vAspect = aspect;
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    gl_PointSize = size * (900.0 / -mv.z);
    gl_Position = projectionMatrix * mv;
  }
`;

const FRAG = /* glsl */ `
  varying vec3 vTint;
  varying float vRot;
  varying float vAspect;
  void main() {
    vec2 uv = gl_PointCoord - 0.5;
    float c = cos(vRot), s = sin(vRot);
    uv = vec2(uv.x * c - uv.y * s, uv.x * s + uv.y * c);
    uv.y *= vAspect; // squash into an inclined disk
    float d = length(uv) * 2.0;
    if (d > 1.0) discard;
    // Soft halo plus a brighter core.
    float glow = exp(-d * 4.0) * 0.8 + exp(-d * 12.0) * 1.4;
    gl_FragColor = vec4(vTint * glow, glow * 0.85);
  }
`;

export function DistantGalaxies() {
  const { positions, sizes, tints, rots, aspects } = useMemo(() => {
    const rng = sfc32(0xdeef, 0x6a1a, 0x71e5, 0x0042);
    const positions = new Float32Array(COUNT * 3);
    const sizes = new Float32Array(COUNT);
    const tints = new Float32Array(COUNT * 3);
    const rots = new Float32Array(COUNT);
    const aspects = new Float32Array(COUNT);
    for (let i = 0; i < COUNT; i++) {
      const r = 1500 + rng() * 1900;
      const theta = rng() * Math.PI * 2;
      const phi = Math.acos(2 * rng() - 1);
      positions[i * 3] = r * Math.sin(phi) * Math.cos(theta);
      positions[i * 3 + 1] = r * Math.cos(phi);
      positions[i * 3 + 2] = r * Math.sin(phi) * Math.sin(theta);
      sizes[i] = 14 + Math.pow(rng(), 2.5) * 90; // few large, many small
      const kind = rng();
      if (kind < 0.55) {
        // Old golden ellipticals.
        tints[i * 3] = 0.9; tints[i * 3 + 1] = 0.78; tints[i * 3 + 2] = 0.6;
      } else if (kind < 0.9) {
        // Blue-white disks.
        tints[i * 3] = 0.62; tints[i * 3 + 1] = 0.7; tints[i * 3 + 2] = 0.95;
      } else {
        // Rare pink starbursts.
        tints[i * 3] = 0.9; tints[i * 3 + 1] = 0.5; tints[i * 3 + 2] = 0.7;
      }
      rots[i] = rng() * Math.PI;
      aspects[i] = 1 + rng() * 2.4;
    }
    return { positions, sizes, tints, rots, aspects };
  }, []);

  return (
    <points>
      <bufferGeometry>
        <bufferAttribute attach="attributes-position" args={[positions, 3]} />
        <bufferAttribute attach="attributes-size" args={[sizes, 1]} />
        <bufferAttribute attach="attributes-tint" args={[tints, 3]} />
        <bufferAttribute attach="attributes-rot" args={[rots, 1]} />
        <bufferAttribute attach="attributes-aspect" args={[aspects, 1]} />
      </bufferGeometry>
      <shaderMaterial
        vertexShader={VERT}
        fragmentShader={FRAG}
        transparent
        depthWrite={false}
        blending={THREE.AdditiveBlending}
      />
    </points>
  );
}
