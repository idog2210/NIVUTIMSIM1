import { useEffect, useMemo, useState } from 'react';
import { academyMissions, applyMissionTerrain, countedMissions, findMission } from './content/missions';
import type { DrillId } from './content/drills';
import { Debrief } from './components/Debrief';
import { DrillScreen } from './components/DrillScreen';
import { InstructorView } from './components/InstructorView';
import { MainMenu } from './components/MainMenu';
import { MissionBriefing } from './components/MissionBriefing';
import { SimulationShell } from './components/SimulationShell';
import { MAX_PROFILE_ATTEMPTS, masteryFor } from './engine/mastery';
import { useProgress } from './hooks/useProgress';
import { appendAttempt } from './hooks/storage';
import type { AttemptRecord, DebriefData, WorldPoint } from './types';

type Screen = 'menu' | 'briefing' | 'simulation' | 'debrief' | 'instructor' | 'drill';

const firstAvailable = academyMissions.find((mission) => mission.available) ?? academyMissions[0];

export default function App() {
  const {
    progress, setProgress, profiles, activeProfileId, activeProfileName,
    selectProfile, createProfile, deleteProfile, resetProfile, renameProfile,
  } = useProgress();
  const [screen, setScreen] = useState<Screen>('menu');
  const [debrief, setDebrief] = useState<DebriefData | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [missionId, setMissionId] = useState(firstAvailable.id);
  const [drill, setDrill] = useState<DrillId>('pace-calibration');
  /** תכנון שמועבר לניסיון הבא כשהחניך בוחר «ניסיון חוזר עם אותו תכנון» */
  const [carriedPlan, setCarriedPlan] = useState<{ route: WorldPoint[]; story: string; azimuths: Record<number, string> } | null>(null);
  /**
   * ה־seed שהניסיון הנוכחי רץ עליו. `null` = ה־seed שהמשימה מגדירה.
   *
   * זה מה שמפריד בין «ניסיון נוסף» — אותו עולם בדיוק, כולל מיקום כל עץ — לבין
   * «ניווט חדש באותו קושי», שמגריל גזרה אחרת מאותו פרופיל. בלי ההפרדה הזו החניך
   * משנן מפה אחת במקום ללמוד לנווט.
   */
  const [seedOverride, setSeedOverride] = useState<number | null>(null);

  // המשימה נבחרת לפי המזהה שהתפריט העביר, ולא לפי משימה קבועה אחת.
  const base = findMission(missionId) ?? firstAvailable;
  /*
   * הגזרה מוחלת **בתוך** גזירת המשימה, ולא בשלב נפרד: ‏`applyMissionTerrain`
   * מחזירה את המשימה כפי שהיא בגזרה שהוחלה — ב־seed הסקר זו המשימה עצמה, וב־seed
   * אחר זו אותה משימה עם זוג התחלה־יעד שנדגם מחדש. אובייקט משימה אחד בלבד עובר
   * לכל המסכים, ולכן אין שני מקורות אמת.
   */
  const mission = useMemo(
    () => applyMissionTerrain(seedOverride === null ? base : { ...base, seed: seedOverride }),
    [base, seedOverride],
  );

  /*
   * הגזרה מוחלת **לפני** שמסך כלשהו נבנה: המנוע, המפה והתחקיר קוראים כולם את
   * אותו מודול תבליט, ואם הוא לא הוחל עדיין הם היו מציירים את הגזרה הקודמת.
   */

  // מתג «ממשק גדול» חייב לחול על כל המסכים, ולכן הוא יושב על שורש המסמך.
  useEffect(() => {
    document.documentElement.dataset.largeInterface = progress.largeInterface ? 'on' : 'off';
  }, [progress.largeInterface]);

  /**
   * רישום ניסיון בהיסטוריית הפרופיל.
   *
   * כישלונות ופרישות הם החומר החינוכי החשוב ביותר בניווט, וקודם לכן הם נמחקו
   * ברגע החזרה לתפריט — התחקיר חי ב־state של App בלבד. כאן כל ניסיון נשמר,
   * וממנו נגזרת השליטה בשיעור במקום «וי» אחרי הצלחה מקרית אחת.
   */
  const recordAttempt = (record: AttemptRecord) => {
    setProgress((current) => {
      const attempts = [...current.attempts, record].slice(-MAX_PROFILE_ATTEMPTS);
      const next = { ...current, attempts };
      // הנעילה נפתחת לפי **שליטה** בכל שיעור שנספר, ולא לפי אורך מערך המזהים.
      const mastered = countedMissions.filter((item) => masteryFor(item, attempts).mastered).map((item) => item.id);
      const completedAcademy = Array.from(new Set([...current.completedAcademy, ...mastered]));
      return {
        ...next,
        completedAcademy,
        fullNavigationUnlocked: countedMissions.every((item) => masteryFor(item, attempts).mastered),
      };
    });
  };

  const finish = (data: DebriefData) => {
    setDebrief(data);
    // כל ניסיון נשמר להיסטוריה ולייצוא, גם כשהוא נכשל — זה מה שמאפשר למדריך
    // לראות היכן הכיתה כולה נשברת.
    appendAttempt({
      id: `${mission.id}-${data.finishedAt}`,
      profileId: activeProfileId,
      profileName: activeProfileName,
      missionId: mission.id,
      missionCode: mission.code,
      finishedAt: data.finishedAt,
      data,
    });
    recordAttempt({
      missionId: mission.id,
      finishedAt: data.finishedAt,
      // משימת טיוטה נספרת בהיסטוריה אך אינה נחשבת הצלחה שמזיזה את ההתקדמות,
      // עד שתוכנה יאומת מול חומר הקורס.
      success: data.success && !mission.draft,
      abandoned: false,
      distanceToGoal: data.distanceToGoal,
      meanAzimuthError: data.meanAzimuthError,
      pacingErrorPercent: data.meanPacingErrorPercent,
      deviationEvents: data.deviation ? 1 : 0,
      checkpointsPassed: data.checkpointsPassed.length,
      checkpointsTotal: mission.checkpoints.length,
    });
    setScreen('debrief');
  };

  /** פרישה באמצע — נשמרת כניסיון שננטש, ואינה שוברת רצף שליטה ואינה בונה אותו */
  const abandon = () => {
    recordAttempt({
      missionId: mission.id,
      finishedAt: Date.now(),
      success: false,
      abandoned: true,
      distanceToGoal: 0,
      meanAzimuthError: null,
      pacingErrorPercent: null,
      deviationEvents: 0,
      checkpointsPassed: 0,
      checkpointsTotal: mission.checkpoints.length,
    });
    setScreen('menu');
  };

  const openBriefing = (id: string) => {
    setMissionId(id);
    setCarriedPlan(null);
    setSeedOverride(null);
    setScreen('briefing');
  };

  const startMission = () => {
    setAttempt((value) => value + 1);
    setScreen('simulation');
  };

  // ניסיון חוזר עובר גם הוא דרך התדריך: תרגיל שקריטריון ההצלחה שלו נחשף רק
  // אחרי הכישלון אינו ניתן לתחקור.
  const retry = (keepPlan: boolean) => {
    setCarriedPlan(keepPlan && debrief
      ? { route: debrief.plannedRoute, story: debrief.story, azimuths: {} }
      : null);
    setScreen('briefing');
  };

  /**
   * ניווט חדש באותו קושי: אותו פרופיל שטח, seed אחר.
   *
   * הציר המתוכנן **אינו** נשמר — הוא שייך לעולם הקודם. ה־seed נגזר משעון הקיר
   * ולכן כל לחיצה נותנת גזרה אחרת, אבל מרגע שהוגרל הוא קבוע לאורך הניסיון כולו
   * ומייצר עולם זהה ביט־לביט בכל מסך.
   */
  const newWorld = () => {
    setSeedOverride(Math.floor(Math.random() * 2_000_000_000));
    setCarriedPlan(null);
    setScreen('briefing');
  };

  if (screen === 'briefing') {
    return <MissionBriefing mission={mission} onStart={startMission} onBack={() => setScreen('menu')} />;
  }
  if (screen === 'simulation') {
    return (
      <SimulationShell
        key={`${mission.id}-${attempt}`}
        mission={mission}
        progress={progress}
        onProgressChange={(update) => setProgress(update)}
        onFinish={finish}
        onRestart={() => setAttempt((value) => value + 1)}
        onAbort={abandon}
        initialRoute={carriedPlan?.route}
        initialStory={carriedPlan?.story}
        initialAzimuths={carriedPlan?.azimuths}
      />
    );
  }
  if (screen === 'debrief' && debrief) {
    return (
      <Debrief
        data={debrief}
        mission={mission}
        profileName={activeProfileName}
        onRetry={retry}
        onNewWorld={newWorld}
        onMenu={() => setScreen('menu')}
      />
    );
  }
  if (screen === 'instructor') {
    return <InstructorView onBack={() => setScreen('menu')} />;
  }
  if (screen === 'drill') {
    return (
      <DrillScreen
        drill={drill}
        progress={progress}
        onProgressChange={(update) => setProgress(update)}
        onBack={() => setScreen('menu')}
      />
    );
  }
  return (
    <MainMenu
      progress={progress}
      onProgressChange={(update) => setProgress(update)}
      onStart={openBriefing}
      onDrill={(id) => { setDrill(id); setScreen('drill'); }}
      onInstructor={() => setScreen('instructor')}
      profiles={{
        profiles,
        activeProfileId,
        activeProfileName,
        onSelect: selectProfile,
        onCreate: createProfile,
        onDelete: deleteProfile,
        onReset: resetProfile,
        onRename: renameProfile,
      }}
    />
  );
}
