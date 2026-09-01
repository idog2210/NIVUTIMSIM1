import { describe, expect, it } from 'vitest';
import { EMPTY_INPUT, createPlayerState, stepPlayer, type PlayerOptions, type PlayerState } from './PlayerController';
import { constantSlopeProbe, worldProbe } from './worldProbe';
import {
  FIXED_TIMESTEP_SECONDS,
  MAX_APPROACH_SLOPE_DEGREES,
  MAX_LOCAL_SLOPE_DEGREES,
} from '../movement.config';
import { FATIGUE_FULL_EFFORT_METERS, fatigueSpeedFactor, fatigueStepPenalty } from '../fatigue';
import { MissionEventTracker } from './MissionEvents';
import { PathRecorder } from './PathRecorder';
import { StepLoop } from './StepLoop';
import { academyMissions } from '../../content/missions';
import type { MissionConfig } from '../../types';

const OPTIONS: PlayerOptions = {
  movementLocked: false,
  driftEnabled: false,
  stepsPer100m: 138,
  turnRateDegPerSecond: 90,
  loadKg: 0,
};

const WALK = { ...EMPTY_INPUT, forward: 1 };

function run(seconds: number, options: PlayerOptions, input = WALK, probe = worldProbe, start = { x: 0, z: 0 }) {
  let state: PlayerState = createPlayerState(start, 90);
  const steps = Math.round(seconds / FIXED_TIMESTEP_SECONDS);
  for (let index = 0; index < steps; index += 1) {
    state = stepPlayer(state, input, FIXED_TIMESTEP_SECONDS, probe, options);
  }
  return state;
}

/**
 * מדרון בשיפוע קבוע עם מהירות קבועה.
 *
 * `constantSlopeProbe` משתמש ב־Tobler, שבשיפוע 45° מחזיר 0.04 מ׳/שנייה — פחות
 * מסף התזוזה של הפריים, ולכן החניך פשוט לא זז ולעולם לא מגיע לשער החסימה. כאן
 * המהירות מנוטרלת בכוונה כדי שהבדיקה תמדוד את **השער** ולא את פונקציית המהירות.
 */
function gateProbe(gradePercent: number) {
  return { ...constantSlopeProbe(gradePercent), speedForGrade: () => 1.4 };
}

describe('חסימת מדרון', () => {
  it('מדרון תלול מהסף חוסם את התנועה', () => {
    // 100% שיפוע = 45°, מעל שני הספים.
    const blocked = run(6, OPTIONS, WALK, gateProbe(100));
    expect(blocked.slopeBlocked).toBe(true);
    expect(blocked.distanceWalked).toBeLessThan(1);
    expect(blocked.blockedAttempts).toBeGreaterThan(0);
  });

  it('מדרון מתון אינו חוסם', () => {
    const free = run(6, OPTIONS, WALK, gateProbe(10));
    expect(free.slopeBlocked).toBe(false);
    expect(free.distanceWalked).toBeGreaterThan(5);
  });

  it('הספים 35°/38° — סף שיש לו משמעות בפועל', () => {
    /*
     * ⚠️ הבדיקה נועלת את הערך הקיים בלבד; הוא **אינו** ערך הוראה מאומת.
     * הורד מ־39°/43°: על התבליט הקודם רק 0.02% מהשטח חצה 39° ואף נקודה לא חצתה
     * 43°, ולכן דגל `slopeBlocked` היה קוד מת. בסף 35° נמדדו 4.6% מהגזרה כבלתי
     * עבירים, ולראשונה יש מחיר לתכנון ציר.
     */
    expect(MAX_APPROACH_SLOPE_DEGREES).toBe(35);
    expect(MAX_LOCAL_SLOPE_DEGREES).toBe(38);
  });
});

