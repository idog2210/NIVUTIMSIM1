import * as THREE from 'three';
import { landmarks } from '../../content/terrainFeatures';
import { buildContours } from '../contours';
import { MAX_APPROACH_SLOPE_DEGREES } from '../movement.config';
import { channelPolylines, terrainHeight, terrainSlopeDegrees } from '../terrain';
import type { WorldContext } from './context';

/**
 * מצב סקירת שטח — הכלי שמאפשר למומחה ניווט **לאמת** גזרה לפני שהיא מגיעה לחניך.
 *
 * תוכנית המימוש מציבה «אישור מומחה תוכן» כתנאי סיום, אבל עד כה לא היה בקוד שום
 * כלי שמאפשר לבצע אותו: המצלמה היחידה הייתה גוף ראשון בגובה עין 1.72 מ׳ שנע
 * ב־5.7 מ/ש. בדיוק בגלל זה שרדו בקוד פגמים גיאומורפולוגיים חמורים — רשת ניקוז
 * לא עקבית ותבליט שלא מתנהג כשטח — אף אחד לא יכול היה לראות אותם בלי ללכת בשטח
 * דקות ארוכות.
 *
 * ארבע שכבות, כל אחת בנפרד: מפת חום שיפועים, קווי גובה מוקרנים על התבליט, רשת
 * הניקוז, וגיזמו מתויג לכל עוגן.
 *
 * ⚠️ **קיום הכלי אינו אימות תוכן.** סקירה בפועל של מומחה ניווט מהאקדמיה, עם שם,
 * תאריך ורשימת ממצאים, טרם בוצעה — ראו docs/COURSE_CONTENT_MATRIX.md.
 */

export type ReviewLayer = 'slope' | 'contours' | 'drainage' | 'landmarks';

export const REVIEW_LAYERS: ReviewLayer[] = ['slope', 'contours', 'drainage', 'landmarks'];

/** גובה ההרמה מעל הקרקע של שכבות הקווים, במטרים — מונע z-fighting */
const LAYER_LIFT_METERS = 1.2;

/** מרווח הדגימה של מפת חום השיפועים, במטרים */
const SLOPE_GRID_METERS = 25;

export type ReviewOverlays = {
  setLayerVisible: (layer: ReviewLayer, visible: boolean) => void;
  isLayerVisible: (layer: ReviewLayer) => boolean;
};

export function buildReviewOverlays(ctx: WorldContext): ReviewOverlays {
  const groups: Record<ReviewLayer, THREE.Group> = {
    slope: buildSlopeHeatmap(ctx),
    contours: buildContourOverlay(ctx),
    drainage: buildDrainageOverlay(ctx),
    landmarks: buildLandmarkGizmos(ctx),
  };
  REVIEW_LAYERS.forEach((layer) => {
    groups[layer].visible = layer !== 'slope';
    ctx.scene.add(groups[layer]);
  });
  return {
    setLayerVisible: (layer, visible) => { groups[layer].visible = visible; },
    isLayerVisible: (layer) => groups[layer].visible,
  };
}

/**
 * מפת חום שיפועים: כל תא מעל סף אי־העבירות נצבע אדום, ומתחתיו מדורג מצהוב לירוק.
 * זו השכבה שמראה **מיד** אם השטח עביר בכלל, במקום לגלות זאת בהליכה.
 */
