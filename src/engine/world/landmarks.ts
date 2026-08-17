import * as THREE from 'three';
import { landmarks } from '../../content/terrainFeatures';
import { terrainHeight } from '../terrain';
import type { WorldContext } from './context';

/* --- פרופיל מגדל האבן. מיוצא כאן כדי שמיקום החלונות ייגזר ממנו ולא יוקלד ידנית --- */
export const TOWER_RADIAL_SEGMENTS = 16;
const TOWER_BASE_RADIUS = 7.5;
const TOWER_TOP_RADIUS = 5.5;
const TOWER_HEIGHT = 22;
/** גובה מרכז החלונות מעל בסיס המגדל, במטרים */
const TOWER_WINDOW_HEIGHT = 14.5;
/** כמה החלון בולט ממישור הפאה, במטרים. גדול פי ~20 מרזולוציית העומק ב־150 מ׳ */
const TOWER_WINDOW_RELIEF = 0.08;

/** רדיוס דופן המגדל בגובה h מעל בסיסו */
const towerRadiusAt = (h: number) =>
  TOWER_BASE_RADIUS + (TOWER_TOP_RADIUS - TOWER_BASE_RADIUS) * (h / TOWER_HEIGHT);

/**
 * כל העוגנים נבנים מרשומות `landmarks` שב־src/content/terrainFeatures.ts, ולא
 * מקואורדינטות ליטרליות בתוך המנוע. מקור אמת אחד: המפה מציירת מאותן רשומות,
 * ומבחן כיסוי קו־הראייה מודד מהן (scripts/checks/landmarks.ts).
 */
export function buildLandmarks(ctx: WorldContext) {
  const group = new THREE.Group();
  const stone = new THREE.MeshStandardMaterial({
    color: '#a79d88',
    roughness: 0.93,
    map: ctx.textures.load('./assets/textures/terrain/albedo.jpg', 2.2, 2.2, true),
    normalMap: ctx.textures.load('./assets/textures/terrain/normal.jpg', 2.2, 2.2),
    normalScale: new THREE.Vector2(0.6, 0.6),
  });
  ctx.registry.add(stone);

  landmarks.forEach((landmark) => {
    const { x, z } = landmark.position;
    const base = terrainHeight(x, z);
    switch (landmark.kind) {
      case 'stone-tower': addStoneTower(ctx, group, stone, x, z, base); break;
      case 'signal-mast': addSignalMast(ctx, group, x, z, base); break;
      case 'lattice-pylon': addLatticePylon(ctx, group, x, z, base); break;
      case 'water-tower': addWaterTower(ctx, group, x, z, base); break;
      case 'lookout-tower': addLookoutTower(ctx, group, x, z, base); break;
      case 'kiln-chimney': addKilnChimney(ctx, group, x, z, base); break;
      case 'silo': addSilo(ctx, group, x, z, base); break;
      case 'ruin': addRuin(ctx, group, stone, x, z, base); break;
      case 'cistern': addCistern(ctx, group, stone, x, z, base); break;
      case 'cairn': addCairn(ctx, group, stone, x, z, base, landmark.apexHeight); break;
      case 'survey-pillar': addSurveyPillar(ctx, group, x, z); break;
      case 'marker-post': addMarkerPost(ctx, group, x, z, base); break;
    }
  });

  ctx.scene.add(group);
}

/** רושם mesh לפירוק ומוסיף אותו לקבוצה */
function attach(ctx: WorldContext, group: THREE.Group, ...meshes: THREE.Mesh[]) {
  meshes.forEach((mesh) => {
    ctx.registry.addMesh(mesh);
    group.add(mesh);
  });
}

