import {
  Check,
  ChevronLeft,
  Compass,
  Crosshair,
  Footprints,
  LockKeyhole,
  Map,
  Minus,
  Mountain,
  Plus,
  Route,
  Settings2,
  Users,
} from 'lucide-react';
import { useState } from 'react';
import {
  academyMissions,
  countedMissions,
  playableMissions,
  previewMission,
} from '../content/missions';
import { DRILL_SUBTITLES, DRILL_TITLES, type DrillId } from '../content/drills';
import { attemptsFor, masteryFor } from '../engine/mastery';
import type { MissionConfig, ProgressState } from '../types';
import { Count, Ratio } from './Measure';
import type { ProfileControls } from './SettingsPanel';
import { SettingsPanel } from './SettingsPanel';
import { TerrainViewport } from './TerrainViewport';

type MainMenuProps = {
  progress: ProgressState;
  onProgressChange: (update: Partial<ProgressState>) => void;
  onStart: (missionId: string) => void;
  onDrill: (drill: DrillId) => void;
  onInstructor: () => void;
  profiles: ProfileControls;
};

const DRILLS: DrillId[] = ['pace-calibration', 'distance-estimation'];

const attemptDate = (timestamp: number) => new Date(timestamp).toLocaleDateString('he-IL');

const missionIcons = [Crosshair, Footprints, Compass, Route, Map, Mountain, Compass];

/**
 * מסך הבית.
 *
 * ## למה כל־כך מעט טקסט
 *
 * הכרטיס נשא קודם שמונה גושי טקסט לכל שיעור — כותרת, תת־כותרת, תיאור, מטרת
 * למידה, מיומנויות קדם, תווית טיוטה, שלושה קריטריונים עם שורת הסבר לכל אחד,
 * ושורת מטה — כפול שבעה שיעורים. מסך שמציג הכול בבת אחת אינו מציג דבר: הוא
 * מכריח לקרוא 60 שורות כדי לענות על השאלה היחידה שבגללה נכנסים לכאן, «מה אני
 * עושה עכשיו».
 *
 * החלוקה כאן היא לפי **מתי המידע נחוץ**:
 *
 * - מה עושים עכשיו → הגיבור, פריט אחד ובלי חלופות.
 * - מה יש בקורס → רשת כרטיסים בשורה אחת של תיאור לכל אחד.
 * - מה בדיוק נדרש כדי לעבור שיעור → נפתח בכרטיס עצמו, בלחיצה, ליד השיעור
 *   שמעניין כרגע.
 * - כל השאר — תיאור מלא, מטרת למידה, מיומנויות קדם, ההסבר על טיוטה, ספי הדיוק —
 *   כבר מוצג ב־`MissionBriefing`, שנפתח לפני **כל** ניסיון. אין כאן מידע שנמחק,
 *   רק מידע שהוזז למקום שבו הוא נדרש.
 */
