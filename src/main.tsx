import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import { ErrorBoundary } from './components/ErrorBoundary';
import { previewMission, missionTerrainIdentity } from './content/missions';
import { primeTerrainCache } from './engine/terrainCache';
import './styles.css';

function mount() {
  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <ErrorBoundary>
        <App />
      </ErrorBoundary>
    </StrictMode>,
  );
}

/*
 * חימום מטמון הגזרה לפני הרינדור הראשון.
 *
 * המסך הראשון מחזיק תצוגה תלת־ממדית חיה, ולכן הרגע שבו הוא נבנה הוא גם הרגע
 * שבו התבליט נדרש. קריאה מהאחסון היא עשרות מילישניות; בנייה מחדש היא כשתי
 * שניות. `finally` ולא `then`: תקלת אחסון אינה יכולה למנוע את עליית האפליקציה —
 * במקרה כזה הגזרה פשוט נבנית, בדיוק כמו קודם.
 */
primeTerrainCache(missionTerrainIdentity(previewMission)).finally(mount);