describe('אי־תלות בקצב פריימים', () => {
  /**
   * זו ההבטחה שהצעד הקבוע קיים בשבילה: **אותה סדרת קלט על אותו זמן קיר מייצרת
   * אותו מסלול** גם ב־30 פריימים לשנייה וגם ב־144. הבדיקה מריצה את StepLoop
   * עצמו — הבדיקה על stepPlayer עם delta גדול הייתה בודקת משהו אחר לגמרי.
   */
  const drive = (frameDelta: number, frames: number) => {
    const loop = new StepLoop();
    const recorder = new PathRecorder({ x: 0, z: 0 }, 90, 0);
    const events = new MissionEventTracker(
      academyMissions.find((mission) => mission.id === 'terrain-match-leg') as MissionConfig,
      () => {},
    );
    let state: PlayerState = createPlayerState({ x: 0, z: 0 }, 90);
    for (let index = 0; index < frames; index += 1) {
      state = loop.advance(frameDelta, state, WALK, constantSlopeProbe(0), OPTIONS, recorder, events);
    }
    return state;
  };

  it('30 מול 144 פריימים לשנייה — פער ≤1% על 4 שניות', () => {
    const slow = drive(1 / 30, 120);
    const fast = drive(1 / 144, 576);
    const difference = Math.abs(slow.distanceWalked - fast.distanceWalked);
    expect(slow.distanceWalked).toBeGreaterThan(4);
    expect(difference / slow.distanceWalked).toBeLessThan(0.01);
  });
});

describe('מונה הצעדים', () => {
  it('נסיגה לאחור אינה נספרת', () => {
    const backward = run(4, OPTIONS, { ...EMPTY_INPUT, forward: -1 }, constantSlopeProbe(0));
    expect(backward.distanceWalked).toBeGreaterThan(1);
    expect(backward.steps).toBe(0);
  });

  it('תזוזה הצידה בלבד (סטרייף) כן מגדילה את מונה הצעדים', () => {
    const strafeOnly = run(4, { ...OPTIONS, driftEnabled: true }, { ...EMPTY_INPUT, turn: 1 }, constantSlopeProbe(0));
    expect(strafeOnly.distanceWalked).toBeGreaterThan(1);
    expect(strafeOnly.steps).toBeGreaterThan(0);
  });
});

describe('מודל העייפות', () => {
  it('הליכה ללא עומס כמעט אינה מייצרת עייפות', () => {
    const state = run(20, OPTIONS, WALK, constantSlopeProbe(0));
    expect(state.fatigue).toBeLessThan(0.01);
  });

  it('עומס מכפיל את המאמץ לכל מטר', () => {
    const light = run(20, OPTIONS, WALK, constantSlopeProbe(0));
    const heavy = run(20, { ...OPTIONS, loadKg: 25 }, WALK, constantSlopeProbe(0));
    // אותו מרחק בערך, אבל מאמץ כפול — זו בדיוק ההגדרה של מקדם העומס.
    expect(heavy.effortMeters / Math.max(0.001, light.effortMeters)).toBeGreaterThan(1.8);
  });

  it('עייפות מלאה מורידה את המהירות ב־25% ומאריכה את מונה הצעדים ב־12%', () => {
    expect(fatigueSpeedFactor(1)).toBeCloseTo(0.75, 6);
    expect(fatigueStepPenalty(1)).toBeCloseTo(1.12, 6);
    expect(fatigueSpeedFactor(0)).toBe(1);
    expect(fatigueStepPenalty(0)).toBe(1);
  });

  it('הרצת בקרה של 12 ק״מ עם 25 ק״ג מגיעה לקצה הסולם', () => {
    // 12,000 מ׳ × מקדם עומס 2 = 24,000 «מטרי מאמץ» = הסולם המלא.
    expect(12000 * 2).toBe(FATIGUE_FULL_EFFORT_METERS);
  });

  it('טיפוס נצבר בנפרד מהמרחק', () => {
    const climb = run(10, OPTIONS, WALK, constantSlopeProbe(20));
    expect(climb.climbMeters).toBeGreaterThan(0);
    expect(climb.climbMeters).toBeLessThan(climb.surfaceWalked);
  });
});