function addStoneTower(ctx: WorldContext, group: THREE.Group, stone: THREE.Material, x: number, z: number, base: number) {
  // 16 מקטעים רדיאליים עם thetaStart של חצי מקטע: מרכזי הפאות נופלים בדיוק על
  // 0°, 90°, 180° ו־270°, שהם הכיוונים שבהם יושבים החלונות.
  const tower = new THREE.Mesh(
    new THREE.CylinderGeometry(TOWER_TOP_RADIUS, TOWER_BASE_RADIUS, TOWER_HEIGHT, TOWER_RADIAL_SEGMENTS, 1, false, Math.PI / TOWER_RADIAL_SEGMENTS),
    stone,
  );
  tower.position.set(x, base + TOWER_HEIGHT / 2, z);
  tower.castShadow = true;
  tower.receiveShadow = true;
  const roof = new THREE.Mesh(new THREE.ConeGeometry(7.8, 5.2, TOWER_RADIAL_SEGMENTS), new THREE.MeshStandardMaterial({ color: '#4b3b2e', roughness: 0.9 }));
  roof.position.set(x, base + 24.6, z);
  roof.castShadow = true;
  attach(ctx, group, tower, roof);

  const windowMaterial = new THREE.MeshStandardMaterial({ color: '#171b18', roughness: 0.38, metalness: 0.15 });
  const windowDepth = 0.35;
  /**
   * מישור הפאה במרכזה רחוק מהציר ב־R·cos(π/n) ולא ב־R. קודם לכן החלונות הוצבו
   * ברדיוס 5.55 קבוע בעוד הפאה באותו גובה יושבת ב־6.03 — כלומר הם היו קבורים
   * בתוך הקיר האטום ולא רונדרו כלל.
   */
  const wallRadiusAtWindow = towerRadiusAt(TOWER_WINDOW_HEIGHT) * Math.cos(Math.PI / TOWER_RADIAL_SEGMENTS);
  const windowCentreRadius = wallRadiusAtWindow - windowDepth / 2 + TOWER_WINDOW_RELIEF;
  for (let i = 0; i < 4; i += 1) {
    const angle = i * Math.PI / 2;
    const windowMesh = new THREE.Mesh(new THREE.BoxGeometry(1.5, 2.5, windowDepth), windowMaterial);
    windowMesh.position.set(
      x + Math.sin(angle) * windowCentreRadius,
      base + TOWER_WINDOW_HEIGHT,
      z + Math.cos(angle) * windowCentreRadius,
    );
    windowMesh.rotation.y = angle;
    windowMesh.castShadow = true;
    attach(ctx, group, windowMesh);
  }
}

/** תורן שידור: הגוף הדק והגבוה ביותר בעולם, עם פנס אדום בראשו */
function addSignalMast(ctx: WorldContext, group: THREE.Group, x: number, z: number, base: number) {
  const metal = new THREE.MeshStandardMaterial({ color: '#6d7473', metalness: 0.72, roughness: 0.38 });
  const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.56, 44, 10), metal);
  mast.position.set(x, base + 22, z);
  mast.castShadow = true;
  const beacon = new THREE.Mesh(new THREE.SphereGeometry(0.82, 16, 12), new THREE.MeshStandardMaterial({ color: '#d35339', emissive: '#b32f20', emissiveIntensity: 2.2 }));
  beacon.position.set(x, base + 44, z);
  const beaconLight = new THREE.PointLight('#ff593e', 8, 75, 2);
  beaconLight.position.copy(beacon.position);
  attach(ctx, group, mast, beacon);
  group.add(beaconLight);
  ctx.registry.add(beaconLight);
}

