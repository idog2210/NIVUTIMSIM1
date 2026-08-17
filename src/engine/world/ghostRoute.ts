import * as THREE from 'three';
import type { WorldPoint } from '../../types';
import { distanceBetween } from '../coordinates';
import { terrainHeight } from '../terrain';
import type { DisposalRegistry } from './context';

/** גובה ריחוף קו הרפאים מעל הקרקע, במטרים */
export const GHOST_HEIGHT_METERS = 2.4;

/** מרווח הדגימה לאורך הקו, במטרים — כדי שהקו ילך עם התבליט ולא יחתוך אותו */
const GHOST_SAMPLE_METERS = 6;

function drape(points: WorldPoint[]) {
  const draped: THREE.Vector3[] = [];
  for (let index = 1; index < points.length; index += 1) {
    const from = points[index - 1];
    const to = points[index];
    const divisions = Math.max(1, Math.ceil(distanceBetween(from, to) / GHOST_SAMPLE_METERS));
    for (let division = index === 1 ? 0 : 1; division <= divisions; division += 1) {
      const t = division / divisions;
      const x = from.x + (to.x - from.x) * t;
      const z = from.z + (to.z - from.z) * t;
      draped.push(new THREE.Vector3(x, terrainHeight(x, z) + GHOST_HEIGHT_METERS, z));
    }
  }
  return draped;
}

/**
 * הציר המתוכנן והמסלול שבוצע, מצוירים בעולם עצמו לצורך השחזור בתחקיר.
 *
 * זה מה שהופך את התחקיר משכבת סיכום לשיעור: החניך רואה את הציר שתכנן צף מעל
 * השטח בדיוק במקום שבו הוא סטה ממנו.
 */
export function buildGhostRoutes(
  scene: THREE.Scene,
  registry: DisposalRegistry,
  planned: WorldPoint[],
  executed: WorldPoint[],
) {
  const lines: THREE.Line[] = [];
  const add = (points: WorldPoint[], color: string, dashed: boolean) => {
    if (points.length < 2) return;
    const geometry = new THREE.BufferGeometry().setFromPoints(drape(points));
    const material = dashed
      ? new THREE.LineDashedMaterial({ color, dashSize: 6, gapSize: 4, linewidth: 2, depthTest: false, transparent: true, opacity: 0.9 })
      : new THREE.LineBasicMaterial({ color, linewidth: 2, depthTest: false, transparent: true, opacity: 0.9 });
    const line = new THREE.Line(geometry, material);
    if (dashed) line.computeLineDistances();
    // הקו נשאר גלוי גם כשהתבליט מסתיר אותו — זו כל מטרתו בתחקיר.
    line.renderOrder = 5;
    registry.add(geometry, material);
    scene.add(line);
    lines.push(line);
  };
  add(planned, '#d2764e', true);
  add(executed, '#1b2a1d', false);
  return lines;
}
