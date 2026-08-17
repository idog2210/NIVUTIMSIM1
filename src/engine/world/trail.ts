import * as THREE from 'three';
import { branchTrail, ridgeTrail, sampleTrail } from '../../content/terrainFeatures';
import { terrainHeight } from '../terrain';
import { TRAIL_HALF_WIDTH } from '../trail';
import type { WorldContext } from './context';

/**
 * רצועה אחת עם חתך רוחב מרובה־קודקודים. הצבע נצרב ל־vertex colors במקום להיות
 * מש נפרד לכל פס: קודם לכן התלמים והשוליים היו חמש רצועות שהופרדו ב־10–25 מ״מ
 * בציר הגובה בלבד, כלומר פחות מרזולוציית מאגר העומק במרחק בינוני — ומכאן
 * ההבהוב. חתך אחד מבטל את ההפרדה האנכית מהשורש ומוריד ארבע קריאות ציור.
 */
export function createProfiledRibbon(
  ctx: WorldContext,
  points: THREE.Vector3[],
  profile: { offset: number; color: THREE.Color }[],
  yOffset: number,
  material: THREE.Material,
) {
  const vertices: number[] = [];
  const colors: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  const span = profile[profile.length - 1].offset - profile[0].offset;
  let cumulative = 0;
  points.forEach((point, index) => {
    const previous = points[Math.max(0, index - 1)];
    const next = points[Math.min(points.length - 1, index + 1)];
    const dx = next.x - previous.x;
    const dz = next.z - previous.z;
    const length = Math.hypot(dx, dz) || 1;
    const nx = -dz / length;
    const nz = dx / length;
    if (index > 0) cumulative += Math.hypot(point.x - points[index - 1].x, point.z - points[index - 1].z);
    profile.forEach((station) => {
      const x = point.x + nx * station.offset;
      const z = point.z + nz * station.offset;
      vertices.push(x, terrainHeight(x, z) + yOffset, z);
      colors.push(station.color.r, station.color.g, station.color.b);
      uvs.push((station.offset - profile[0].offset) / span, cumulative / 5.5);
    });
    if (index < points.length - 1) {
      const row = index * profile.length;
      const nextRow = row + profile.length;
      for (let station = 0; station < profile.length - 1; station += 1) {
        const a = row + station;
        const b = a + 1;
        const c = nextRow + station;
        const d = c + 1;
        indices.push(a, c, b, b, c, d);
      }
    }
  });
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  const ribbon = new THREE.Mesh(geometry, material);
  ribbon.receiveShadow = true;
  ctx.registry.add(geometry);
  ctx.scene.add(ribbon);
  return ribbon;
}

export function buildTrail(ctx: WorldContext) {
  const trailColor = new THREE.Color('#d2c1a3');
  const trailMaterial = new THREE.MeshStandardMaterial({
    color: trailColor,
    vertexColors: true,
    roughness: 0.98,
    metalness: 0,
    map: ctx.textures.load('./assets/textures/trail/albedo.jpg', 1, 1, true),
    normalMap: ctx.textures.load('./assets/textures/trail/normal.jpg', 1, 1),
    roughnessMap: ctx.textures.load('./assets/textures/trail/roughness.jpg', 1, 1),
    normalScale: new THREE.Vector2(0.82, 0.82),
  });
  ctx.registry.add(trailMaterial);

  // הצבע הסופי הוא material.color × vertexColor, ולכן הגוונים נשמרים כיחס
  // במרחב הליניארי מול צבע השביל — כך פס המרכז נשאר זהה לקודם בדיוק.
  const tintAgainstTrail = (hex: string) => {
    const target = new THREE.Color(hex);
    return new THREE.Color(target.r / trailColor.r, target.g / trailColor.g, target.b / trailColor.b);
  };
  const centre = new THREE.Color(1, 1, 1);
  const rut = tintAgainstTrail('#5c5142');
  const edge = tintAgainstTrail('#786b56');
  const profile = [
    { offset: -TRAIL_HALF_WIDTH, color: edge },
    { offset: -3.25, color: edge },
    { offset: -1.85, color: centre },
    { offset: -1.2, color: rut },
    { offset: -0.6, color: centre },
    { offset: 0, color: centre },
    { offset: 0.6, color: centre },
    { offset: 1.2, color: rut },
    { offset: 1.85, color: centre },
    { offset: 3.25, color: edge },
    { offset: TRAIL_HALF_WIDTH, color: edge },
  ];

  const toVectors = (points: { x: number; z: number }[]) =>
    points.map((point) => new THREE.Vector3(point.x, terrainHeight(point.x, point.z), point.z));

  createProfiledRibbon(ctx, toVectors(sampleTrail(ridgeTrail)), profile, 0.18, trailMaterial);
  if (branchTrail.length >= 2) {
    // ההסתעפות צרה מהציר הראשי — דרך משנית שיוצאת מהצומת.
    const narrow = profile.map((station) => ({ ...station, offset: station.offset * 0.62 }));
    createProfiledRibbon(ctx, toVectors(sampleTrail(branchTrail)), narrow, 0.18, trailMaterial);
  }
}
