import * as THREE from 'three';
import { BASE_FOV_DEGREES, RUN_FOV_KICK_DEGREES } from '../movement.config';
import { terrainHeight } from '../terrain';
import type { PlayerState } from '../sim/PlayerController';

/** גובה העיניים מעל פני הקרקע, במטרים */
export const EYE_HEIGHT_METERS = 1.72;

/**
 * מיקום המצלמה, נדנוד ההליכה ושדה הראייה.
 *
 * כל הווקטורים הם שדות מחלקה ולא הקצאות בלולאה: לפני כן כל פריים יצר שלושה
 * ‎THREE.Vector3‎ ועוד clone של מיקום המצלמה, כלומר עבודת GC מיותרת ב־60Hz.
 */
export class CameraRig {
  private readonly camera: THREE.PerspectiveCamera;
  private readonly direction = new THREE.Vector3();
  private readonly lookTarget = new THREE.Vector3();
  readonly forward = new THREE.Vector3(0, 0, -1);
  private baseFov = BASE_FOV_DEGREES;
  private reducedMotion: boolean;

  constructor(camera: THREE.PerspectiveCamera, reducedMotion: boolean) {
    this.camera = camera;
    this.reducedMotion = reducedMotion;
  }

  setReducedMotion(value: boolean) {
    this.reducedMotion = value;
  }

  setBaseFov(value: number) {
    this.baseFov = value;
  }

  update(state: PlayerState, delta: number, running: boolean, moving: boolean) {
    // הסף נמוך מהמהירות בטיפוס תלול (0.19 מ׳/שנייה) כדי שהתנועה לא תיראה קפואה בעלייה.
    const speed = Math.hypot(state.velocityX, state.velocityZ);
    const bobStrength = speed > 0.12 && !this.reducedMotion ? (running ? 0.065 : 0.038) : 0;
    const bob = Math.sin(state.walkPhase) * bobStrength;
    const sway = Math.cos(state.walkPhase * 0.5) * bobStrength * 0.45;
    const bodyRadians = THREE.MathUtils.degToRad(state.heading);
    const eyeHeight = terrainHeight(state.position.x, state.position.z) + state.groundLift + EYE_HEIGHT_METERS + bob;
    // המצלמה מציגה גוף + ראש; ההליכה נגזרת מהגוף בלבד.
    const viewRadians = THREE.MathUtils.degToRad(state.heading + state.lookYaw);
    const pitchRadians = THREE.MathUtils.degToRad(state.pitch);
    const cosPitch = Math.cos(pitchRadians);
    this.direction.set(
      Math.sin(viewRadians) * cosPitch,
      Math.sin(pitchRadians),
      -Math.cos(viewRadians) * cosPitch,
    );
    this.forward.copy(this.direction);
    this.camera.position.set(
      state.position.x + Math.cos(bodyRadians) * sway,
      eyeHeight,
      state.position.z + Math.sin(bodyRadians) * sway,
    );
    this.lookTarget.copy(this.camera.position).addScaledVector(this.direction, 120);
    this.camera.lookAt(this.lookTarget);
    const targetFov = this.reducedMotion || !(running && moving)
      ? this.baseFov
      : this.baseFov + RUN_FOV_KICK_DEGREES;
    this.camera.fov = THREE.MathUtils.lerp(this.camera.fov, targetFov, 1 - Math.exp(-delta * 5));
    this.camera.updateProjectionMatrix();
  }

  /** מסלול המצלמה ברקע התפריט הראשי */
  updatePreview(elapsed: number) {
    const speed = this.reducedMotion ? 0.012 : 0.031;
    const angle = elapsed * speed + 0.72;
    const radius = 345;
    const x = Math.sin(angle) * radius - 15;
    const z = Math.cos(angle) * radius + 15;
    this.camera.position.set(x, terrainHeight(x, z) + 112, z);
    this.lookTarget.set(0, 25, -35);
    this.camera.lookAt(this.lookTarget);
  }
}
