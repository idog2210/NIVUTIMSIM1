import type { MissionConfig } from '../types';

export const academyMissions: MissionConfig[] = [
  {
    id: 'terrain-match',
    index: 1,
    title: 'התאמת מפה לשטח',
    subtitle: 'מפה, תבליט ועוגנים חזותיים',
    description: 'זהו רכיב ה־Vertical Slice הפעיל. הצפינו את המפה, תכננו ציר וצאו אל השטח ההררי.',
    duration: '7–10 דקות',
    biome: 'mountain',
    difficulty: 'בסיסי',
    available: true,
    start: { x: -310, z: 300 },
    goal: { x: 245, z: -230 },
    successRadius: 20,
    magneticDeclination: 4,
  },
  {
    id: 'azimuth', index: 2, title: 'חישוב אזימוט', subtitle: 'צפון מגנטי וביצוע בשטח',
    description: 'מדידת כיוון, תיקון לצפון מגנטי ושמירת ציר בשטח פתוח.', duration: '5–8 דקות',
    biome: 'desert', difficulty: 'בסיסי', available: false, start: { x: 0, z: 0 }, goal: { x: 0, z: 0 }, successRadius: 20, magneticDeclination: 4,
  },
  {
    id: 'route-story', index: 3, title: 'סיפור דרך וצעדים', subtitle: 'מסלול מחולק למקטעים',
    description: 'תכנון 3–5 מקטעים, חישוב מרחק וכתיבת סיפור דרך חופשי.', duration: '8–10 דקות',
    biome: 'forest', difficulty: 'בינוני', available: false, start: { x: 0, z: 0 }, goal: { x: 0, z: 0 }, successRadius: 20, magneticDeclination: 4,
  },
  {
    id: 'night', index: 4, title: 'ניווט בחשיכה', subtitle: 'מצפן, תבליט ופנס מוגבל',
    description: 'שמירת כיוון ומרחק בתנאי ראות מוגבלים ובתאורה קבועה.', duration: '7–10 דקות',
    biome: 'night', difficulty: 'מתקדם', available: false, start: { x: 0, z: 0 }, goal: { x: 0, z: 0 }, successRadius: 20, magneticDeclination: 4,
  },
  {
    id: 'hostile', index: 5, title: 'שטח עוין והליכת מעקה', subtitle: 'בחירת ציר בטוח',
    description: 'תכנון נתיב עביר שאינו הקצר ביותר והימנעות משטח עוין.', duration: '8–10 דקות',
    biome: 'mountain', difficulty: 'מתקדם', available: false, start: { x: 0, z: 0 }, goal: { x: 0, z: 0 }, successRadius: 20, magneticDeclination: 4,
  },
  {
    id: 'recovery', index: 6, title: 'איבוד התמצאות וחזרה', subtitle: 'אזימוט חוזר והתחברות לציר',
    description: 'זיהוי סטייה, חזרה לנקודה מוכרת והתאוששות מבוקרת.', duration: '8–10 דקות',
    biome: 'forest', difficulty: 'מתקדם', available: false, start: { x: 0, z: 0 }, goal: { x: 0, z: 0 }, successRadius: 20, magneticDeclination: 4,
  },
];

export const activeMission = academyMissions[0];
