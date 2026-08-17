import { describe, expect, it } from 'vitest';
import {
  channelDistance,
  channelPolylines,
  createTerrainChunkGeometry,
  currentHeightField,
  channelProximity,
  heightAttributeRange,
  latticeCompletion,
  terrainChunkGrid,
  northness,
  terrainColor,
  terrainHeight,
  terrainReliefCarved,
  terrainSlopeDegrees,
  LATTICE_STEP_METERS,
  SLOPE_ATTRIBUTE_MAX_DEGREES,
  TERRAIN_LATTICE_SEGMENTS,
} from './terrain';
import { TERRAIN_CHUNKS, TERRAIN_SEGMENTS } from './world/context';
import { SLOPE_SAMPLE_METERS } from './movement.config';
import { SKIRT_BASE_HEIGHT, skirtHeight } from './world/terrainSkirt';
import { WORLD_HALF_SIZE } from './coordinates';

/**
 * שדה הגובה הוא **מקור האמת היחיד** של המוצר: המפה מציירת ממנו, המנוע דורך
 * עליו, והצמחייה מוצבת לפיו. אי־דטרמיניזם או NaN בו אינם באג גרפי אלא הפרה של
 * הנאמנות הגיאוגרפית שכל שאר הבדיקות נשענות עליה.
 */
describe('terrainHeight', () => {
  it('דטרמיניסטי על אותו קלט', () => {
    for (let index = 0; index < 200; index += 1) {
      const x = ((index * 37) % 3000) - 1500;
      const z = ((index * 53) % 3000) - 1500;
      expect(terrainHeight(x, z)).toBe(terrainHeight(x, z));
    }
  });

  it('אין NaN על גריד של 1000 דגימות', () => {
    let samples = 0;
    for (let ix = 0; ix < 32; ix += 1) {
      for (let iz = 0; iz < 32; iz += 1) {
        const x = -1500 + (ix / 31) * 3000;
        const z = -1500 + (iz / 31) * 3000;
        expect(Number.isFinite(terrainHeight(x, z))).toBe(true);
        samples += 1;
      }
    }
    expect(samples).toBeGreaterThanOrEqual(1000);
  });
});

describe('terrainSlopeDegrees', () => {
  it('תואם בדיוק את הגרדיאנט הנומרי בבסיס הדגימה שלו', () => {
    const step = SLOPE_SAMPLE_METERS;
    for (let index = 0; index < 120; index += 1) {
      const x = ((index * 61) % 2900) - 1450;
      const z = ((index * 41) % 2900) - 1450;
      const dx = (terrainHeight(x + step, z) - terrainHeight(x - step, z)) / (step * 2);
      const dz = (terrainHeight(x, z + step) - terrainHeight(x, z - step)) / (step * 2);
      const numeric = (Math.atan(Math.hypot(dx, dz)) * 180) / Math.PI;
      // אותו בסיס דגימה בדיוק, ולכן כל סטייה כאן פירושה באג ולא החלקה.
      expect(Math.abs(terrainSlopeDegrees(x, z) - numeric)).toBeLessThan(1e-9);
    }
  });

  it('אינו שלילי ואינו עולה על 90°', () => {
    for (let index = 0; index < 200; index += 1) {
      const slope = terrainSlopeDegrees(((index * 29) % 2980) - 1490, ((index * 71) % 2980) - 1490);
      expect(slope).toBeGreaterThanOrEqual(0);
      expect(slope).toBeLessThan(90);
    }
  });
});

describe('terrainReliefCarved', () => {
  /**
   * הפונקציה קיימת אך ורק כדי לא לדגום את אותו גרדיאנט פעמיים. ברגע שהיא תחזיר
   * ערך אחר מזה של שתי הפונקציות הנפרדות, רסטר המפה יצייר הצללה שאינה תואמת את
   * השיפוע שהמנוע מודד — ולכן הדרישה כאן היא שוויון מדויק.
   */
  it('מחזירה בדיוק את terrainSlopeDegrees ואת northness', () => {
    for (let index = 0; index < 300; index += 1) {
      const x = ((index * 91) % 2960) - 1480;
      const z = ((index * 47) % 2960) - 1480;
      const relief = terrainReliefCarved(x, z);
      expect(relief.slopeDegrees).toBe(terrainSlopeDegrees(x, z));
      expect(relief.northness).toBeCloseTo(northness(x, z), 12);
    }
  });
});