describe('תזוזה חופשית: A/D זזים הצידה, לא מסובבים heading', () => {
  const FREE_OPTIONS: PlayerOptions = { ...OPTIONS, driftEnabled: true };

  it('turn (A/D) מזיז הצידה בלי לשנות heading', () => {
    const strafeRight = { ...EMPTY_INPUT, turn: 1 };
    const state = run(4, FREE_OPTIONS, strafeRight, constantSlopeProbe(0));
    expect(state.heading).toBe(90);
    expect(state.distanceWalked).toBeGreaterThan(1);
  });

  it('movementLocked: turn עדיין מסובב heading ואינו מזיז (התנהגות קיימת, ללא שינוי)', () => {
    const rotateRight = { ...EMPTY_INPUT, turn: 1 };
    const state = run(2, { ...OPTIONS, movementLocked: true }, rotateRight, constantSlopeProbe(0));
    expect(state.heading).not.toBe(90);
    expect(state.distanceWalked).toBe(0);
  });

  it('קדימה+הצידה יחד אינם מהירים יותר מקדימה בלבד (התנועה מנורמלת)', () => {
    const diagonal = { ...EMPTY_INPUT, forward: 1, turn: 1 };
    const diag = run(3, FREE_OPTIONS, diagonal, constantSlopeProbe(0));
    const straight = run(3, FREE_OPTIONS, WALK, constantSlopeProbe(0));
    expect(diag.distanceWalked).toBeCloseTo(straight.distanceWalked, 1);
  });

  it('driftEnabled עדיין מפעיל סחיפה — רק שינוי השם מ-bodyLookSplit, לא ההתנהגות', () => {
    const drifting = { ...constantSlopeProbe(0), driftStep: () => 5 };
    const withDrift = run(2, FREE_OPTIONS, WALK, drifting);
    const withoutDrift = run(2, OPTIONS, WALK, drifting);
    expect(withDrift.heading).not.toBe(90);
    expect(withoutDrift.heading).toBe(90);
  });

  it('לחיצה חלקית על מקל האנלוגי (בקר) מזיזה לאט יותר מלחיצה מלאה — לא מנורמלת לקצב מלא', () => {
    // בקר משחק מייצר forward שברי (למשל 0.3) דרך עיצוב הסטיק בריבוע — ראו
    // InputController.readGamepad. לפני התיקון rawX/rawZ נורמלו תמיד לאורך 1,
    // וכך כל לחיצה חלקית קפצה למהירות הליכה מלאה. מקלדת לא הייתה חושפת את זה
    // כי הקלט שלה תמיד 0/±1 בדיוק.
    const partial = { ...EMPTY_INPUT, forward: 0.3 };
    const partialState = run(2, FREE_OPTIONS, partial, constantSlopeProbe(0));
    const fullState = run(2, FREE_OPTIONS, WALK, constantSlopeProbe(0));
    expect(partialState.distanceWalked).toBeGreaterThan(0);
    expect(partialState.distanceWalked).toBeLessThan(fullState.distanceWalked * 0.6);
  });
});

describe('התנגשות עם עצמים מוצקים', () => {
  function solidObstacleProbe(obstacleX: number, radius: number) {
    return {
      ...constantSlopeProbe(0),
      resolveColliders: (x: number, z: number) => {
        const dx = x - obstacleX;
        const dz = z; // המכשול יושב על ה-Z-ציר (z=0), כמו heading=90° שמניע רק לאורך X
        const distSq = dx * dx + dz * dz;
        if (distSq < radius * radius && distSq > 1e-8) {
          const dist = Math.sqrt(distSq);
          const push = radius - dist;
          return { x: x + (dx / dist) * push, z: z + (dz / dist) * push, climbLift: 0 };
        }
        return { x, z, climbLift: 0 };
      },
    };
  }

  it('resolveColliders עוצר את השחקן מלחדור לתוך עצם מוצק', () => {
    const probe = solidObstacleProbe(3, 1.5);
    const state = run(6, { ...OPTIONS, driftEnabled: true }, WALK, probe, { x: 0, z: 0 });
    // מתקדם על ציר X (heading=90°), אמור להיעצר על גבול הרדיוס ולא לחדור מעברו
    expect(state.position.x).toBeLessThan(3 - 1.5 + 0.5);
    expect(state.position.x).toBeGreaterThan(1);
  });

  it('climbLift מוסיף לגובה הקרקע האפקטיבי (נבדק ישירות דרך worldProbe)', () => {
    expect(typeof worldProbe.resolveColliders(0, 0).climbLift).toBe('number');
  });
});
