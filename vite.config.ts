import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { createHash } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';

const root = fileURLToPath(new URL('.', import.meta.url));

/**
 * המודולים שקובעים את התבליט — ומהם נגזר מזהה הבנייה של הגזרה.
 *
 * הגזרה המחושבת נשמרת באחסון המקומי (`src/engine/terrainCache.ts`), וגזרה שמורה
 * שנבנתה מקוד ישן היא הדבר המסוכן ביותר שהמוצר הזה יכול להציג: מפה שאינה תואמת
 * לשטח. גיבוב של המקור עצמו פותר את זה בלי להסתמך על מספר גרסה שמישהו צריך
 * לזכור להעלות — כל עריכה כאן פוסלת אוטומטית כל מה ששמור.
 */
const TERRAIN_SOURCES = [
  'src/engine/terrain.ts',
  'src/engine/terrainHydrology.ts',
  'src/engine/terrainNoise.ts',
  'src/engine/terrainProfile.ts',
  'src/engine/terrainTrail.ts',
  'src/engine/coordinates.ts',
  // גם פורמט השמירה עצמו: רשומה שנכתבה בפריסת מערכים אחרת אינה תקפה, גם אם
  // חשבון התבליט לא זז. זה בדיוק מה שקרה כשרוחב הצמתים עלה מ־32 ל־64 ביט.
  'src/engine/terrainCache.ts',
  'src/engine/terrainStore.ts',
];

function terrainBuildId() {
  const hash = createHash('sha256');
  for (const relative of TERRAIN_SOURCES) {
    hash.update(readFileSync(join(root, relative)));
  }
  // גם קובצי הגזרות עצמם: שינוי משרעת בפרופיל משנה כל גובה בגזרה.
  const terrains = join(root, 'src/content/terrains');
  for (const file of readdirSync(terrains).filter((name) => name.endsWith('.json')).sort()) {
    hash.update(readFileSync(join(terrains, file)));
  }
  return hash.digest('hex').slice(0, 16);
}

export default defineConfig({
  base: './',
  plugins: [react()],
  define: {
    __TERRAIN_BUILD_ID__: JSON.stringify(terrainBuildId()),
  },
  server: { host: '127.0.0.1', port: 4173 },
  preview: { host: '127.0.0.1', port: 4173 },
  build: {
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (id.includes('node_modules/three')) return 'three';
          if (id.includes('node_modules/lucide-react')) return 'icons';
          if (id.includes('node_modules/react')) return 'react-vendor';
        },
      },
    },
  },
});