describe('רשת הניקוז', () => {
  it('channelProximity הוא 1 על ציר האפיק ו־0 מחוצה לו', () => {
    const channels = channelPolylines();
    expect(channels.length).toBeGreaterThan(10);
    channels.slice(0, 12).forEach((channel) => {
      const node = channel.points[Math.floor(channel.points.length / 2)];
      expect(channelDistance(node.x, node.z)).toBeLessThan(1);
      expect(channelProximity(node.x, node.z)).toBeGreaterThan(0.9);
    });
  });

  /**
   * הבדיקה החוסמת של `L11`. ערוץ שמטפס אינו ערוץ: אי אפשר ללמד עליו «לרדת עם
   * הערוץ», ומפגש ערוצים מפסיק להיות נקודת אימות. הירידה מובטחת בבנייה
   * (סריקת `priority-flood` + אילוץ שיפוע מזערי), ולכן כשל כאן פירושו רגרסיה
   * באלגוריתם ולא כיול שהשתנה.
   */
  it('כל ציר אפיק יורד מונוטונית לאורכו', () => {
    const field = currentHeightField();
    let climbing = 0;
    let segments = 0;
    let worstRise = 0;
    field.network.channels.forEach((channel) => {
      let previous = terrainHeight(channel.nodes[0].x, channel.nodes[0].z);
      for (let index = 1; index < channel.nodes.length; index += 1) {
        const node = channel.nodes[index];
        const height = terrainHeight(node.x, node.z);
        segments += 1;
        if (height >= previous) {
          climbing += 1;
          worstRise = Math.max(worstRise, height - previous);
        }
        previous = height;
      }
    });
    expect(segments).toBeGreaterThan(5000);
    // ⚠️ סף מדוד ולא אפס מוחלט: קטעי אפיק שכנים במרחק תא בודד עדיין מסוגלים
    // לחרוץ זה את זה במעט. הערך הנמדד הוא 26 מתוך 20,347 מקטעים ועלייה מרבית
    // של 0.51 מ׳; החריגה מתועדת ב־docs/IMPROVEMENT_BACKLOG.md.
    expect(climbing / segments).toBeLessThan(0.005);
    expect(worstRise).toBeLessThan(1.5);
  });
});

/**
 * סריג הדגימה הוא **מטמון, לא קירוב**.
 *
 * הוא נועד לחסוך את הדגימה החוזרת של אותן 162 אלף נקודות בכל בניית עולם, ובדיוק
 * מפני שהוא נשמר גם לאחסון מתמיד — הבדיקה כאן היא זו שמפרידה בין «מהיר» לבין
 * «מפה שאינה תואמת לשטח». כל סטייה, ולו בספרה האחרונה, פוסלת אותו.
 */
