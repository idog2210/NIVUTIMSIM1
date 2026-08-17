import js from '@eslint/js';
import globals from 'globals';
import reactHooks from 'eslint-plugin-react-hooks';
import reactRefresh from 'eslint-plugin-react-refresh';
import tseslint from 'typescript-eslint';

/**
 * קונפיגורציית ESLint.
 *
 * הכלל שבגללו הקובץ הזה קיים הוא `react-hooks/exhaustive-deps`: היעדרו הוא
 * בדיוק הסיבה שמערך תלויות שגוי ב־MapPanel — ציור של 171ms שרץ עשר פעמים
 * בשנייה — עבר בשקט. הוא מוגדר כאן כ־**error** ולא כאזהרה.
 *
 * חריגים מפורשים ומתועדים בקוד באמצעות `eslint-disable-next-line` נשארים
 * מותרים, אבל הם חייבים להיות מודעים.
 */
export default tseslint.config(
  { ignores: ['dist', 'release', 'node_modules', 'scripts/checks/**'] },
  {
    files: ['**/*.{ts,tsx}'],
    extends: [js.configs.recommended, ...tseslint.configs.recommended],
    languageOptions: {
      ecmaVersion: 2022,
      globals: globals.browser,
    },
    plugins: {
      'react-hooks': reactHooks,
      'react-refresh': reactRefresh,
    },
    rules: {
      ...reactHooks.configs.recommended.rules,
      'react-hooks/exhaustive-deps': 'error',
      'react-refresh/only-export-components': ['warn', { allowConstantExport: true }],
      // מזהה שאינו בשימוש הוא לרוב שריד של רפקטור; קידומת קו תחתון היא ההצהרה
      // המפורשת «לא בשימוש בכוונה».
      '@typescript-eslint/no-unused-vars': ['error', { argsIgnorePattern: '^_', varsIgnorePattern: '^_' }],
      'no-console': ['error', { allow: ['warn', 'error'] }],
      eqeqeq: ['error', 'smart'],
    },
  },
  {
    // קובצי הבדיקה רצים ב־Node ולא בדפדפן.
    files: ['**/*.spec.ts'],
    languageOptions: { globals: { ...globals.node } },
  },
);
