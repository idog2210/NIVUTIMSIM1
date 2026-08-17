#!/usr/bin/env node
/**
 * ‏`npm run validate:content` — שער התוכן.
 *
 * כל קובץ הגדרת שטח נבדק מול שמונת כללי הוולידציה של
 * docs/NAVIGATION_MAP_FORMAT.md, ומדווח את **שם השדה** שנכשל. הפקודה נכשלת
 * בקוד יציאה שאינו אפס, ולכן היא חוסמת ב־CI: תוכן פגום אינו יכול להיכנס למוצר.
 */
import { spawnSync } from 'node:child_process';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const result = spawnSync(
  process.execPath,
  [resolve(root, 'scripts/run-ts.mjs'), resolve(root, 'scripts/checks/validate-content.ts'), ...process.argv.slice(2)],
  { cwd: root, stdio: 'inherit' },
);
process.exit(result.status ?? 1);
