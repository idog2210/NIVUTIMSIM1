/**
 * כיול ואימות מודל הסחיפה (`M1`).
 *
 * מריץ הליכה ישרה של 500 מ׳ בלחיצה רציפה על W ללא שום תיקון, ומודד את הסטייה
 * הרוחבית מהציר המקורי. הגדרת ההצלחה דורשת ≥ 25 מ׳.
 */
import { DRIFT_PERIOD_METERS, driftStepDegrees } from '../../src/engine/locomotion';

const STEP = 0.25;

function walkStraight(start: { x: number; z: number }, headingDeg: number, distance: number) {
  let heading = headingDeg;
  let phase = 0;
  let x = start.x;
  let z = start.z;
  let netDrift = 0;
  let maxLateral = 0;
  const axisX = Math.sin((headingDeg * Math.PI) / 180);
  const axisZ = -Math.cos((headingDeg * Math.PI) / 180);
  for (let travelled = 0; travelled < distance; travelled += STEP) {
    const radians = (heading * Math.PI) / 180;
    const dx = Math.sin(radians);
    const dz = -Math.cos(radians);
    const step = driftStepDegrees(x, z, dx, dz, phase, STEP);
    heading += step;
    netDrift += step;
    x += dx * STEP;
    z += dz * STEP;
    phase += STEP;
    const relX = x - start.x;
    const relZ = z - start.z;
    maxLateral = Math.max(maxLateral, Math.abs(relX * axisZ - relZ * axisX));
  }
  const relX = x - start.x;
  const relZ = z - start.z;
  return {
    lateral: Math.abs(relX * axisZ - relZ * axisX),
    maxLateral,
    netDrift,
    end: { x, z },
  };
}

console.log(`מחזור סחיפה: ${DRIFT_PERIOD_METERS} מ׳ (≈25 שניות ב־1.40 מ׳/שנייה)`);
console.log('\nהליכה ישרה של 500 מ׳ ללא תיקון — סטייה רוחבית:');

const runs = [
  { label: 'התחלת 01b', start: { x: -472, z: 362 }, heading: 114 },
  { label: 'התחלת 02', start: { x: 140, z: -280 }, heading: 66 },
  { label: 'התחלת 03', start: { x: -246, z: 259 }, heading: 31 },
  { label: 'מרכז העולם', start: { x: -200, z: 60 }, heading: 0 },
  { label: 'מרכז העולם 90°', start: { x: -200, z: 60 }, heading: 90 },
  { label: 'מרכז העולם 200°', start: { x: 60, z: -200 }, heading: 200 },
];

let worst = Infinity;
runs.forEach((run) => {
  const result = walkStraight(run.start, run.heading, 500);
  worst = Math.min(worst, result.lateral);
  console.log(
    `  ${run.label.padEnd(16)} סטייה סופית ${result.lateral.toFixed(1).padStart(6)} מ׳ · מרבית ${result.maxLateral.toFixed(1).padStart(6)} מ׳ · סחיפה מצטברת ${result.netDrift.toFixed(1).padStart(6)}°`,
  );
});
console.log(`\nהמינימום מבין הריצות: ${worst.toFixed(1)} מ׳ (נדרש ≥ 25 מ׳) → ${worst >= 25 ? 'עובר' : 'נכשל'}`);

console.log('\nסטייה רוחבית מצטברת לאורך המרחק (התחלת 02):');
[100, 150, 200, 300, 400, 500].forEach((distance) => {
  const result = walkStraight({ x: 140, z: -280 }, 66, distance);
  console.log(`  ${String(distance).padStart(3)} מ׳ → ${result.lateral.toFixed(1).padStart(5)} מ׳`);
});
