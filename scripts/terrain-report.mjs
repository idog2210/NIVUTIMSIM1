#!/usr/bin/env node
/**
 * דוח שטח — הכלי שמאפשר לבדוק **כל** תבליט חדש לפני שהוא נכנס למוצר.
 *
 * מדפיס לקונסולה ולקובץ: טווח הגובה, התפלגות השיפועים, אחוז השטח שאינו עביר,
 * מספר אגני הניקוז הסגורים, אורך הערוצים ומדד האוטוקורלציה. בלי דוח כזה שרדו
 * בקוד פגמים גיאומורפולוגיים חמורים — רשת ניקוז שמטפסת ותבליט שלא מתנהג כשטח —
 * מפני שאיש לא יכול היה לראות אותם בלי ללכת בשטח דקות ארוכות בגוף ראשון.
 *
 * שימוש: node scripts/terrain-report.mjs [--profile <id>] [--out <path>]
 */
import { spawnSync } from 'node:child_process';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const result = spawnSync(
  process.execPath,
  [resolve(root, 'scripts/run-ts.mjs'), resolve(root, 'scripts/checks/terrain-report.ts'), ...process.argv.slice(2)],
  { cwd: root, stdio: 'inherit' },
);
process.exit(result.status ?? 1);
