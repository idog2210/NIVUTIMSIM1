import type { MissionConfig, MissionEvent, WorldPoint } from '../../types';
import { reachRadius } from '../../content/missions';
import { distanceBetween } from '../coordinates';
import type { PlayerState } from './PlayerController';

/**
 * רדיוס ההגעה לנקודת ציר מתוכננת, במטרים.
 *
 * ⚠️ ערך מימוש שלא אומת מול דרישות דיוק ההגעה בחומר הקורס
 * (docs/COURSE_CONTENT_MATRIX.md).
 */
export const WAYPOINT_REACH_RADIUS_METERS = 25;

/** מכפיל רדיוס ההצלחה שבו נדלק באנר «אתם בקרבת היעד» */
export const GOAL_BANNER_RADIUS_MULTIPLIER = 2;

/**
 * זיהוי הגעה בזמן אמת.
 *
 * עד כה המנוע לא בדק ולו פעם אחת את המרחק ליעד או לנקודות הציר — הציר חי כ־state
 * ב־React ולא הגיע למנוע כלל, ו־successRadius נבדק רק ברגע שהחניך לחץ «סיום».
 * אפשר היה לעבור בדיוק דרך היעד ולא לדעת.
 */
export class MissionEventTracker {
  private readonly mission: MissionConfig;
  private readonly emit: (event: MissionEvent) => void;
  private plannedRoute: WorldPoint[] = [];
  private readonly reachedWaypoints = new Set<number>();
  private readonly passedCheckpoints = new Set<string>();
  private readonly reachedKnownPoints = new Set<string>();
  private goalAnnounced = false;
  private wasBlocked = false;

  constructor(mission: MissionConfig, emit: (event: MissionEvent) => void) {
    this.mission = mission;
    this.emit = emit;
  }

  setPlannedRoute(points: WorldPoint[]) {
    this.plannedRoute = points.map((point) => ({ ...point }));
    this.reachedWaypoints.clear();
    // נקודת הזינוק אינה «הגעה»: היא הנקודה שממנה יוצאים.
    this.reachedWaypoints.add(0);
    this.goalAnnounced = false;
  }

  get checkpointsPassed() {
    return [...this.passedCheckpoints];
  }

  /** הנקודות המוכרות שהחניך הגיע אליהן — תנאי ההצלחה של תרגיל ההתאוששות */
  get knownPointsReached() {
    return [...this.reachedKnownPoints];
  }

  update(state: PlayerState) {
    const { position, elapsedSeconds, distanceWalked } = state;

    if (state.slopeBlocked && !this.wasBlocked) {
      this.emit({ kind: 'slope-blocked', t: elapsedSeconds, distance: distanceWalked, label: 'המדרון חסם את התנועה' });
    }
    this.wasBlocked = state.slopeBlocked;

    this.plannedRoute.forEach((waypoint, index) => {
      if (this.reachedWaypoints.has(index)) return;
      if (distanceBetween(position, waypoint) > WAYPOINT_REACH_RADIUS_METERS) return;
      this.reachedWaypoints.add(index);
      this.emit({
        kind: 'waypoint',
        t: elapsedSeconds,
        distance: distanceWalked,
        label: `נקודה ${index}`,
        id: String(index),
        offsetMeters: distanceBetween(position, waypoint),
      });
    });

    this.mission.checkpoints.forEach((checkpoint) => {
      if (this.passedCheckpoints.has(checkpoint.id)) return;
      const offset = distanceBetween(position, checkpoint.position);
      if (offset > checkpoint.radius) return;
      this.passedCheckpoints.add(checkpoint.id);
      this.emit({
        kind: 'checkpoint',
        t: elapsedSeconds,
        distance: distanceWalked,
        label: checkpoint.label,
        id: checkpoint.id,
        offsetMeters: offset,
      });
    });

    // נקודה מוכרת אינה נקודת אימות: הגעה אליה **סוגרת** את תרגיל ההתאוששות,
    // ולכן היא נרשמת בנפרד ומדווחת לחניך בניסוח אחר.
    this.mission.knownPoints.forEach((known) => {
      if (this.reachedKnownPoints.has(known.id)) return;
      const offset = distanceBetween(position, known.position);
      if (offset > known.radius) return;
      this.reachedKnownPoints.add(known.id);
      this.emit({
        kind: 'known-point',
        t: elapsedSeconds,
        distance: distanceWalked,
        label: known.label,
        id: known.id,
        offsetMeters: offset,
      });
    });

    const radius = reachRadius(this.mission);
    if (radius > 0 && !this.goalAnnounced) {
      const toGoal = distanceBetween(position, this.mission.goal);
      if (toGoal <= radius * GOAL_BANNER_RADIUS_MULTIPLIER) {
        this.goalAnnounced = true;
        this.emit({
          kind: 'goal-near',
          t: elapsedSeconds,
          distance: distanceWalked,
          label: 'אתם בקרבת נקודת היעד',
          offsetMeters: toGoal,
        });
      }
    }
  }
}
