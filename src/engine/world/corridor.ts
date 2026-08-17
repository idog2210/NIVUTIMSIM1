import * as THREE from 'three';
import { terrainHeight } from '../terrain';
import type { WorldContext } from './context';

/**
 * מסדרון הכיול — 100 מ׳ מדודים ומסומנים בשטח.
 *
 * המערכת ביקשה מהחניך להקליד «צעדים אישיים ל־100 מטרים», נתון שהוא לא יכול
 * לדעת, והציעה במקומו נוסחה שנגזרת מגובהו — אומדן UX שהאפיון עצמו מסמן כלא־חומר
 * קורס. הדרך שהחניך משתמש בה בשטח היא הליכה על מקטע מדוד וספירה, וזה מה שנבנה
 * כאן: עמודים כל 10 מ׳, שערים בשני הקצוות, ואפס מדים על המסך.
 */

/** גובה עמוד הסימון, במטרים */
const MARKER_HEIGHT = 1.8;

/** גובה שער הקצה, במטרים */
const GATE_HEIGHT = 3.2;

export function buildDrillCorridor(ctx: WorldContext) {
  const corridor = ctx.mission.corridor;
  if (!corridor) return;

  const from = new THREE.Vector3(corridor.from.x, 0, corridor.from.z);
  const to = new THREE.Vector3(corridor.to.x, 0, corridor.to.z);
  const length = from.distanceTo(to);
  const direction = new THREE.Vector3().subVectors(to, from).normalize();
  const side = new THREE.Vector3(-direction.z, 0, direction.x);
  const count = Math.max(1, Math.round(length / corridor.markerSpacingMeters));

  const postGeometry = new THREE.CylinderGeometry(0.09, 0.11, MARKER_HEIGHT, 6);
  const postMaterial = new THREE.MeshStandardMaterial({ color: '#f2e4c0', roughness: 0.7 });
  const posts = new THREE.InstancedMesh(postGeometry, postMaterial, (count + 1) * 2);
  const matrix = new THREE.Matrix4();
  const quaternion = new THREE.Quaternion();
  const scale = new THREE.Vector3(1, 1, 1);
  let index = 0;
  for (let step = 0; step <= count; step += 1) {
    const t = step / count;
    const centre = new THREE.Vector3().lerpVectors(from, to, t);
    // שני עמודים לכל תחנה — אחד מכל צד, כדי שהמסדרון ייקרא כמסדרון ולא כשורת
    // עמודים שאפשר ללכת לצידה.
    [-2.5, 2.5].forEach((offset) => {
      const position = centre.clone().addScaledVector(side, offset);
      position.y = terrainHeight(position.x, position.z) + MARKER_HEIGHT / 2;
      matrix.compose(position, quaternion, scale);
      posts.setMatrixAt(index, matrix);
      index += 1;
    });
  }
  posts.count = index;
  posts.instanceMatrix.needsUpdate = true;
  posts.castShadow = true;
  posts.receiveShadow = true;
  posts.computeBoundingSphere();
  ctx.registry.addMesh(posts);
  ctx.scene.add(posts);

  // שערי הקצה: אדום בהתחלה, ירוק בסוף — כדי שרגע ההתחלה ורגע הסיום יהיו
  // חד־משמעיים גם בלי מד מרחק על המסך.
  [{ point: from, color: '#a8302a' }, { point: to, color: '#3f6b3a' }].forEach((gate) => {
    const geometry = new THREE.BoxGeometry(6.4, 0.34, 0.34);
    const material = new THREE.MeshStandardMaterial({ color: gate.color, roughness: 0.6 });
    const bar = new THREE.Mesh(geometry, material);
    const position = gate.point.clone();
    position.y = terrainHeight(position.x, position.z) + GATE_HEIGHT;
    bar.position.copy(position);
    bar.lookAt(position.clone().add(direction));
    bar.castShadow = true;
    ctx.registry.addMesh(bar);
    ctx.scene.add(bar);
  });
}
