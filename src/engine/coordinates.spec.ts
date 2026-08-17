import { describe, expect, it } from 'vitest';
import {
  WORLD_HALF_SIZE,
  azimuthBetween,
  clampToWorld,
  gridToMagnetic,
  magneticToGrid,
  mapToWorld,
  nizCentre,
  nizToString,
  smallestAngleDifference,
  worldToMap,
} from './coordinates';

/**
 * ליבת הגיאומטריה שהמוצר **מלמד**.
 *
 * שגיאת סימן אחת כאן תלמד קורס שלם אזימוטים הפוכים, ואף אחד לא ישים לב עד
 * שחניך ילך בשטח האמיתי לכיוון ההפוך. הבדיקות נועלות את ההתנהגות הקיימת בלבד;
 * הן אינן קובעות ערכי הוראה — כל סף שמקורו בחומר הקורס מסומן בקוד כלא־מאומת.
 */
describe('azimuthBetween — שמונה כיווני שמיים', () => {
  const origin = { x: 0, z: 0 };
  const cases: [string, { x: number; z: number }, number][] = [
    ['צפון', { x: 0, z: -1 }, 0],
    ['צפון־מזרח', { x: 1, z: -1 }, 45],
    ['מזרח', { x: 1, z: 0 }, 90],
    ['דרום־מזרח', { x: 1, z: 1 }, 135],
    ['דרום', { x: 0, z: 1 }, 180],
    ['דרום־מערב', { x: -1, z: 1 }, 225],
    ['מערב', { x: -1, z: 0 }, 270],
    ['צפון־מערב', { x: -1, z: -1 }, 315],
  ];
  it.each(cases)('%s', (_name, point, expected) => {
    expect(azimuthBetween(origin, point)).toBeCloseTo(expected, 2);
  });

  it('היפוך סימן ב־x שובר את הבדיקה', () => {
    // תיעוד כוונה: אם מישהו יהפוך את הסימן, המזרח יהפוך למערב וזה ייתפס כאן.
    expect(azimuthBetween(origin, { x: 1, z: 0 })).not.toBeCloseTo(270, 2);
  });
});

describe('smallestAngleDifference', () => {
  it('גולש נכון סביב 0/360', () => {
    expect(smallestAngleDifference(359, 1)).toBe(2);
    expect(smallestAngleDifference(1, 359)).toBe(2);
  });
  it('לעולם אינו עולה על 180', () => {
    for (let a = 0; a < 360; a += 7) {
      for (let b = 0; b < 360; b += 11) {
        expect(smallestAngleDifference(a, b)).toBeLessThanOrEqual(180);
      }
    }
  });
});

describe('הפרש הצפונים — מוסכמת הסימן', () => {
  it('gridToMagnetic ו־magneticToGrid הפוכות זו לזו', () => {
    for (let azimuth = 0; azimuth < 360; azimuth += 13) {
      for (const declination of [-12, -5, 0, 5, 12]) {
        const roundTrip = magneticToGrid(gridToMagnetic(azimuth, declination), declination);
        expect(roundTrip).toBeCloseTo(azimuth, 6);
      }
    }
  });
  it('הצהרה חיובית מקטינה את קריאת המצפן', () => {
    expect(gridToMagnetic(100, 5)).toBeCloseTo(95, 6);
  });
});

describe('הלוך־חזור mapToWorld ∘ worldToMap', () => {
  it('מדויק עד 0.001 מ׳', () => {
    for (let x = -480; x <= 480; x += 97) {
      for (let z = -480; z <= 480; z += 89) {
        const mapped = worldToMap({ x, z }, 700, 700);
        const back = mapToWorld(mapped.x, mapped.y, 700, 700);
        expect(back.x).toBeCloseTo(x, 3);
        expect(back.z).toBeCloseTo(z, 3);
      }
    }
  });
});

describe('clampToWorld', () => {
  it('חוסם בגבול פחות השוליים', () => {
    expect(clampToWorld({ x: 9999, z: -9999 })).toEqual({ x: WORLD_HALF_SIZE - 8, z: -(WORLD_HALF_SIZE - 8) });
  });
  it('אינו נוגע בנקודה שבתוך הגבולות', () => {
    expect(clampToWorld({ x: 12, z: -34 })).toEqual({ x: 12, z: -34 });
  });
});

describe('נ.צ.', () => {
  it('מרכז התא חוזר לתוך אותו תא', () => {
    for (const point of [{ x: 0, z: 0 }, { x: 245, z: -230 }, { x: -472, z: 362 }]) {
      const niz = nizToString(point);
      const centre = nizCentre(niz);
      expect(centre).not.toBeNull();
      // נ.צ. בן שש ספרות מזהה תא של 100 מ׳, ולכן המרכז רחוק לכל היותר 71 מ׳.
      expect(Math.hypot(centre!.x - point.x, centre!.z - point.z)).toBeLessThanOrEqual(71);
    }
  });
  it('דוחה מחרוזת שאינה בפורמט', () => {
    expect(nizCentre('12345')).toBeNull();
    expect(nizCentre('abcdef')).toBeNull();
  });
});
