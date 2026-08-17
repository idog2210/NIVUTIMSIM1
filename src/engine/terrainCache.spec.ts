import { describe, expect, it } from 'vitest';
import { packChannels, unpackChannels } from './terrainCache';
import { currentHeightField, terrainBaseHeight } from './terrain';

/**
 * הבדיקה שמצדיקה את קיומו של המטמון.
 *
 * רשת הניקוז נשמרת לאחסון כרצף מספרים ומשוחזרת ממנו, ובכך נחסכות 600 מ״ש
 * בכל הפעלה. אם השחזור אינו מדויק — התוצאה אינה «מעט אחרת»: המפה מציירת ואדי
 * במקום אחד והשטח חורץ אותו במקום אחר, וזו בדיוק ההפרדה בין מפה לשטח שהמוצר
 * קיים כדי למנוע. לכן הדרישה כאן היא **שוויון מדויק**, לא סף סבילות.
 */
describe('מטמון רשת הניקוז', () => {
  const field = currentHeightField();

  it('שומר את כל האפיקים והצמתים', () => {
    const packed = packChannels(field.network.channels);
    const nodeCount = field.network.channels.reduce((sum, channel) => sum + channel.nodes.length, 0);
    expect(field.network.channels.length).toBeGreaterThan(100);
    expect(packed.channelOrders.length).toBe(field.network.channels.length);
    expect(packed.channelStarts[field.network.channels.length]).toBe(nodeCount);
    expect(packed.channelNodes.length).toBe(nodeCount * 7);
  });

  it('carve ו־distanceTo של הרשת המשוחזרת זהים למקור', () => {
    const restored = unpackChannels(packChannels(field.network.channels));
    expect(restored).not.toBeNull();
    let checkedFinite = 0;
    for (let index = 0; index < 4000; index += 1) {
      const x = ((index * 137) % 3000) - 1500;
      const z = ((index * 271) % 3000) - 1500;
      const base = terrainBaseHeight(x, z);
      expect(restored!.carve(x, z, base)).toBe(field.network.carve(x, z, base));
      const original = field.network.distanceTo(x, z);
      const copy = restored!.distanceTo(x, z);
      expect(copy).toBe(original);
      if (Number.isFinite(original)) checkedFinite += 1;
    }
    // בלי הבדיקה הזו הטענה עוברת גם אם כל הנקודות רחוקות מכל אפיק.
    expect(checkedFinite).toBeGreaterThan(500);
  });

  it('דוחה רשומה שאורכי המערכים בה אינם עקביים', () => {
    const packed = packChannels(field.network.channels);
    expect(unpackChannels({ ...packed, channelStarts: packed.channelStarts.slice(0, -1) })).toBeNull();
    expect(unpackChannels({ ...packed, channelNodes: packed.channelNodes.slice(0, -7) })).toBeNull();
  });
});