function buildSlopeHeatmap(ctx: WorldContext) {
  const group = new THREE.Group();
  const halfSize = 1500;
  const cells = Math.floor((halfSize * 2) / SLOPE_GRID_METERS);
  const geometry = new THREE.PlaneGeometry(SLOPE_GRID_METERS, SLOPE_GRID_METERS);
  geometry.rotateX(-Math.PI / 2);
  const material = new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.55, depthWrite: false });
  const mesh = new THREE.InstancedMesh(geometry, material, cells * cells);
  const matrix = new THREE.Matrix4();
  const color = new THREE.Color();
  let index = 0;
  for (let iz = 0; iz < cells; iz += 1) {
    for (let ix = 0; ix < cells; ix += 1) {
      const x = -halfSize + (ix + 0.5) * SLOPE_GRID_METERS;
      const z = -halfSize + (iz + 0.5) * SLOPE_GRID_METERS;
      const slope = terrainSlopeDegrees(x, z);
      matrix.makeTranslation(x, terrainHeight(x, z) + LAYER_LIFT_METERS, z);
      mesh.setMatrixAt(index, matrix);
      // אדום מלא מעל סף החסימה; מתחתיו מעבר רציף מירוק לצהוב.
      if (slope > MAX_APPROACH_SLOPE_DEGREES) color.setRGB(0.92, 0.13, 0.1);
      else color.setHSL(0.33 - 0.33 * Math.min(1, slope / MAX_APPROACH_SLOPE_DEGREES), 0.75, 0.45);
      mesh.setColorAt(index, color);
      index += 1;
    }
  }
  mesh.count = index;
  mesh.instanceMatrix.needsUpdate = true;
  if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  group.add(mesh);
  ctx.registry.addMesh(mesh);
  return group;
}

/** קווי הגובה מוקרנים ישירות על התבליט — אותם קווים שהמפה מציירת */
function buildContourOverlay(ctx: WorldContext) {
  const group = new THREE.Group();
  const positions: number[] = [];
  buildContours().forEach((line) => {
    for (let index = 1; index < line.points.length; index += 1) {
      const a = line.points[index - 1];
      const b = line.points[index];
      positions.push(a.x, terrainHeight(a.x, a.z) + LAYER_LIFT_METERS, a.z);
      positions.push(b.x, terrainHeight(b.x, b.z) + LAYER_LIFT_METERS, b.z);
    }
  });
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  const material = new THREE.LineBasicMaterial({ color: '#3b2a12', transparent: true, opacity: 0.7 });
  const lines = new THREE.LineSegments(geometry, material);
  group.add(lines);
  ctx.registry.add(geometry, material);
  return group;
}

/** רשת הניקוז — אותם קווים שמהם נחרטו הערוצים בתבליט */
function buildDrainageOverlay(ctx: WorldContext) {
  const group = new THREE.Group();
  const positions: number[] = [];
  const colors: number[] = [];
  const color = new THREE.Color();
  channelPolylines().forEach((channel) => {
    color.setHSL(0.58, 0.8, channel.order === 0 ? 0.6 : channel.order === 1 ? 0.45 : 0.32);
    for (let index = 1; index < channel.points.length; index += 1) {
      const a = channel.points[index - 1];
      const b = channel.points[index];
      positions.push(a.x, terrainHeight(a.x, a.z) + LAYER_LIFT_METERS * 2, a.z);
      positions.push(b.x, terrainHeight(b.x, b.z) + LAYER_LIFT_METERS * 2, b.z);
      colors.push(color.r, color.g, color.b, color.r, color.g, color.b);
    }
  });
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  const material = new THREE.LineBasicMaterial({ vertexColors: true });
  const lines = new THREE.LineSegments(geometry, material);
  group.add(lines);
  ctx.registry.add(geometry, material);
  return group;
}

/** גיזמו אנכי מתויג לכל עוגן ולכל נקודת אימות — מראה מיד מה עומד היכן */
function buildLandmarkGizmos(ctx: WorldContext) {
  const group = new THREE.Group();
  const positions: number[] = [];
  const points: { x: number; z: number }[] = [
    ...landmarks.map((landmark) => landmark.position),
    ...ctx.mission.checkpoints.map((checkpoint) => checkpoint.position),
  ];
  points.forEach((point) => {
    const base = terrainHeight(point.x, point.z);
    positions.push(point.x, base, point.z, point.x, base + 90, point.z);
  });
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  const material = new THREE.LineBasicMaterial({ color: '#ffd166' });
  const lines = new THREE.LineSegments(geometry, material);
  group.add(lines);
  ctx.registry.add(geometry, material);
  return group;
}
