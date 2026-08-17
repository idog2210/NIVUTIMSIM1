import {
  ArrowLeft,
  ArrowRight,
  Compass,
  Crosshair,
  Flag,
  Map,
  MapPin,
  Route,
  Ruler,
  Target,
  Timer,
} from 'lucide-react';
import type { MissionConfig } from '../types';
import { azimuthBetween, distanceBetween, gridToMagnetic, nizToString } from '../engine/coordinates';
import { declinationDegrees, goalFeature, identificationTargets, lessonPrerequisites } from '../content/missions';
import { findSkill, skillLabel } from '../content/skills';
import { Degrees, Meters } from './Measure';

type MissionBriefingProps = {
  mission: MissionConfig;
  onStart: () => void;
  onBack: () => void;
};

/**
 * תדריך המשימה — מוצג **לפני כל ניסיון**, כולל ניסיון חוזר.
 *
 * כל הערכים נקראים מקובץ התוכן: שינוי successRadius, description או
 * magneticDeclination ב־missions.ts משתקף כאן בלי שינוי קוד. קודם לכן רדיוס
 * ההצלחה — שקובע pass/fail של כל התרגיל — לא הופיע באף מחרוזת בממשק, והוזכר
 * לראשונה רק במשפט הכישלון בתחקיר.
 */