export function MainMenu({ progress, onProgressChange, onStart, onDrill, onInstructor, profiles }: MainMenuProps) {
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [openDetails, setOpenDetails] = useState<string | null>(null);

  // המונה סופר רק משימות שנספרות בהתקדמות — זמינות ולא־טיוטה. רשומות ישנות
  // ב־localStorage אינן מנפחות אותו, וגם משימת טיוטה שהושלמה אינה מזיזה אותו.
  const completedCount = countedMissions.filter((mission) => masteryFor(mission, progress.attempts).mastered).length;
  const completedFraction = countedMissions.length === 0 ? 0 : completedCount / countedMissions.length;
  /*
   * «הבא בתור» הוא השיעור הזמין הראשון שטרם נשלט — ולא פשוט הראשון ברשימה.
   * זו כל עבודת הגיבור: להסיר את ההחלטה, לא להציג אותה יפה יותר.
   */
  const nextLesson: MissionConfig = playableMissions.find((mission) => !masteryFor(mission, progress.attempts).mastered)
    ?? playableMissions[0]
    ?? academyMissions[0];
  const allMastered = completedCount === countedMissions.length && countedMissions.length > 0;

  return (
    <main className="home">
      <div className="home-backdrop" aria-hidden="true">
        <TerrainViewport mission={previewMission} mode="preview" settings={progress} />
        <div className="home-backdrop-fade" />
      </div>

      <header className="home-bar shell-width">
        <div className="brand-lockup">
          <span className="brand-mark" aria-hidden="true"><Compass size={22} strokeWidth={1.8} /></span>
          <strong>מצפן השטח</strong>
        </div>
        <div className="home-bar-actions">
          <span className="profile-chip">{profiles.activeProfileName}</span>
          <button className="quiet-button" type="button" onClick={onInstructor}>
            <Users size={18} /> מדריך
          </button>
          <button className="quiet-button" type="button" onClick={() => setSettingsOpen(true)}>
            <Settings2 size={18} /> הגדרות
          </button>
        </div>
      </header>

      <section className="home-hero shell-width">
        <h1>קוראים את המפה.<br /><span>מבינים את השטח.</span></h1>
        <div className="home-launch">
          <button className="primary-button" type="button" onClick={() => onStart(nextLesson.id)}>
            {allMastered ? 'תרגול חוזר' : 'המשך אימון'} <ChevronLeft size={19} />
          </button>
          <p className="home-next">
            הבא בתור · <bdi className="num">{nextLesson.code}</bdi> {nextLesson.title}
          </p>
        </div>
        <div className="home-progress">
          <span><Ratio done={completedCount} total={countedMissions.length} /> שיעורים בשליטה</span>
          <span className="meter" aria-hidden="true"><i style={{ width: `${completedFraction * 100}%` }} /></span>
        </div>
      </section>

      <section className="home-section shell-width" aria-labelledby="academy-heading">
        <div className="home-section-head">
          <h2 id="academy-heading">אקדמיית ניווט</h2>
          <span><Count value={playableMissions.length} /> משימות זמינות</span>
        </div>

        <div className="lesson-grid">
          {academyMissions.map((mission, index) => {
            const Icon = missionIcons[index] ?? Compass;
            const mastery = masteryFor(mission, progress.attempts);
            const history = attemptsFor(progress.attempts, mission.id);
            const detailsOpen = openDetails === mission.id;
            const state = !mission.available ? 'is-locked' : mastery.mastered ? 'is-mastered' : 'is-open';
            return (
              <article
                className={`lesson ${state}${detailsOpen ? ' is-expanded' : ''}`}
                key={mission.id}
                aria-label={`משימה ${mission.code} · ${mission.title}${mission.available ? '' : ' · נעולה'}`}
              >
                <div className="lesson-top">
                  <span className="lesson-icon" aria-hidden="true">
                    {mastery.mastered ? <Check size={19} /> : mission.available ? <Icon size={19} /> : <LockKeyhole size={17} />}
                  </span>
                  <bdi className="lesson-code num">{mission.code}</bdi>
                  {mission.available && mission.draft && <span className="tag">טיוטה</span>}
                </div>

                <h3>
                  {mission.available ? (
                    // הכרטיס כולו הוא שטח הלחיצה: הכפתור נפרש עליו ב־::after, ולכן
                    // אין כאן חץ בגודל 38 פיקסלים שצריך לכוון אליו.
                    <button className="lesson-open" type="button" onClick={() => onStart(mission.id)}>
                      {mission.title}
                    </button>
                  ) : mission.title}
                </h3>
                <p>{mission.subtitle}</p>

                <div className="lesson-foot">
                  <span className="lesson-meta">{mission.difficulty} · {mission.duration}</span>
                  {mission.available ? (
                    <span className="lesson-score" title={`${mastery.met} מתוך ${mastery.total} קריטריונים`}>
                      <Ratio done={mastery.met} total={mastery.total} />
                      <span className="meter" aria-hidden="true">
                        <i style={{ width: `${mastery.total === 0 ? 0 : (mastery.met / mastery.total) * 100}%` }} />
                      </span>
                    </span>
                  ) : <span className="lesson-meta">נעול</span>}
                </div>

                {/*
                  הפירוט נפתח בכרטיס ואינו יושב בו: «מה בדיוק חסר לי» היא שאלה על
                  שיעור אחד בכל פעם, ולא על שבעה במקביל.
                */}
                {mission.available && (
                  <>
                    <button
                      className="lesson-toggle"
                      type="button"
                      aria-expanded={detailsOpen}
                      onClick={() => setOpenDetails(detailsOpen ? null : mission.id)}
                    >
                      {detailsOpen ? <Minus size={14} /> : <Plus size={14} />}
                      {detailsOpen ? 'סגירה' : 'קריטריונים'}
                    </button>
                    {detailsOpen && (
                      <div className="lesson-details">
                        <ul className="criteria">
                          {mastery.criteria.map((criterion) => (
                            <li key={criterion.label} className={criterion.met ? 'met' : 'missing'}>
                              <b>{criterion.label}</b><small>{criterion.detail}</small>
                            </li>
                          ))}
                        </ul>
                        {history.length > 0 && (
                          <ul className="attempt-history">
                            {[...history].reverse().slice(0, 5).map((attempt) => (
                              <li key={attempt.finishedAt} className={attempt.abandoned ? 'abandoned' : attempt.success ? 'passed' : 'failed'}>
                                <b>{attemptDate(attempt.finishedAt)}</b>
                                <small>
                                  {attempt.abandoned ? 'ננטש' : attempt.success ? 'הצלחה' : 'לא הושלם'}
                                  {attempt.meanAzimuthError !== null && ` · אזימוט ${attempt.meanAzimuthError.toFixed(1)}°`}
                                  {attempt.pacingErrorPercent !== null && ` · אומדן ${attempt.pacingErrorPercent.toFixed(0)}%`}
                                </small>
                              </li>
                            ))}
                          </ul>
                        )}
                      </div>
                    )}
                  </>
                )}
              </article>
            );
          })}
        </div>
      </section>

      {/*
        דרילים — תרגול מיומנות בודדת ברפטיציות, בלי לפתוח ניווט שלם. עד כה כל
        יחידת תרגול הייתה ניווט של 7–10 דקות, ולכן חניך שמתקשה בכיול צעד היה
        חייב לעבור ניווט שלם כדי לקבל ניסיון אחד.
      */}
      <section className="home-section shell-width" aria-labelledby="drills-heading">
        <div className="home-section-head">
          <h2 id="drills-heading">דרילים</h2>
          <span>מיומנות אחת, עשרות חזרות</span>
        </div>
        <div className="drill-grid">
          {DRILLS.map((drill) => (
            <article className="drill-card" key={drill}>
              <div>
                <h3>{DRILL_TITLES[drill]}</h3>
                <p>{DRILL_SUBTITLES[drill]}</p>
              </div>
              <div className="drill-card-foot">
                {/* מספר ולא משפט: זהו המדד האישי שהדריל מזיז, וכל השאר הוא הסבר */}
                <span className="drill-reading">
                  {drill === 'pace-calibration' && (
                    <><Count value={progress.stepsPer100m} /> <small>צעדים ל־100 מ׳</small></>
                  )}
                  {drill === 'distance-estimation' && (progress.estimationBiasPercent === null
                    ? <small>הטיה טרם נמדדה</small>
                    : <>{progress.estimationBiasPercent > 0 ? '+' : ''}{progress.estimationBiasPercent.toFixed(0)}% <small>הטיה</small></>)}
                </span>
                <button className="secondary-button" type="button" onClick={() => onDrill(drill)}>
                  כניסה <ChevronLeft size={16} />
                </button>
              </div>
            </article>
          ))}
        </div>
      </section>

      <section className="home-locked shell-width" aria-label="ניווטים מלאים נעולים">
        <LockKeyhole size={17} aria-hidden="true" />
        <span>ניווטים מלאים · ייפתחו בהשלמת האקדמיה</span>
        <span className="meter" aria-hidden="true"><i style={{ width: `${completedFraction * 100}%` }} /></span>
      </section>

      {settingsOpen && (
        <SettingsPanel
          progress={progress}
          onChange={onProgressChange}
          onClose={() => setSettingsOpen(false)}
          profiles={profiles}
        />
      )}
    </main>
  );
}
