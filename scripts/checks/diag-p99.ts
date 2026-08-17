import { WORLD_HALF_SIZE } from '../../src/engine/coordinates';
import { channelDistance, terrainBaseHeight, terrainHeight, terrainSlopeDegrees } from '../../src/engine/terrain';

const baseSlope = (x: number, z: number) => {
  const s = 2.2;
  const dx = (terrainBaseHeight(x + s, z) - terrainBaseHeight(x - s, z)) / (s * 2);
  const dz = (terrainBaseHeight(x, z + s) - terrainBaseHeight(x, z - s)) / (s * 2);
  return (Math.atan(Math.hypot(dx, dz)) * 180) / Math.PI;
};
const b: number[] = [];
const steep: { s: number; x: number; z: number; d: number }[] = [];
for (let z = -WORLD_HALF_SIZE; z <= WORLD_HALF_SIZE; z += 10) {
  for (let x = -WORLD_HALF_SIZE; x <= WORLD_HALF_SIZE; x += 10) {
    b.push(baseSlope(x, z));
    const s = terrainSlopeDegrees(x, z);
    if (s > 46) steep.push({ s, x, z, d: channelDistance(x, z) });
  }
}
b.sort((a, c) => a - c);
const p = (q: number) => b[Math.floor(b.length * q)];
console.log(`base slope: p50 ${p(0.5).toFixed(1)} p90 ${p(0.9).toFixed(1)} p99 ${p(0.99).toFixed(1)} max ${b[b.length - 1].toFixed(1)}`);
const nearChannel = steep.filter((e) => e.d < 60).length;
console.log(`points >46°: ${steep.length} (${((steep.length / b.length) * 100).toFixed(2)}%) · ${nearChannel} within 60 m of a channel (${((nearChannel / Math.max(1, steep.length)) * 100).toFixed(0)}%)`);
steep.sort((a, c) => c.s - a.s);
steep.slice(0, 5).forEach((e) => console.log(`  ${e.s.toFixed(1)}° at (${e.x},${e.z}) channelDist ${e.d.toFixed(1)} base ${terrainBaseHeight(e.x, e.z).toFixed(1)} h ${terrainHeight(e.x, e.z).toFixed(1)}`));