/** עמוד סריג משולש — צללית פתוחה ומשולשת, שונה לחלוטין מגליל אטום */
function addLatticePylon(ctx: WorldContext, group: THREE.Group, x: number, z: number, base: number) {
  const metal = new THREE.MeshStandardMaterial({ color: '#8d9490', metalness: 0.55, roughness: 0.52 });
  const height = 27;
  const spreadBottom = 3.2;
  const spreadTop = 0.9;
  for (let i = 0; i < 3; i += 1) {
    const angle = (i / 3) * Math.PI * 2;
    const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.24, height, 6), metal);
    const tilt = Math.atan2(spreadBottom - spreadTop, height);
    leg.position.set(
      x + Math.cos(angle) * (spreadBottom + spreadTop) / 2,
      base + height / 2,
      z + Math.sin(angle) * (spreadBottom + spreadTop) / 2,
    );
    leg.rotation.z = -Math.cos(angle) * tilt;
    leg.rotation.x = Math.sin(angle) * tilt;
    leg.castShadow = true;
    attach(ctx, group, leg);
  }
  // ארבע חישוקים אופקיים; מספיקים כדי שהצללית תיקרא כסריג ולא כשלושה מוטות.
  for (let level = 1; level <= 4; level += 1) {
    const t = level / 5;
    const radius = spreadBottom + (spreadTop - spreadBottom) * t;
    const ring = new THREE.Mesh(new THREE.TorusGeometry(radius, 0.09, 5, 3), metal);
    ring.position.set(x, base + height * t, z);
    ring.rotation.x = Math.PI / 2;
    ring.castShadow = true;
    attach(ctx, group, ring);
  }
  const crossArm = new THREE.Mesh(new THREE.BoxGeometry(9, 0.34, 0.34), metal);
  crossArm.position.set(x, base + height - 1.6, z);
  crossArm.castShadow = true;
  attach(ctx, group, crossArm);
}

/** מגדל מים: מכל גלילי רחב על ארבע רגליים דקות — צללית "פטרייה" ייחודית */
function addWaterTower(ctx: WorldContext, group: THREE.Group, x: number, z: number, base: number) {
  const legMaterial = new THREE.MeshStandardMaterial({ color: '#7f857f', metalness: 0.4, roughness: 0.6 });
  const tankMaterial = new THREE.MeshStandardMaterial({ color: '#b7bcae', metalness: 0.25, roughness: 0.62 });
  const legHeight = 18;
  for (let i = 0; i < 4; i += 1) {
    const angle = (i / 4) * Math.PI * 2 + Math.PI / 4;
    const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.3, legHeight, 6), legMaterial);
    leg.position.set(x + Math.cos(angle) * 2.4, base + legHeight / 2, z + Math.sin(angle) * 2.4);
    leg.castShadow = true;
    attach(ctx, group, leg);
  }
  const tank = new THREE.Mesh(new THREE.CylinderGeometry(4.3, 4.3, 6, 14), tankMaterial);
  tank.position.set(x, base + legHeight + 3, z);
  tank.castShadow = true;
  tank.receiveShadow = true;
  const cap = new THREE.Mesh(new THREE.ConeGeometry(4.5, 2, 14), tankMaterial);
  cap.position.set(x, base + legHeight + 7, z);
  cap.castShadow = true;
  attach(ctx, group, tank, cap);
}

/** מגדל תצפית: מסגרת עץ פתוחה ומתחדדת עם תא סגור בראשה */
function addLookoutTower(ctx: WorldContext, group: THREE.Group, x: number, z: number, base: number) {
  const timber = new THREE.MeshStandardMaterial({ color: '#7a6244', roughness: 0.94 });
  const cabin = new THREE.MeshStandardMaterial({ color: '#5d4f3a', roughness: 0.9 });
  const height = 22;
  for (let i = 0; i < 4; i += 1) {
    const angle = (i / 4) * Math.PI * 2 + Math.PI / 4;
    const leg = new THREE.Mesh(new THREE.BoxGeometry(0.42, height, 0.42), timber);
    const spread = 2.9;
    leg.position.set(x + Math.cos(angle) * spread * 0.6, base + height / 2, z + Math.sin(angle) * spread * 0.6);
    leg.rotation.z = -Math.cos(angle) * 0.075;
    leg.rotation.x = Math.sin(angle) * 0.075;
    leg.castShadow = true;
    attach(ctx, group, leg);
  }
  for (let level = 1; level <= 3; level += 1) {
    const brace = new THREE.Mesh(new THREE.BoxGeometry(5.4, 0.3, 0.3), timber);
    brace.position.set(x, base + (height / 4) * level, z);
    brace.rotation.y = level * 0.9;
    brace.castShadow = true;
    attach(ctx, group, brace);
  }
  const cab = new THREE.Mesh(new THREE.BoxGeometry(4.6, 3, 4.6), cabin);
  cab.position.set(x, base + height + 1.5, z);
  cab.castShadow = true;
  const roof = new THREE.Mesh(new THREE.ConeGeometry(3.9, 1.6, 4), cabin);
  roof.position.set(x, base + height + 3.8, z);
  roof.rotation.y = Math.PI / 4;
  roof.castShadow = true;
  attach(ctx, group, cab, roof);
}

