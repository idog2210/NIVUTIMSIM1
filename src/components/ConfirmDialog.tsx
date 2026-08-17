import { useRef } from 'react';
import { useModalFocus } from '../hooks/useModalFocus';

type ConfirmDialogProps = {
  title: string;
  body: string;
  confirmLabel: string;
  cancelLabel?: string;
  tone?: 'default' | 'destructive';
  onConfirm: () => void;
  onCancel: () => void;
};

/**
 * דיאלוג אישור לפעולה שאין ממנה חזרה.
 *
 * הפוקוס הראשוני יושב על **ביטול** במכוון: קליק אחד שגוי על «סיום ניווט» מחק עד
 * כה ניסיון שלם, וברירת המחדל של דיאלוג הרסני צריכה להיות הפעולה הבטוחה.
 */
export function ConfirmDialog({ title, body, confirmLabel, cancelLabel = 'ביטול', tone = 'default', onConfirm, onCancel }: ConfirmDialogProps) {
  const ref = useRef<HTMLDivElement>(null);
  useModalFocus(ref);

  return (
    <div className="modal-scrim" onMouseDown={(event) => { if (event.target === event.currentTarget) onCancel(); }}>
      <div className="confirm-dialog" role="alertdialog" aria-modal="true" aria-labelledby="confirm-title" ref={ref}>
        <h2 id="confirm-title" tabIndex={-1}>{title}</h2>
        <p>{body}</p>
        <div className="confirm-actions">
          <button className="secondary-button" type="button" data-modal-title tabIndex={0} onClick={onCancel} autoFocus>{cancelLabel}</button>
          <button className={tone === 'destructive' ? 'primary-button destructive' : 'primary-button'} type="button" onClick={onConfirm}>{confirmLabel}</button>
        </div>
      </div>
    </div>
  );
}
