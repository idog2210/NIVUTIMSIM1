import { describe, expect, it } from 'vitest';
import { waterSpeedMultiplier } from './locomotion';

describe('מכפיל מהירות ההיטבעות במים', () => {
  it('יבש (עומק 0) אינו מאט', () => {
    expect(waterSpeedMultiplier(0)).toBe(1);
  });

  it('עומק קרסול (0.12מ) מאט מעט', () => {
    expect(waterSpeedMultiplier(0.12)).toBeCloseTo(0.925, 3);
  });

  it('עומק ברך (0.45מ) מאט יותר', () => {
    expect(waterSpeedMultiplier(0.45)).toBeCloseTo(0.8, 3);
  });

  it('עומק מותניים ומעלה (1.3מ+) מגיע לרצפה ונשאר שם', () => {
    expect(waterSpeedMultiplier(1.3)).toBeCloseTo(0.325, 3);
    expect(waterSpeedMultiplier(5)).toBeCloseTo(0.325, 3);
  });

  it('מונוטוני יורד — כל עומק נוסף לא מזרז', () => {
    const depths = [0, 0.12, 0.45, 0.7, 1.0, 1.3, 2];
    for (let i = 1; i < depths.length; i += 1) {
      expect(waterSpeedMultiplier(depths[i])).toBeLessThanOrEqual(waterSpeedMultiplier(depths[i - 1]));
    }
  });
});