/** ארובת כבשן סיד: גליל דק מאוד ומתחדד — צללית "מחט" */
function addKilnChimney(ctx: WorldContext, group: THREE.Group, x: number, z: number, base: number) {
  const brick = new THREE.MeshStandardMaterial({ color: '#8a5f45', roughness: 0.95 });
  const chimney = new THREE.Mesh(new THREE.CylinderGeometry(0.85, 2.1, 25, 12), brick);
  chimney.position.set(x, base + 12.5, z);
  chimney.castShadow = true;
  chimney.receiveShadow = true;
  const collar = new THREE.Mesh(new THREE.CylinderGeometry(1.15, 1.15, 1, 12), brick);
  collar.position.set(x, base + 25.5, z);
  collar.castShadow = true;
  // בסיס הכבשן עצמו — גוש נמוך שמסביר את הארובה ונראה מקרוב
  const kiln = new THREE.Mesh(new THREE.CylinderGeometry(4.2, 4.8, 3.2, 12), brick);
  kiln.position.set(x + 5, base + 1.6, z + 2);
  kiln.castShadow = true;
  kiln.receiveShadow = true;
  attach(ctx, group, chimney, collar, kiln);
}

/** ממגורת תבואה: גליל רחב ובהיר עם גג חרוטי — צללית "חבית" */
function addSilo(ctx: WorldContext, group: THREE.Group, x: number, z: number, base: number) {
  const shell = new THREE.MeshStandardMaterial({ color: '#c9c6b4', metalness: 0.18, roughness: 0.66 });
  const roofMaterial = new THREE.MeshStandardMaterial({ color: '#6f6a5a', metalness: 0.3, roughness: 0.55 });
  const body = new THREE.Mesh(new THREE.CylinderGeometry(4.6, 4.6, 21, 16), shell);
  body.position.set(x, base + 10.5, z);
  body.castShadow = true;
  body.receiveShadow = true;
  const roof = new THREE.Mesh(new THREE.ConeGeometry(5, 5, 16), roofMaterial);
  roof.position.set(x, base + 23.5, z);
  roof.castShadow = true;
  // סולם צד: פס אנכי כהה שמבחין את הממגורה ממגדל מים גם מקרוב
  const ladder = new THREE.Mesh(new THREE.BoxGeometry(0.16, 20, 0.5), roofMaterial);
  ladder.position.set(x + 4.65, base + 10.5, z);
  ladder.castShadow = true;
  attach(ctx, group, body, roof, ladder);
}

/** חורבה: ארבעה קטעי קיר שבורים בגבהים שונים, עם עץ בודד גבוה לצידם */
function addRuin(ctx: WorldContext, group: THREE.Group, stone: THREE.Material, x: number, z: number, base: number) {
  const walls = [
    { dx: -4, dz: -3.5, width: 8.5, height: 2.4, rotation: 0 },
    { dx: 4.2, dz: 0, width: 7, height: 1.6, rotation: Math.PI / 2 },
    { dx: -1.5, dz: 4, width: 5.5, height: 2.1, rotation: 0.1 },
    { dx: -4.6, dz: 0.8, width: 4.2, height: 1.1, rotation: Math.PI / 2 },
  ];
  walls.forEach((wall) => {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(wall.width, wall.height, 0.7), stone);
    mesh.position.set(x + wall.dx, base + wall.height / 2, z + wall.dz);
    mesh.rotation.y = wall.rotation;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    attach(ctx, group, mesh);
  });
  addLoneTree(ctx, group, x + 9, z - 6, terrainHeight(x + 9, z - 6), 15);
}

