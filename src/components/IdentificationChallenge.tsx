import { useMemo, useRef, useState } from 'react';
import { confusableWith, findLandmark, type Landmark } from '../content/terrainFeatures';
import { distanceBetween } from '../engine/coordinates';
import { useModalFocus } from '../hooks/useModalFocus';
import type { RouteCheckpoint } from '../types';

/**
 * שאלת אימות הזיהוי.
 *
 * **הטעות הנפוצה ביותר בשטח אינה הליכה בכיוון שגוי אלא הגעה לפרט דומה והכרזה
 * שזו הנקודה** — שלוחה במקום השלוחה שלידה, גל אבנים אחד מדי מוקדם. עד כה הצלחה
 * נקבעה לפי מרחק בלבד, ולכן החניך מעולם לא נדרש לשאול «האם זה באמת הפרט שלי».
 * כאן ההגעה לנקודת זיהוי **אינה נרשמת** עד שהחניך בוחר נכון מבין הפרטים הדומים,
 * ובחירה שגויה נרשמת בתחקיר כאירוע נפרד לחלוטין מסטייה בכיוון.
 *
 * ⚠️ מהו «פרט מבחין» קביל ומהו המרווח הנדרש בין פרטים דומים לא אומתו מול חומר
 * הקורס — ראו docs/COURSE_CONTENT_MATRIX.md.
 */

export type IdentificationChoice = {
  checkpointId: string;
  /** מזהה הפרט שנבחר */
  chosenId: string;
  correctId: string;
  correct: boolean;
  /** המרחק בין הפרט שנבחר לפרט הנכון, במטרים */
  errorMeters: number;
};

type Props = {
  checkpoint: RouteCheckpoint;
  onResolve: (choice: IdentificationChoice) => void;
};

export function IdentificationChallenge({ checkpoint, onResolve }: Props) {
  const dialogRef = useRef<HTMLDivElement>(null);
  useModalFocus(dialogRef, true);
  const [wrong, setWrong] = useState<string | null>(null);

  /**
   * המועמדים: הפרט הנכון ושני הדומים לו, בסדר קבוע לפי מזהה — כדי שהתשובה לא
   * תהיה «תמיד הראשון» ולא תשתנה בין רינדורים.
   */
  const candidates = useMemo(() => {
    const correct = checkpoint.landmarkId ? findLandmark(checkpoint.landmarkId) : undefined;
    if (!correct) return [] as Landmark[];
    return [correct, ...confusableWith(correct.id)]
      .slice(0, 3)
      .sort((a, b) => a.id.localeCompare(b.id));
  }, [checkpoint.landmarkId]);

  const correct = checkpoint.landmarkId ? findLandmark(checkpoint.landmarkId) : undefined;
  if (!correct || candidates.length < 2) return null;

  const choose = (landmark: Landmark) => {
    const isCorrect = landmark.id === correct.id;
    if (!isCorrect) {
      // בחירה שגויה אינה סוגרת את החלון: החניך חוזר להסתכל בשטח, וזה התרגיל.
      setWrong(landmark.id);
    }
    onResolve({
      checkpointId: checkpoint.id,
      chosenId: landmark.id,
      correctId: correct.id,
      correct: isCorrect,
      errorMeters: distanceBetween(landmark.position, correct.position),
    });
  };

  return (
    <div className="modal-scrim" role="presentation">
      <div className="modal-card identification-card" role="dialog" aria-modal="true" aria-labelledby="identify-title" ref={dialogRef}>
        <h2 id="identify-title">איזה פרט זה?</h2>
        <p className="modal-body">
          הגעתם לנקודת הזיהוי «{checkpoint.label}». בגזרה יש כמה פרטים שנראים דומה — הסתכלו בשטח,
          חפשו את הפרט המבחין, ורק אז בחרו.
        </p>
        <ul className="identification-options">
          {candidates.map((landmark) => (
            <li key={landmark.id}>
              <button
                type="button"
                className={wrong === landmark.id ? 'identification-option wrong' : 'identification-option'}
                onClick={() => choose(landmark)}
              >
                <strong>{landmark.label}</strong>
                <small>{landmark.distinguishingFeature ?? landmark.description}</small>
              </button>
            </li>
          ))}
        </ul>
        {wrong && (
          <p className="modal-note" role="alert">
            זה לא הפרט הזה. השוו שוב את הפרט המבחין למה שאתם רואים בשטח.
          </p>
        )}
      </div>
    </div>
  );
}
