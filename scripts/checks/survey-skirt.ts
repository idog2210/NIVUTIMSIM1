/**
 * סקר החצאית — המדידות שקבעו את הרזולוציה המשיקית ואת מיקום המסות הרחוקות.
 *
 * הרצה: node scripts/run-ts.mjs scripts/checks/survey-skirt.ts
 */
import { WORLD_HALF_SIZE } from '../../src/engine/coordinates';
import { terrainHeight } from '../../src/engine/terrain';
import { DISTANT_MASSES, SKIRT_OUTER_RADIUS, skirtHeight } from '../../src/engine/world/terrainSkirt';

const TERRAIN_SEGMENTS = 192;

/*
 * שאלה 1: אם נכפיל את הרזולוציה המשיקית, קודקוד חדש ייפול באמצע קצה של מש
 * הקרקע. מש הקרקע מאנטרפל ליניארית בין שני קודקודי הגריד, ואילו החצאית תדגום
 * את הגובה האמיתי — ההפרש ביניהם הוא הסדק שייווצר בתפר.
 */
const step = (WORLD_HALF_SIZE * 2) / TERRAIN_SEGMENTS;
let worstMidpoint = 0;
let worstAt = { x: 0, z: 0 };
for (let index = 0; index < TERRAIN_SEGMENTS; index += 1) {
  const a = -WORLD_HALF_SIZE + index * step;
  const b = a + step;
  const mid = (a + b) / 2;
  ([
    [{ x: a, z: -WORLD_HALF_SIZE }, { x: b, z: -WORLD_HALF_SIZE }, { x: mid, z: -WORLD_HALF_SIZE }],
    [{ x: a, z: WORLD_HALF_SIZE }, { x: b, z: WORLD_HALF_SIZE }, { x: mid, z: WORLD_HALF_SIZE }],
    [{ x: -WORLD_HALF_SIZE, z: a }, { x: -WORLD_HALF_SIZE, z: b }, { x: -WORLD_HALF_SIZE, z: mid }],
    [{ x: WORLD_HALF_SIZE, z: a }, { x: WORLD_HALF_SIZE, z: b }, { x: WORLD_HALF_SIZE, z: mid }],
  ] as const).forEach(([start, end, middle]) => {
    const interpolated = (terrainHeight(start.x, start.z) + terrainHeight(end.x, end.z)) / 2;
    const sampled = terrainHeight(middle.x, middle.z);
    const gap = Math.abs(sampled - interpolated);
    if (gap > worstMidpoint) {
      worstMidpoint = gap;
      worstAt = middle;
    }
  });
}
console.log(`סדק תפר מרבי בהכפלת הרזולוציה: ${worstMidpoint.toFixed(3)} מ׳ ב־(${worstAt.x.toFixed(0)}, ${worstAt.z.toFixed(0)})`);

/* שאלה 2: גודל הפאה המשיקית לפי מספר הדגימות בהיקף */
[192, 256, 384].forEach((perSide) => {
  const spacing = (2 * Math.PI * SKIRT_OUTER_RADIUS) / (perSide * 4);
  console.log(`  perSide=${perSide} → ${perSide * 4} דגימות בהיקף → פאה ${spacing.toFixed(1)} מ׳ ברדיוס ${SKIRT_OUTER_RADIUS}`);
});

/* שאלה 3: זווית הצללית בכל אזימוט — האם קו הרקיע באמת מובחן */
console.log('\nזווית הצללית לפי אזימוט:');
for (let azimuthDegrees = 0; azimuthDegrees < 360; azimuthDegrees += 15) {
  const azimuth = (azimuthDegrees * Math.PI) / 180;
  let peak = -Infinity;
  let peakRange = 0;
  for (let range = 900; range <= SKIRT_OUTER_RADIUS; range += 25) {
    const x = Math.sin(azimuth) * range;
    const z = -Math.cos(azimuth) * range;
    const angle = (Math.atan(skirtHeight(x, z) / range) * 180) / Math.PI;
    if (angle > peak) { peak = angle; peakRange = range; }
  }
  const mass = DISTANT_MASSES.find((item) => Math.abs(((item.azimuthDegrees - azimuthDegrees + 540) % 360) - 180) < 12);
  console.log(`  ${String(azimuthDegrees).padStart(3, '0')}° → ${peak.toFixed(2)}° ב־${peakRange} מ׳${mass ? `  (${mass.label})` : ''}`);
}
