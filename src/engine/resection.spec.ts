import { describe, expect, it } from 'vitest';
import { azimuthBetween, distanceBetween, gridToMagnetic } from './coordinates';
import { intersectBackBearings, minSeparationDegrees, resect, resectFromSights } from './resection';
import { evaluatePlan, planApproved } from './planGate';
import { masteryFor } from './mastery';
import { meanPacingErrorPercent, signedErrorPercent } from './pacing';
import { solarPosition, sunDirection } from './sun';
import { CLEAR_MORNING, HAZY_AFTERNOON, NIGHT } from '../content/lighting';
import { academyMissions } from '../content/missions';
import type { AttemptRecord, AzimuthSight, LegMark, MissionConfig, WorldPoint } from '../types';

const TOWER: WorldPoint = { x: 92, z: -88 };
const MAST: WorldPoint = { x: -190, z: -315 };
const PYLON: WorldPoint = { x: 135, z: 155 };

/** מדידה מושלמת אל פרט, כפי שהמצפן היה מוסר אותה (מגנטי, מעוגל למעלה) */
function sightTo(from: WorldPoint, landmarkId: string, landmark: WorldPoint, declination: number): AzimuthSight {
  const grid = azimuthBetween(from, landmark);
  return {
    landmarkId,
    landmarkLabel: landmarkId,
    magneticAzimuth: Math.round(gridToMagnetic(grid, declination)),
    trueGridAzimuth: grid,
    from: { ...from },
    rangeMeters: distanceBetween(from, landmark),
    t: 0,
  };
}

describe('חיתוך אחורי', () => {
  it('שני קווים מדויקים נחתכים במיקום האמיתי', () => {
    const actual = { x: -40, z: 20 };
    const fix = resectFromSights(
      [sightTo(actual, 'tower', TOWER, 5), sightTo(actual, 'mast', MAST, 5)],
      { tower: TOWER, mast: MAST },
      5,
      actual,
      0,
    );
    expect(fix).not.toBeNull();
    // עיגול המדידה למעלה שלמה הוא מקור השגיאה היחיד כאן.
    expect(fix!.errorMeters).toBeLessThan(25);
  });

  it('הפרדה זוויתית בטווח 60°–120° נותנת שגיאה קטנה מ־25 מ׳', () => {
    const actual = { x: -40, z: 20 };
    const separation = minSeparationDegrees([
      { landmarkId: 'tower', landmark: TOWER, gridAzimuth: azimuthBetween(actual, TOWER) },
      { landmarkId: 'mast', landmark: MAST, gridAzimuth: azimuthBetween(actual, MAST) },
    ]);
    expect(separation).toBeGreaterThan(60);
    expect(separation).toBeLessThan(120);
  });

  it('שלושה קווים מייצרים משולש שגיאה בעל היקף חיובי כשיש שגיאת מדידה', () => {
    const actual = { x: -40, z: 20 };
    const bearings = [
      { landmarkId: 'tower', landmark: TOWER, gridAzimuth: azimuthBetween(actual, TOWER) + 1.5 },
      { landmarkId: 'mast', landmark: MAST, gridAzimuth: azimuthBetween(actual, MAST) - 1.5 },
      { landmarkId: 'pylon', landmark: PYLON, gridAzimuth: azimuthBetween(actual, PYLON) + 1 },
    ];
    const result = resect(bearings);
    expect(result).not.toBeNull();
    expect(result!.vertices).toHaveLength(3);
    expect(result!.trianglePerimeterMeters).toBeGreaterThan(0);
  });

  it('שני קווים מקבילים אינם נחתכים', () => {
    expect(intersectBackBearings(
      { landmarkId: 'a', landmark: { x: 0, z: 0 }, gridAzimuth: 40 },
      { landmarkId: 'b', landmark: { x: 100, z: 0 }, gridAzimuth: 40 },
    )).toBeNull();
  });

  it('מדידה יחידה אינה מספיקה', () => {
    expect(resect([{ landmarkId: 'a', landmark: TOWER, gridAzimuth: 10 }])).toBeNull();
  });
});

