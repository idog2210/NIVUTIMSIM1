import {
  directionalGrade,
  driftStepDegrees,
  hikingSpeed,
  stepsForSubStep,
  surfaceSpeedFactor,
} from '../locomotion';
import { terrainHeight, terrainSlopeDegrees } from '../terrain';
import type { TerrainProbe } from './PlayerController';

/**
 * חיבור מודל התנועה הטהור אל העולם בפועל.
 *
 * ההפרדה הזו היא מה שמאפשר לבדיקות להזין עולם סינתטי (מדרון קבוע, מישור) ולמדוד
 * את ההתנהגות בלי לבנות שטח שלם ובלי דפדפן.
 */
export const worldProbe: TerrainProbe = {
  heightAt: terrainHeight,
  slopeDegreesAt: terrainSlopeDegrees,
  directionalGrade,
  speedForGrade: hikingSpeed,
  surfaceFactorAt: surfaceSpeedFactor,
  driftStep: driftStepDegrees,
  stepsForSubStep,
};

/**
 * עולם מלאכותי בשיפוע קבוע, לבדיקות. `gradePercent` חיובי = מטפס לכיוון ‎+X‎.
 * הסחיפה מנוטרלת כדי שהבדיקה תמדוד את מה שהיא מכריזה עליו.
 */
export function constantSlopeProbe(gradePercent: number, stepsForSubStepImpl = stepsForSubStep): TerrainProbe {
  const slope = gradePercent / 100;
  const heightAt = (x: number) => x * slope;
  const slopeDegrees = (Math.atan(Math.abs(slope)) * 180) / Math.PI;
  return {
    heightAt: (x) => heightAt(x),
    slopeDegreesAt: () => slopeDegrees,
    directionalGrade: (_x, _z, directionX, directionZ) => {
      const length = Math.hypot(directionX, directionZ) || 1;
      return (directionX / length) * slope;
    },
    speedForGrade: hikingSpeed,
    surfaceFactorAt: () => 1,
    driftStep: () => 0,
    stepsForSubStep: stepsForSubStepImpl,
  };
}
