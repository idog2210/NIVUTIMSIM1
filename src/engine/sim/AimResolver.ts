import * as THREE from 'three';
import { resectionLandmarks } from '../../content/terrainFeatures';
import type { AimState, MissionConfig } from '../../types';
import { terrainHeight } from '../terrain';

/**
 * רוחב חרוט הכוונון אל עוגן במדידת אזימוט, במעלות.
 *
 * צר יותר מחרוט הזיהוי: מדידת אזימוט היא פעולת מכשיר שדורשת כוונון מדויק, בעוד
 * זיהוי הוא הכרזה על פרט שנראה. ⚠️ ערך מימוש שלא אומת מול חומר הקורס.
 */
export const LANDMARK_SIGHT_TOLERANCE_DEGREES = 4;

/**
 * הפרט שנמצא כרגע בתוך חרוט הכוונון של הרטיקל.
 *
 * מחושב על מצב המצלמה של הפריים הנוכחי ולא על טלמטריה משודרת שעברה השהיה, כדי
 * שההצהרה תימדד על מה שהחניך באמת ראה ברגע שלחץ.
 */
type AimTarget = { id: string; point: THREE.Vector3; toleranceDegrees: number; rangeMeters: number };

export class AimResolver {
  private readonly targets: AimTarget[];
  /**
   * העוגנים שאפשר למדוד אליהם אזימוט. רשימה נפרדת מפרטי הזיהוי: פרט זיהוי הוא
   * שאלה של שיעור אחד, ואילו מדידת אזימוט לעוגן זמינה בכל משימה שבה יש עוגן
   * בשדה הראייה.
   */
  private readonly landmarks: AimTarget[];
  private readonly offset = new THREE.Vector3();

  constructor(mission: MissionConfig) {
    const aimPoint = (position: { x: number; z: number }, height: number) => new THREE.Vector3(
      position.x,
      terrainHeight(position.x, position.z) + height,
      position.z,
    );
    this.targets = (mission.successCriteria.kind === 'orient-and-identify' ? mission.successCriteria.targets : [])
      .map((target) => ({
        id: target.id,
        toleranceDegrees: target.toleranceDegrees,
        rangeMeters: Infinity,
        point: aimPoint(target.position, target.aimHeight),
      }));
    this.landmarks = resectionLandmarks.map((landmark) => ({
      id: landmark.id,
      toleranceDegrees: LANDMARK_SIGHT_TOLERANCE_DEGREES,
      // מעבר לטווח הזיהוי אין ודאות איזה פרט זה, ולכן אין מה למדוד אליו.
      rangeMeters: landmark.recognitionRangeMeters,
      point: aimPoint(landmark.position, landmark.apexHeight * 0.7),
    }));
  }

  resolve(cameraPosition: THREE.Vector3, forward: THREE.Vector3): AimState | null {
    return this.best(this.targets, cameraPosition, forward);
  }

  /** העוגן שנמצא כרגע בחרוט הכוונון — הפעולה שממנה נבנית מדידת אזימוט */
  resolveLandmark(cameraPosition: THREE.Vector3, forward: THREE.Vector3): AimState | null {
    return this.best(this.landmarks, cameraPosition, forward);
  }

  private best(pool: AimTarget[], cameraPosition: THREE.Vector3, forward: THREE.Vector3): AimState | null {
    let best: AimState | null = null;
    for (const target of pool) {
      this.offset.copy(target.point).sub(cameraPosition);
      const length = this.offset.length();
      if (length < 0.001 || length > target.rangeMeters) continue;
      const cosine = THREE.MathUtils.clamp(this.offset.dot(forward) / length, -1, 1);
      const offsetDegrees = (Math.acos(cosine) * 180) / Math.PI;
      if (offsetDegrees > target.toleranceDegrees) continue;
      if (!best || offsetDegrees < best.offsetDegrees) best = { targetId: target.id, offsetDegrees };
    }
    return best;
  }
}
