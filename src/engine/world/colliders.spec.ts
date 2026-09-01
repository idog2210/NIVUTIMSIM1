import { describe, expect, it } from 'vitest';
import { registerColliders, pushOutOfColliders, climbLiftAt } from './colliders';

/*
 * ‏registerColliders כותב למרשם גלובלי ברמת המודול: רישום חוזר באותו מפתח בעלים
 * מחליף את רשימתו, אבל מפתחות שונים **מצטברים** ברשימה השטוחה. לכן כל בדיקה כאן
 * משתמשת במפתח בעלים משלה ובקואורדינטות שרחוקות מספיק (x=10/20/30 מול רדיוס 2)
 * כדי ששאריות מבדיקה קודמת לא יוכלו לחפוף למרחב של הבאה אחריה.
 */
describe('colliders', () => {
  it('pushOutOfColliders דוחפת נקודה שחודרת לתוך collider קשה החוצה, עד לגבול הרדיוס', () => {
    registerColliders('test-solid', [{ x: 10, z: 0, radius: 2 }]);
    const resolved = pushOutOfColliders(10.5, 0, 0.5);
    // מרחק סופי מהמרכז חייב להיות ~רדיוס + playerRadius = 2.5
    expect(Math.hypot(resolved.x - 10, resolved.z - 0)).toBeCloseTo(2.5, 1);
  });

  it('pushOutOfColliders אינה נוגעת בנקודה מחוץ לתחום ההתנגשות', () => {
    registerColliders('test-solid', [{ x: 10, z: 0, radius: 2 }]);
    const resolved = pushOutOfColliders(0, 0, 0.5);
    expect(resolved).toEqual({ x: 0, z: 0 });
  });

  it('pushOutOfColliders מדלגת על colliders climbable', () => {
    registerColliders('test-climbable', [{ x: 20, z: 0, radius: 2, topY: 5, climbable: true }]);
    const resolved = pushOutOfColliders(20.5, 0, 0.5);
    expect(resolved).toEqual({ x: 20.5, z: 0 });
  });

  it('climbLiftAt מרימה חלק לעבר topY ככל שמתקרבים למרכז collider climbable', () => {
    registerColliders('test-climb', [{ x: 30, z: 0, radius: 2, topY: 3, climbable: true }]);
    const atEdge = climbLiftAt(31.9, 0, 0);
    const atCentre = climbLiftAt(30, 0, 0);
    expect(atCentre).toBeCloseTo(3, 5);
    expect(atEdge).toBeGreaterThanOrEqual(0);
    expect(atEdge).toBeLessThan(atCentre);
  });

  it('climbLiftAt מחזירה 0 כשאין collider climbable בקרבת מקום', () => {
    expect(climbLiftAt(1000, 1000, 0)).toBe(0);
  });
});
