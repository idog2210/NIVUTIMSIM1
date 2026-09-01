import * as THREE from 'three';
import { WATER_CLEARANCE_METERS } from '../movement.config';
import { activeChannelNetwork, type ChannelNode } from '../terrain';
import type { WorldContext } from './context';

/** מהירות זרימה נומינלית — half-width שבו flowSpeed≈1. ⚠️ ערך מימוש: לרשת הידרולוגית
 * של הפרויקט אין את שדה widthMul הסינתטי של סימולטור השטח, ולכן מהירות הזרימה
 * כאן נגזרת ישירות מ-halfWidth האמיתי של הרשת במקום מרעש מלאכותי. */
export const WATER_REFERENCE_HALF_WIDTH_METERS = 6;
/** תחום מהירות הזרימה, זהה לזה שבסימולטור השטח (waterChannel.ts). */
export const WATER_MIN_FLOW_SPEED = 0.55;
export const WATER_MAX_FLOW_SPEED = 1.7;

function flowSpeedFor(halfWidth: number): number {
  return Math.max(WATER_MIN_FLOW_SPEED, Math.min(WATER_MAX_FLOW_SPEED, WATER_REFERENCE_HALF_WIDTH_METERS / Math.max(1, halfWidth)));
}

/**
 * רצועת מים אחת מעל שרשרת צמתי אפיק — שני קודקודים לכל צומת (גדה שמאל/ימין),
 * בדיוק כמו createProfiledRibbon ב-trail.ts, אך עם attributes לזרימה ולעומק
 * במקום צבע קבוע.
 */
function buildChannelRibbon(nodes: ChannelNode[]): THREE.BufferGeometry | null {
  if (nodes.length < 2) return null;
  const positions: number[] = [];
  const uvs: number[] = [];
  const flowSpeeds: number[] = [];
  const depths: number[] = [];
  const indices: number[] = [];

  nodes.forEach((node, index) => {
    const previous = nodes[Math.max(0, index - 1)];
    const next = nodes[Math.min(nodes.length - 1, index + 1)];
    const dx = next.x - previous.x;
    const dz = next.z - previous.z;
    const length = Math.hypot(dx, dz) || 1;
    const nx = -dz / length;
    const nz = dx / length;
    const waterY = node.bed + WATER_CLEARANCE_METERS;
    const depth = Math.max(0.05, node.surface - node.bed);
    const flowSpeed = flowSpeedFor(node.halfWidth);
    [-1, 1].forEach((side) => {
      positions.push(node.x + nx * node.halfWidth * side, waterY, node.z + nz * node.halfWidth * side);
      uvs.push(side < 0 ? 0 : 1, node.station * 0.35);
      flowSpeeds.push(flowSpeed);
      depths.push(depth);
    });
    if (index < nodes.length - 1) {
      const a = index * 2;
      const b = a + 1;
      const c = a + 2;
      const d = a + 3;
      indices.push(a, c, b, b, c, d);
    }
  });

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setAttribute('aFlowSpeed', new THREE.Float32BufferAttribute(flowSpeeds, 1));
  geometry.setAttribute('aDepth', new THREE.Float32BufferAttribute(depths, 1));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

/**
 * חומר המים. **Task 6 עורך פונקציה זו בלבד** כדי להוסיף onBeforeCompile עם גלי
 * פני שטח, נורמל־זרימה, Fresnel, קצף וניצוץ שמש — הגיאומטריה וה-buildWater
 * שמסביב אינם זזים.
 */
function createWaterMaterial(): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({
    color: new THREE.Color(0.05, 0.16, 0.19),
    roughness: 0.18,
    metalness: 0.05,
    transparent: true,
    side: THREE.DoubleSide,
    envMapIntensity: 1.45,
  });
}

/**
 * בונה רצועת מים מעל כל אחד מהאפיקים הראשיים בלבד (majorChannels, סדר שטרהלר 0)
 * — רוב 470 האפיקים בגזרה נשארים ואדיות יבשות בכוונה, ראו הספק.
 */
export function buildWater(ctx: WorldContext): THREE.MeshStandardMaterial | null {
  const majorChannels = activeChannelNetwork().majorChannels;
  if (!majorChannels.length) return null;

  const material = createWaterMaterial();
  ctx.registry.add(material);

  let built = false;
  majorChannels.forEach((channel) => {
    const geometry = buildChannelRibbon(channel.nodes);
    if (!geometry) return;
    built = true;
    const mesh = new THREE.Mesh(geometry, material);
    mesh.receiveShadow = true;
    mesh.frustumCulled = false;
    ctx.registry.add(geometry);
    ctx.scene.add(mesh);
  });

  return built ? material : null;
}
