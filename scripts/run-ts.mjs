#!/usr/bin/env node
/**
 * מריץ קובץ TypeScript מתוך src/ או scripts/ בסביבת Node.
 *
 * הפרויקט אינו נושא רץ־בדיקות; הבדיקות המספריות שמאמתות את הגדרות ההצלחה
 * שבמסמך השיפורים מיובאות ישירות ממודולי המקור, ולכן הן זקוקות לצעד תרגום
 * אחד. esbuild כבר מותקן כתלות של Vite, ו־three נשאר חיצוני כדי שהחבילה
 * תישאר קטנה. הפלט נכתב אל node_modules/.mitzpan-checks כדי ש־import של
 * 'three' ייפתר מ־node_modules של הפרויקט כרגיל.
 *
 * שימוש: node scripts/run-ts.mjs scripts/checks/<name>.ts
 */
import { build } from 'esbuild';
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const entry = process.argv[2];
if (!entry) {
  console.error('usage: node scripts/run-ts.mjs <entry.ts>');
  process.exit(2);
}

const projectRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const outDir = join(projectRoot, 'node_modules', '.mitzpan-checks');
const outFile = join(outDir, 'entry.mjs');

mkdirSync(outDir, { recursive: true });
try {
  const result = await build({
    entryPoints: [resolve(entry)],
    bundle: true,
    format: 'esm',
    platform: 'node',
    target: 'node20',
    external: ['three'],
    write: false,
    logLevel: 'warning',
  });
  writeFileSync(outFile, result.outputFiles[0].text);
  writeFileSync(join(outDir, 'package.json'), JSON.stringify({ type: 'module' }));
  await import(`${pathToFileURL(outFile).href}?t=${Date.now()}`);
} finally {
  rmSync(outDir, { recursive: true, force: true });
}
