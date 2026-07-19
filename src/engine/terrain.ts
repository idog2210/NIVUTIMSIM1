import * as THREE from 'three';
import { WORLD_HALF_SIZE, WORLD_SIZE_METERS } from './coordinates';

const gaussian = (x: number, z: number, cx: number, cz: number, spread: number, height: number) => {
  const dx = x - cx;
  const dz = z - cz;
  return height * Math.exp(-(dx * dx + dz * dz) / (2 * spread * spread));
};

const smooth = (value: number) => value * value * (3 - 2 * value);
const fract = (value: number) => value - Math.floor(value);

function randomGrid(x: number, z: number) {
  return fract(Math.sin(x * 127.1 + z * 311.7 + 74.7) * 43758.5453123);
}

export function valueNoise(x: number, z: number) {
  const ix = Math.floor(x);
  const iz = Math.floor(z);
  const fx = smooth(x - ix);
  const fz = smooth(z - iz);
  const a = randomGrid(ix, iz);
  const b = randomGrid(ix + 1, iz);
  const c = randomGrid(ix, iz + 1);
  const d = randomGrid(ix + 1, iz + 1);
  return THREE.MathUtils.lerp(THREE.MathUtils.lerp(a, b, fx), THREE.MathUtils.lerp(c, d, fx), fz);
}

export function fbm(x: number, z: number, octaves = 5) {
  let value = 0;
  let amplitude = 0.5;
  let frequency = 1;
  let normalizer = 0;
  for (let octave = 0; octave < octaves; octave += 1) {
    value += valueNoise(x * frequency, z * frequency) * amplitude;
    normalizer += amplitude;
    amplitude *= 0.5;
    frequency *= 2.03;
  }
  return value / normalizer;
}

export function terrainHeight(x: number, z: number) {
  const rolling = 15 * Math.sin((x + 95) / 165) + 12 * Math.cos((z - 20) / 148);
  const macroNoise = (fbm((x + 740) * 0.0031, (z - 280) * 0.0031, 5) - 0.5) * 49;
  const erosion = (fbm((x - 190) * 0.0092, (z + 610) * 0.0092, 4) - 0.5) * 15;
  const ridges = 6 * Math.sin((x + z) / 69) + 4.5 * Math.cos((x - z * 0.7) / 53);
  const detail = (fbm(x * 0.027, z * 0.027, 3) - 0.5) * 4.8;
  const massif = gaussian(x, z, 120, 92, 150, 62) + gaussian(x, z, -230, -125, 112, 44);
  const saddle = gaussian(x, z, -20, -30, 125, -27);
  const wadiCenter = 0.36 * x + 55 + Math.sin(x / 70) * 9;
  const wadi = -13 * Math.exp(-Math.pow(z - wadiCenter, 2) / (2 * 24 * 24));
  return rolling + macroNoise + erosion + ridges + detail + massif + saddle + wadi;
}

export function terrainSlopeDegrees(x: number, z: number) {
  const sample = 2.2;
  const dx = (terrainHeight(x + sample, z) - terrainHeight(x - sample, z)) / (sample * 2);
  const dz = (terrainHeight(x, z + sample) - terrainHeight(x, z - sample)) / (sample * 2);
  return Math.atan(Math.hypot(dx, dz)) * 180 / Math.PI;
}

function terrainColor(x: number, z: number, height: number, slope: number) {
  const low = new THREE.Color('#44533a');
  const grass = new THREE.Color('#687552');
  const dryGrass = new THREE.Color('#8b815e');
  const earth = new THREE.Color('#7c684d');
  const rock = new THREE.Color('#77756d');
  const paleRock = new THREE.Color('#9a927e');
  const moisture = fbm(x * 0.011 + 20, z * 0.011 - 12, 3);
  const exposed = fbm(x * 0.021 - 60, z * 0.021 + 40, 2);
  let color: THREE.Color;

  if (height < 0) color = low.clone().lerp(grass, THREE.MathUtils.clamp((height + 28) / 28, 0, 1));
  else if (height < 42) color = grass.clone().lerp(dryGrass, (height / 42) * 0.75 + (1 - moisture) * 0.25);
  else color = dryGrass.clone().lerp(earth, THREE.MathUtils.clamp((height - 42) / 55, 0, 1));
  if (slope > 25 || exposed > 0.72) color.lerp(rock, THREE.MathUtils.clamp((slope - 23) / 26 + (exposed - 0.72) * 0.8, 0, 0.86));
  if (height > 84 && slope > 34) color.lerp(paleRock, 0.24);
  color.multiplyScalar(0.9 + fbm(x * 0.045, z * 0.045, 2) * 0.16);
  return color;
}

export function createTerrainGeometry(segments = 192) {
  const vertices: number[] = [];
  const colors: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let iz = 0; iz <= segments; iz += 1) {
    const v = iz / segments;
    const z = -WORLD_HALF_SIZE + v * WORLD_SIZE_METERS;
    for (let ix = 0; ix <= segments; ix += 1) {
      const u = ix / segments;
      const x = -WORLD_HALF_SIZE + u * WORLD_SIZE_METERS;
      const height = terrainHeight(x, z);
      const color = terrainColor(x, z, height, terrainSlopeDegrees(x, z));
      vertices.push(x, height, z);
      colors.push(color.r, color.g, color.b);
      uvs.push(u, v);
    }
  }

  for (let z = 0; z < segments; z += 1) {
    for (let x = 0; x < segments; x += 1) {
      const a = z * (segments + 1) + x;
      const b = a + 1;
      const c = a + segments + 1;
      const d = c + 1;
      indices.push(a, c, b, b, c, d);
    }
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  geometry.computeBoundingSphere();
  return geometry;
}

export function seededRandom(seed: number) {
  let value = seed >>> 0;
  return () => {
    value = (value * 1664525 + 1013904223) >>> 0;
    return value / 4294967296;
  };
}
