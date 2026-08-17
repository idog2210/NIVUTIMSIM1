import { useEffect } from 'react';
import type { RefObject } from 'react';

const FOCUSABLE = 'a[href],button:not([disabled]),input:not([disabled]),select:not([disabled]),textarea:not([disabled]),[tabindex]:not([tabindex="-1"])';

/**
 * לכידת פוקוס בחלון מודאלי.
 *
 * בלי זה משתמש קורא מסך «נופל» מתוך חלון פתוח אל כפתורי ה־HUD ואל הקנבס
 * שמאחוריו: כל ארבעת הלוחות סומנו `role="dialog"` אך אף אחד לא מיקד פוקוס, לא
 * לכד Tab ולא החזיר את הפוקוס לכפתור שפתח אותו.
 */
export function useModalFocus(ref: RefObject<HTMLElement | null>, enabled = true) {
  useEffect(() => {
    if (!enabled) return;
    const container = ref.current;
    if (!container) return;
    const previouslyFocused = document.activeElement as HTMLElement | null;
    const heading = container.querySelector<HTMLElement>('[data-modal-title]') ?? container;
    heading.focus?.();

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Tab') return;
      const focusable = Array.from(container.querySelectorAll<HTMLElement>(FOCUSABLE))
        .filter((element) => element.offsetParent !== null || element === document.activeElement);
      if (!focusable.length) return;
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };

    container.addEventListener('keydown', handleKeyDown);
    return () => {
      container.removeEventListener('keydown', handleKeyDown);
      previouslyFocused?.focus?.();
    };
  }, [enabled, ref]);
}
