/**
 * מקור מונחים יחיד לכל מחרוזות הממשק.
 *
 * קודם לכן אותו אובייקט בדיוק נקרא בארבעה שמות — 'ציר', 'מסלול', 'נתיב'
 * ו'נקודות מעבר' — לעיתים בתוך אותו משפט. חניך בקורס ניווט לומד מערכת מונחים
 * מדויקת, ומוצר אימון שמחליף מונחים בתוך אותו מסך מלמד אותו בפועל שהמונחים
 * נרדפים. כל מחרוזת חדשה צריכה להיגזר מכאן.
 *
 * ⚠️ **אף מונח כאן לא אומת מול חומר הקורס.** לפי docs/COURSE_CONTENT_MATRIX.md
 * חומרי הקורס אינם קיימים בפרויקט, ולכן `sourceRef` הוא null בכל הערכים — כלומר
 * המילון הוא הכרעה פנימית לצורך עקביות, ואינו טרמינולוגיה רשמית של הקורס.
 */

export type GlossaryEntry = {
  /** המונח כפי שהוא מוצג לחניך */
  term: string;
  /** מה בדיוק הוא מציין, ומה הוא **אינו** מציין */
  definition: string;
  /** הפניה לשקף/עמוד בחומר הקורס. null = לא אומת מול מקור חיצוני */
  sourceRef: string | null;
};

export const GLOSSARY = {
  route: {
    term: 'ציר',
    definition: 'הקו שהחניך תכנן על המפה, מנקודת ההתחלה אל היעד.',
    sourceRef: null,
  },
  executedRoute: {
    term: 'הציר שבוצע',
    definition: 'הקו שנצעד בפועל בשטח, כפי שנרשם מהתנועה.',
    sourceRef: null,
  },
  routePoint: {
    term: 'נ.צ.',
    definition: 'נקודת ציון — נקודה על הציר. מחליף את "נקודת מעבר", שאינו מונח ניווט.',
    sourceRef: null,
  },
  segment: {
    term: 'מקטע',
    definition: 'הקטע שבין שתי נ.צ. עוקבות. לכל מקטע יש מרחק ואזימוט משלו.',
    sourceRef: null,
  },
  leg: {
    term: 'רגל',
    definition: 'ציר בן מקטע יחיד — משמש לתיאור משימה שלמה ולא לחלק ממנה.',
    sourceRef: null,
  },
  checkpoint: {
    term: 'נקודת אימות',
    definition: 'פרט שטח שהציר עובר לידו וחייבים לראות בדרך; אי־ראייתו היא הסימן המוקדם לסטייה.',
    sourceRef: null,
  },
  identificationPoint: {
    term: 'פרט זיהוי',
    definition: 'פרט שטח המסומן במפה שהחניך מתבקש לאתר בשטח ולכוון אליו.',
    sourceRef: null,
  },
  trafficability: {
    term: 'נתיב',
    definition: 'עבירות פיזית בלבד — האם אפשר לעבור כאן. **לא** שם נרדף ל"ציר".',
    sourceRef: null,
  },
  orientation: {
    term: 'הצפנה',
    definition: 'סיבוב גיליון המפה עד שצפון המפה מצביע אל הצפון בשטח.',
    sourceRef: null,
  },
} as const satisfies Record<string, GlossaryEntry>;

export type GlossaryKey = keyof typeof GLOSSARY;

/** המונחים שאין להם מקור מאומת. כרגע — כולם. */
export function unverifiedTerms(): GlossaryKey[] {
  return (Object.keys(GLOSSARY) as GlossaryKey[]).filter((key) => GLOSSARY[key].sourceRef === null);
}

/* --- קיצורים לשימוש ישיר במחרוזות ובתבניות --- */
export const ROUTE = GLOSSARY.route.term;
export const EXECUTED_ROUTE = GLOSSARY.executedRoute.term;
export const ROUTE_POINT = GLOSSARY.routePoint.term;
export const SEGMENT = GLOSSARY.segment.term;
export const CHECKPOINT = GLOSSARY.checkpoint.term;

/**
 * תווית כפתור היציאה לשטח שבמפה.
 *
 * ה־HUD מצטט את הכפתור הזה מילה במילה כדי שמשתמש ראשון ימצא אותו בניסיון
 * הראשון; לכן שתי המחרוזות חייבות לצאת מאותו קבוע ולא להיכתב פעמיים.
 */
export const SAVE_ROUTE_AND_EXIT_LABEL = `שמירת ה${ROUTE} ויציאה לשטח`;

/** אותו כפתור במשימה שאין בה תכנון ציר, אלא הצפנה בלבד */
export const FINISH_ORIENTATION_AND_EXIT_LABEL = 'סיום ההצפנה ויציאה לשטח';