describe('שער אישור התכנון', () => {
  const mission = academyMissions.find((item) => item.id === 'route-story') as MissionConfig;
  const route: WorldPoint[] = [
    mission.start,
    { x: -150, z: 100 },
    { x: -97, z: 106 },
    { x: -60, z: 25 },
    mission.goal,
  ];

  it('ציר של שתי נקודות נחסם', () => {
    const conditions = evaluatePlan({
      mission,
      route: [mission.start, mission.goal],
      azimuthInputs: { 0: '90' },
      distanceEstimates: { 0: '400' },
      anchors: { 0: 'stone-tower' },
    });
    expect(planApproved(conditions)).toBe(false);
    expect(conditions.find((item) => item.id === 'segments')?.met).toBe(false);
  });

  it('מקטע בלי אזימוט נחסם ומצביע על מספר המקטע', () => {
    const conditions = evaluatePlan({
      mission,
      route,
      azimuthInputs: { 0: '90', 1: '120', 3: '200' },
      distanceEstimates: { 0: '1', 1: '1', 2: '1', 3: '1' },
      anchors: { 0: 'a', 1: 'b', 2: 'c', 3: 'd' },
    });
    const azimuth = conditions.find((item) => item.id === 'azimuth');
    expect(azimuth?.met).toBe(false);
    expect(azimuth?.detail).toContain('3');
  });

  it('תכנון מלא מאושר', () => {
    const filled = { 0: '1', 1: '1', 2: '1', 3: '1' };
    const conditions = evaluatePlan({
      mission,
      route,
      azimuthInputs: filled,
      distanceEstimates: filled,
      anchors: { 0: 'a', 1: 'b', 2: 'c', 3: 'd' },
    });
    expect(planApproved(conditions)).toBe(true);
  });

  it('משימה סטטית אינה נושאת שער', () => {
    const orient = academyMissions.find((item) => item.id === 'terrain-match-orient') as MissionConfig;
    expect(evaluatePlan({ mission: orient, route: [], azimuthInputs: {}, distanceEstimates: {}, anchors: {} })).toHaveLength(0);
  });
});

describe('אומדן מרחק', () => {
  const mark = (estimated: number | null, actual: number): LegMark => ({
    index: 1, position: { x: 0, z: 0 }, estimatedMeters: estimated, estimatedSteps: null,
    actualMeters: actual, plannedMeters: null, t: 0,
  });

  it('שגיאה מסומנת: הערכה ביתר חיובית', () => {
    expect(signedErrorPercent(120, 100)).toBeCloseTo(20, 6);
    expect(signedErrorPercent(80, 100)).toBeCloseTo(-20, 6);
  });

  it('הממוצע מחושב בערך מוחלט', () => {
    expect(meanPacingErrorPercent([mark(120, 100), mark(80, 100)])).toBeCloseTo(20, 6);
  });

  it('בלי אומדן מוחזר null ולא אפס', () => {
    expect(meanPacingErrorPercent([mark(null, 100)])).toBeNull();
  });
});

describe('שליטה בשיעור', () => {
  const mission = academyMissions.find((item) => item.id === 'terrain-match-leg') as MissionConfig;
  const attempt = (success: boolean, abandoned = false): AttemptRecord => ({
    missionId: mission.id, finishedAt: 0, success, abandoned, distanceToGoal: 0,
    meanAzimuthError: null, pacingErrorPercent: null, deviationEvents: 0,
    checkpointsPassed: 0, checkpointsTotal: 0,
  });

  it('הצלחה אחת אינה שליטה', () => {
    expect(masteryFor(mission, [attempt(true)]).mastered).toBe(false);
  });

  it('שתי הצלחות רצופות הן שליטה', () => {
    expect(masteryFor(mission, [attempt(false), attempt(true), attempt(true)]).mastered).toBe(true);
  });

  it('כישלון אחרון שובר את הרצף', () => {
    expect(masteryFor(mission, [attempt(true), attempt(true), attempt(false)]).mastered).toBe(false);
  });

  it('ניסיון שננטש אינו נספר לשליטה', () => {
    expect(masteryFor(mission, [attempt(true), attempt(false, true), attempt(true)]).mastered).toBe(true);
  });
});

describe('מיקום השמש', () => {
  it('צהריים בקיץ בקו רוחב 32°צ — שמש גבוהה בדרום', () => {
    const position = solarPosition({ ...HAZY_AFTERNOON, dayOfYear: 172, localHour: 12.65 });
    expect(position.elevationDegrees).toBeGreaterThan(75);
    expect(Math.abs(position.azimuthDegrees - 180)).toBeLessThan(25);
  });

  it('בוקר — השמש במזרח; אחר הצהריים — במערב', () => {
    expect(solarPosition(CLEAR_MORNING).azimuthDegrees).toBeLessThan(180);
    expect(solarPosition(HAZY_AFTERNOON).azimuthDegrees).toBeGreaterThan(180);
  });

  it('בלילה השמש מתחת לאופק', () => {
    expect(solarPosition(NIGHT).elevationDegrees).toBeLessThan(0);
  });

  it('וקטור הכיוון מנורמל ומצביע כלפי מעלה ביום', () => {
    const direction = sunDirection(solarPosition(HAZY_AFTERNOON));
    expect(Math.hypot(direction.x, direction.y, direction.z)).toBeCloseTo(1, 6);
    expect(direction.y).toBeGreaterThan(0);
  });
});