/** בור מים: טבעת אבן נמוכה, ולצידה העץ הבודד שהוא מה שנראה מרחוק */
function addCistern(ctx: WorldContext, group: THREE.Group, stone: THREE.Material, x: number, z: number, base: number) {
  const ring = new THREE.Mesh(new THREE.TorusGeometry(2.5, 0.5, 8, 18), stone);
  ring.position.set(x, base + 0.45, z);
  ring.rotation.x = Math.PI / 2;
  ring.castShadow = true;
  ring.receiveShadow = true;
  const water = new THREE.Mesh(
    new THREE.CircleGeometry(2.2, 18),
    new THREE.MeshStandardMaterial({ color: '#2f4a4a', roughness: 0.22, metalness: 0.1 }),
  );
  water.position.set(x, base + 0.12, z);
  water.rotation.x = -Math.PI / 2;
  attach(ctx, group, ring, water);
  addLoneTree(ctx, group, x + 6.5, z + 4, terrainHeight(x + 6.5, z + 4), 17);
}

/** עץ בודד גבוה — הפרט שנראה מרחוק בחורבה ובבור המים */
function addLoneTree(ctx: WorldContext, group: THREE.Group, x: number, z: number, base: number, height: number) {
  const trunkHeight = height * 0.45;
  const trunk = new THREE.Mesh(
    new THREE.CylinderGeometry(0.36, 0.62, trunkHeight, 9),
    new THREE.MeshStandardMaterial({ color: '#6f5d47', roughness: 0.95 }),
  );
  trunk.position.set(x, base + trunkHeight / 2, z);
  trunk.castShadow = true;
  const crown = new THREE.Mesh(
    new THREE.SphereGeometry(height * 0.29, 12, 9),
    new THREE.MeshStandardMaterial({ color: '#4e6540', roughness: 0.9, flatShading: true }),
  );
  crown.position.set(x, base + height - height * 0.27, z);
  crown.scale.set(1.15, 0.86, 1.15);
  crown.castShadow = true;
  attach(ctx, group, trunk, crown);
}

/**
 * עמוד הסימון שמסמן את יעד 02. גובהו 3.2 מ׳ נבחר במדידת קו־ראייה: הוא נראה
 * מ־236 מ׳ מתוך רגל של 242 מ׳, כלומר החניך מזהה את היעד בעין הרבה לפני שהמערכת
 * מודיעה לו שהגיע.
 */
function addMarkerPost(ctx: WorldContext, group: THREE.Group, x: number, z: number, base: number) {
  const post = new THREE.Mesh(
    new THREE.CylinderGeometry(0.13, 0.17, 3.2, 8),
    new THREE.MeshStandardMaterial({ color: '#e4dcc6', roughness: 0.9 }),
  );
  post.position.set(x, base + 1.6, z);
  post.castShadow = true;
  const plate = new THREE.Mesh(
    new THREE.BoxGeometry(0.9, 0.62, 0.09),
    new THREE.MeshStandardMaterial({ color: '#b8442a', roughness: 0.72 }),
  );
  plate.position.set(x, base + 3.05, z);
  plate.castShadow = true;
  // שלוש רגליים נמוכות: הצללית משולשת ולכן מובחנת מהתורן ומעמוד הציון.
  for (let i = 0; i < 3; i += 1) {
    const angle = (i / 3) * Math.PI * 2;
    const leg = new THREE.Mesh(
      new THREE.CylinderGeometry(0.07, 0.07, 1.9, 6),
      new THREE.MeshStandardMaterial({ color: '#7d6a4e', roughness: 0.95 }),
    );
    leg.position.set(x + Math.cos(angle) * 0.42, base + 0.9, z + Math.sin(angle) * 0.42);
    leg.rotation.z = Math.cos(angle) * 0.24;
    leg.rotation.x = -Math.sin(angle) * 0.24;
    leg.castShadow = true;
    attach(ctx, group, leg);
  }
  attach(ctx, group, post, plate);
}