export function MissionBriefing({ mission, onStart, onBack }: MissionBriefingProps) {
  const isStatic = mission.movement === 'static';
  const targets = identificationTargets(mission);
  const straightDistance = distanceBetween(mission.start, mission.goal);
  const straightAzimuth = azimuthBetween(mission.start, mission.goal);
  const declination = declinationDegrees(mission);
  const straightMagneticAzimuth = gridToMagnetic(straightAzimuth, declination);
  const criteria = mission.successCriteria;
  const targetFeature = goalFeature(mission);
  // כשהיעד נמסר כנ.צ., התדריך אינו מוסר את המרחק ואת האזימוט: אלה בדיוק המדידות
  // שהחניך אמור לבצע בעצמו אחרי ששרטט את הנקודה.
  const goalNiz = mission.goalDeliveredAsNiz ? nizToString(mission.goal) : null;
  const prerequisites = lessonPrerequisites(mission);

  const tools = [
    { label: 'מפה', detail: mission.positionAid === 'live'
      ? 'מציגה את מיקומכם בזמן אמת (מצב אימון)'
      : mission.positionAid === 'lastConfirmed'
        ? 'מציגה רק את הערכת המיקום האחרונה שתסמנו'
        : 'אינה מציגה את מיקומכם כלל' },
    { label: 'מצפן', detail: 'מציג את ציר ההליכה, לא את הכיוון אל היעד' },
    { label: 'סיפור דרך', detail: mission.checkpoints.length
      ? `${mission.checkpoints.length} נקודות אימות מוגדרות מראש`
      : 'טקסט חופשי והזנת אזימוט לכל מקטע' },
  ];

  return (
    <main className="briefing-screen">
      <header className="debrief-topbar shell-width">
        <button className="quiet-button light-text" type="button" onClick={onBack}><ArrowRight size={19} /> חזרה לאקדמיה</button>
        <div className="brand-lockup compact"><span className="brand-mark"><Compass size={22} /></span><strong>מצפן השטח</strong></div>
      </header>

      <section className="briefing-hero shell-width">
        <span className="section-kicker">תדריך משימה {mission.code}</span>
        <h1>{mission.title}</h1>
        <p className="briefing-subtitle">{mission.description}</p>
        {mission.draft && (
          <p className="draft-badge wide">
            טיוטה — תוכן היחידה, המינוח וספי הדיוק טרם אומתו מול חומרי הקורס. המשימה ניתנת לתרגול,
            אך אינה נספרת בהתקדמות.
          </p>
        )}
      </section>

      <section className="briefing-grid shell-width">
        <article className="briefing-card">
          <div className="card-heading"><div><span className="section-kicker">מטרת הלמידה</span><h2>בסוף השיעור תדעו…</h2></div><Target size={21} /></div>
          {/*
            מטרת הלמידה היא משפט אחד מדיד ולא סיסמה — היא נאכפת בשומר התוכן:
            שיעור זמין בלי מטרת למידה נפסל בטעינת המודול.
          */}
          <p className="briefing-goal">{mission.learningObjective}</p>
          <p className="briefing-subtitle">{mission.objective.summary}</p>
          <div className="skill-tags">
            {mission.teachesSkills.map((skill) => <span key={skill}>{skillLabel(skill)}</span>)}
            <span>{mission.difficulty}</span>
          </div>
          {/* מיומנויות הקדם מוצגות כתנאי כניסה גלוי, לפני שהחניך מתחיל */}
          {prerequisites.length > 0 && (
            <div className="briefing-prerequisites">
              <strong>מיומנויות קדם</strong>
              <ul>
                {prerequisites.map((skill) => {
                  const definition = findSkill(skill);
                  return (
                    <li key={skill}>
                      <b>{definition?.label ?? skill}</b>
                      <small>{definition?.statement}</small>
                    </li>
                  );
                })}
              </ul>
              <p className="tool-note">
                ⚠️ עץ המיומנויות וסדר השיעורים הם הנחה פנימית ואינם תוכנית מאושרת —
                כל הצמתים מסומנים בקוד כ־assumed.
              </p>
            </div>
          )}
          <ol className="briefing-steps">
            {mission.objective.steps.map((step) => <li key={step}>{step}</li>)}
          </ol>
        </article>

        <article className="briefing-card">
          <div className="card-heading"><div><span className="section-kicker">איך נמדדת ההצלחה</span><h2>תנאי ההצלחה</h2></div><Flag size={21} /></div>
          <ul className="briefing-criteria">
            {criteria.kind === 'reach-point' ? (
              <>
                {/* היעד נמסר כפרט שאפשר לזהות בעין, ולא רק כזוג קואורדינטות:
                    החניך אמור לדעת שהגיע לפני שהמערכת מודיעה לו. */}
                {targetFeature && (
                  <li><Target size={17} /> <b>היעד: {targetFeature.label}</b> — {targetFeature.description}</li>
                )}
                {goalNiz && (
                  <li>
                    <MapPin size={17} /> <b>נ.צ. היעד: <bdi>{goalNiz}</bdi></b> — שרטטו אותו בעצמכם על הגיליון.
                    שגיאת השרטוט תדווח בתחקיר.
                  </li>
                )}
                <li><Flag size={17} /> הגעה לטווח של <Meters value={criteria.successRadius} /> מהיעד.</li>
                <li>
                  <Compass size={17} /> רף הדיוק באזימוט: <Degrees value={criteria.azimuthToleranceDegrees} />.
                  {criteria.azimuthGraded ? ' האזימוט שתזינו נבדק ומהווה תנאי הצלחה.' : ' מוצג בתחקיר כמדידה, ואינו חוסם מעבר.'}
                </li>
              </>
            ) : (
              <>
                <li><Crosshair size={17} /> זיהוי {criteria.requiredIdentifications} מתוך {targets.length} פרטי השטח המסומנים.</li>
                <li><Compass size={17} /> שגיאת הצפנה של עד <Degrees value={criteria.maxOrientationErrorDegrees} /> ברגע היציאה לשטח.</li>
              </>
            )}
          </ul>
          <p className="tool-note">
            ⚠️ ערכי הסף הם ברירות מחדל פנימיות שלא אומתו מול חומר הקורס
            (docs/COURSE_CONTENT_MATRIX.md) ואינם ערך הוראה.
          </p>
        </article>

        <article className="briefing-card">
          <div className="card-heading"><div><span className="section-kicker">נתוני הרשימה</span><h2>מספרים לפני היציאה</h2></div><Ruler size={21} /></div>
          <div className="metric-grid">
            {!isStatic && !goalNiz && (
              <>
                <article><Route size={20} /><span>מרחק אווירי ליעד</span><strong><Meters value={straightDistance} /></strong></article>
                <article><Compass size={20} /><span>אזימוט מפה ישיר</span><strong><Degrees value={straightAzimuth} pad /></strong></article>
                <article><Compass size={20} /><span>אותו כיוון במצפן</span><strong><Degrees value={straightMagneticAzimuth} pad /></strong></article>
              </>
            )}
            {!isStatic && goalNiz && (
              <article><MapPin size={20} /><span>נ.צ. היעד</span><strong><bdi>{goalNiz}</bdi></strong></article>
            )}
            <article><MapPin size={20} /><span>הפרש הצפונים</span><strong>{declination > 0 ? '+' : ''}<Degrees value={declination} /></strong></article>
            <article><Timer size={20} /><span>משך משוער</span><strong>{mission.duration}</strong></article>
          </div>
          {!isStatic && (
            <p className="tool-note">
              הפרש הצפונים חל על כל אזימוט: מאזימוט מפה למצפן — מפחיתים אותו; ממצפן למפה — מוסיפים.
              מקור הערך: {mission.magneticDeclination.sourceRef ?? 'לא אומת מול מקור חיצוני'}.
            </p>
          )}
          {mission.checkpoints.length > 0 && (
            <ul className="briefing-checkpoints">
              {mission.checkpoints.map((checkpoint, index) => (
                <li key={checkpoint.id}>
                  <span className="segment-badge">{String.fromCharCode(1488 + index)}</span>
                  <span><b>{checkpoint.label}</b><small>{checkpoint.description}</small></span>
                </li>
              ))}
            </ul>
          )}
        </article>

        <article className="briefing-card">
          <div className="card-heading"><div><span className="section-kicker">מה יש בידיים</span><h2>כלים זמינים בשיעור זה</h2></div><Map size={21} /></div>
          <ul className="briefing-tools">
            {tools.map((tool) => <li key={tool.label}><b>{tool.label}</b><small>{tool.detail}</small></li>)}
          </ul>
          <p className="tool-note">
            שלבי המשימה: {mission.phases.join(' ← ')}.
          </p>
        </article>
      </section>

      <footer className="briefing-actions shell-width">
        <button className="primary-button" type="button" onClick={onStart} autoFocus>
          יציאה לשטח <ArrowLeft size={19} />
        </button>
        <button className="secondary-button" type="button" onClick={onBack}>חזרה לתפריט</button>
      </footer>
    </main>
  );
}