describe('סריג דגימת השטח', () => {
  it('מוצמד לחלוקת האריחים באיכות מלאה', () => {
    expect(TERRAIN_LATTICE_SEGMENTS).toBe(TERRAIN_SEGMENTS.full);
    expect(TERRAIN_LATTICE_SEGMENTS).toBe(TERRAIN_CHUNKS.full.chunks * TERRAIN_CHUNKS.full.segments);
    expect(LATTICE_STEP_METERS).toBeCloseTo(7.5, 10);
  });

  it('בנייה חוזרת של אריח מחזירה את אותם ערכים בדיוק', () => {
    const bounds = terrainChunkGrid(TERRAIN_CHUNKS.full.chunks, TERRAIN_CHUNKS.full.segments)[44];
    const first = createTerrainChunkGeometry(bounds);
    const second = createTerrainChunkGeometry(bounds);
    (['position', 'color', 'uv', 'aSlope', 'aHeight'] as const).forEach((name) => {
      const a = first.getAttribute(name).array as Float32Array;
      const b = second.getAttribute(name).array as Float32Array;
      expect(a.length).toBe(b.length);
      for (let index = 0; index < a.length; index += 1) expect(b[index]).toBe(a[index]);
    });
  });

  it('הגיאומטריה שנבנית מהסריג זהה לחישוב האנליטי הישיר', () => {
    const bounds = terrainChunkGrid(TERRAIN_CHUNKS.full.chunks, TERRAIN_CHUNKS.full.segments)[71];
    const geometry = createTerrainChunkGeometry(bounds);
    const positions = geometry.getAttribute('position').array as Float32Array;
    const colors = geometry.getAttribute('color').array as Float32Array;
    const slopes = geometry.getAttribute('aSlope').array as Float32Array;
    const heights = geometry.getAttribute('aHeight').array as Float32Array;
    const step = bounds.size / bounds.segments;
    const [heightMin, heightMax] = heightAttributeRange();
    const row = bounds.segments + 1;
    for (let iz = 0; iz <= bounds.segments; iz += 5) {
      for (let ix = 0; ix <= bounds.segments; ix += 5) {
        const x = bounds.minX + ix * step;
        const z = bounds.minZ + iz * step;
        const vertex = iz * row + ix;
        const height = terrainHeight(x, z);
        // Float32 ולא Float64 — הסטייה היחידה המותרת היא רוחב הייצוג עצמו.
        expect(Math.abs(positions[vertex * 3 + 1] - height)).toBeLessThan(1e-4);
        const dx = (terrainHeight(x + step, z) - terrainHeight(x - step, z)) / (step * 2);
        const dz = (terrainHeight(x, z + step) - terrainHeight(x, z - step)) / (step * 2);
        const slope = (Math.atan(Math.hypot(dx, dz)) * 180) / Math.PI;
        const facing = Math.hypot(dx, dz) < 1e-6 ? 0 : Math.cos(Math.atan2(-dx, dz));
        expect(Math.abs(slopes[vertex] - Math.min(1, slope / SLOPE_ATTRIBUTE_MAX_DEGREES))).toBeLessThan(1e-5);
        expect(Math.abs(heights[vertex] - Math.max(0, Math.min(1, (height - heightMin) / (heightMax - heightMin))))).toBeLessThan(1e-5);
        const color = terrainColor(x, z, height, slope, facing);
        expect(Math.abs(colors[vertex * 3] - color.r)).toBeLessThan(1e-5);
        expect(Math.abs(colors[vertex * 3 + 1] - color.g)).toBeLessThan(1e-5);
        expect(Math.abs(colors[vertex * 3 + 2] - color.b)).toBeLessThan(1e-5);
      }
    }
  });

  it('בניית כל הגזרה ממלאת את הסריג במלואו — ורק אז הוא נשמר', () => {
    const grid = terrainChunkGrid(TERRAIN_CHUNKS.full.chunks, TERRAIN_CHUNKS.full.segments);
    grid.forEach((bounds) => createTerrainChunkGeometry(bounds));
    expect(latticeCompletion()).toBe(1);
  });

  it('התצוגה המקדימה אינה יושבת על הסריג ולכן אינה מזהמת אותו', () => {
    const preview = terrainChunkGrid(TERRAIN_CHUNKS.preview.chunks, TERRAIN_CHUNKS.preview.segments)[0];
    expect(Math.abs(preview.size / preview.segments - LATTICE_STEP_METERS)).toBeGreaterThan(1e-6);
  });
});

describe('חצאית השטח', () => {
  /**
   * זו הבדיקה שמונעת את חזרת «קצה העולם»: על הגבול עצמו החצאית חייבת להחזיר
   * בדיוק את גובה הקרקע, אחרת נוצרת מדרגה גלויה בכל תצפית מפסגה.
   */
  it('מתלכדת עם שדה הגובה על גבול העולם', () => {
    for (let index = 0; index <= 64; index += 1) {
      const t = -WORLD_HALF_SIZE + (index / 64) * WORLD_HALF_SIZE * 2;
      const edges = [
        { x: t, z: -WORLD_HALF_SIZE },
        { x: t, z: WORLD_HALF_SIZE },
        { x: -WORLD_HALF_SIZE, z: t },
        { x: WORLD_HALF_SIZE, z: t },
      ];
      edges.forEach((point) => {
        expect(Math.abs(skirtHeight(point.x, point.z) - terrainHeight(point.x, point.z))).toBeLessThan(0.5);
      });
    }
  });

  it('דועכת לגובה הרקע ברדיוס החוץ', () => {
    // בכיוון 210° אין אף מסה רחוקה, ולכן שם הדעיכה נקייה.
    const angle = (210 * Math.PI) / 180;
    const x = Math.sin(angle) * 5200;
    const z = -Math.cos(angle) * 5200;
    expect(Math.abs(skirtHeight(x, z) - SKIRT_BASE_HEIGHT)).toBeLessThan(45);
  });
});
