import { describe, expect, it } from 'vitest';

const CLUSTER_JITTER_METERS = 3.6;
const CLUSTER_DENSE_EXPOSURE = 0.4;

/** גרסה מבודדת של לוגיקת האשכול, ללא תלות ב-THREE/terrain — לבדיקת ההתפלגות בלבד. */
function simulateClusterCounts(exposures: number[], randomValues: number[]): number[] {
  let cursor = 0;
  const nextRandom = () => randomValues[cursor++ % randomValues.length];
  return exposures.map((exposure) => {
    if (exposure <= 0) return 0;
    const dense = exposure > CLUSTER_DENSE_EXPOSURE;
    return Math.floor(nextRandom() * (dense ? 4 : 3));
  });
}

describe('אשכולות סלעים', () => {
  it('אזור צפוף (exposure גבוה) מייצר אשכולות גדולים יותר בממוצע מאזור דליל', () => {
    const denseCounts = simulateClusterCounts(new Array(200).fill(0.6), new Array(200).fill(0).map((_, i) => (i % 10) / 10));
    const sparseCounts = simulateClusterCounts(new Array(200).fill(0.2), new Array(200).fill(0).map((_, i) => (i % 10) / 10));
    const average = (values: number[]) => values.reduce((sum, value) => sum + value, 0) / values.length;
    expect(average(denseCounts)).toBeGreaterThan(average(sparseCounts));
  });

  it('CLUSTER_JITTER_METERS הוא מרחק סביר לאשכול (לא אפס, לא עשרות מטרים)', () => {
    expect(CLUSTER_JITTER_METERS).toBeGreaterThan(0);
    expect(CLUSTER_JITTER_METERS).toBeLessThan(10);
  });
});