/**
 * גל אבנים (ג׳ל) עם מוט סימון. גובה הקודקוד מגיע מהרשומה שב־terrainFeatures,
 * כך שמבחן קו־הראייה מודד בדיוק את מה שנבנה בפועל.
 */
function addCairn(ctx: WorldContext, group: THREE.Group, stone: THREE.Material, x: number, z: number, base: number, apexHeight: number) {
  const pile = new THREE.Mesh(new THREE.ConeGeometry(2.3, 3.4, 9), stone);
  pile.position.set(x, base + 1.7, z);
  pile.castShadow = true;
  pile.receiveShadow = true;
  // המוט נמתח כך שראשו יעמוד בדיוק על גובה הקודקוד שהוצהר בנתונים.
  const postTop = apexHeight;
  const postLength = Math.max(1.4, postTop - 2.4);
  const post = new THREE.Mesh(
    new THREE.CylinderGeometry(0.16, 0.2, postLength, 8),
    new THREE.MeshStandardMaterial({ color: '#6d5a42', roughness: 0.95 }),
  );
  post.position.set(x, base + postTop - postLength / 2, z);
  post.castShadow = true;
  const band = new THREE.Mesh(
    new THREE.CylinderGeometry(0.34, 0.34, 1.1, 10),
    new THREE.MeshStandardMaterial({ color: '#c9502f', roughness: 0.7 }),
  );
  band.position.set(x, base + postTop - 0.6, z);
  band.castShadow = true;
  attach(ctx, group, pile, post, band);
}

/**
 * עמוד ציון ליד נקודת העמידה של 01a — מאשר לחניך שהוא עומד על נקודה מסומנת במפה.
 *
 * העמוד מוסט 1.6 מ׳ הצידה מהקואורדינטה עצמה. החניך מתחיל **בדיוק** על הנקודה
 * המסומנת, ועמוד שנבנה שם נבנה בתוך המצלמה: הוא נחתך במישור החיתוך הקרוב ומופיע
 * כמשטח שטוח שחוסם את מחצית התמונה בכל הבטה מטה. ההסטה קטנה מדיוק העמידה על
 * נקודה בשטח, ובה החניך עומד **ליד** העמוד — כפי שעומדים ליד עמוד ציון אמיתי.
 */
const SURVEY_PILLAR_OFFSET_METERS = 1.6;

function addSurveyPillar(ctx: WorldContext, group: THREE.Group, x: number, z: number) {
  const px = x + SURVEY_PILLAR_OFFSET_METERS;
  const pz = z + SURVEY_PILLAR_OFFSET_METERS * 0.4;
  const ground = terrainHeight(px, pz);
  const pillar = new THREE.Mesh(
    new THREE.CylinderGeometry(0.24, 0.32, 1.3, 16),
    new THREE.MeshStandardMaterial({ color: '#cfc6b0', roughness: 0.88 }),
  );
  pillar.position.set(px, ground + 0.6, pz);
  pillar.castShadow = true;
  pillar.receiveShadow = true;
  const cap = new THREE.Mesh(
    new THREE.CylinderGeometry(0.3, 0.3, 0.12, 16),
    new THREE.MeshStandardMaterial({ color: '#8d5a3c', roughness: 0.6, metalness: 0.2 }),
  );
  cap.position.set(px, ground + 1.31, pz);
  attach(ctx, group, pillar, cap);
}
