import { Component } from 'react';
import type { ErrorInfo, ReactNode } from 'react';

type ErrorBoundaryState = { error: Error | null };

/**
 * רשת ביטחון אחרונה סביב כל העץ.
 *
 * בניית הקשר ה־WebGL ובניית העולם מתרחשות בתוך בנאי המנוע. כשהן נכשלות — מנהל
 * התקן ישן, GPU חסום במדיניות ארגונית, חיבור RDP או מכונה וירטואלית במעבדת
 * מחשבים — React מפרק את כל העץ, והחניך רואה מסך לבן ריק בלי הסבר ובלי דרך
 * לחזור לתפריט. כאן הוא מקבל הודעה בעברית וכפתור התאוששות.
 */
export class ErrorBoundary extends Component<{ children: ReactNode }, ErrorBoundaryState> {
  state: ErrorBoundaryState = { error: null };

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('מצפן השטח — תקלה לא מטופלת', error, info.componentStack);
  }

  render() {
    if (!this.state.error) return this.props.children;
    return (
      <main className="app-failure" role="alert">
        <h1>אירעה תקלה בהפעלת התצוגה</h1>
        <p>
          התצוגה התלת־ממדית לא הצליחה לעלות במחשב הזה. אפשר לנסות שוב; אם התקלה חוזרת,
          עדכנו את מנהל ההתקן הגרפי או הריצו את התוכנה במחשב אחר.
        </p>
        <pre className="app-failure-detail">{this.state.error.message}</pre>
        <button className="primary-button" type="button" onClick={() => this.setState({ error: null })}>
          חזרה לתפריט
        </button>
      </main>
    );
  }
}
