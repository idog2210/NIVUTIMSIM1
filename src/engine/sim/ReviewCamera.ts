import * as THREE from 'three';
import { REVIEW_FLY_SPEED } from '../reviewMode';
import { REVIEW_LAYERS, type ReviewLayer, type ReviewOverlays } from '../world/review';

/**
 * מצלמת תעופה חופשית לסקירת שטח.
 *
 * ‏WASD במישור, Q/E מעלה ומטה, מהירות פי עשרים ממהירות הליכה — כך אפשר להקיף
 * גזרה של 3 ק״מ בפחות מדקה במקום ללכת בה חצי שעה. המקשים 1–4 מדליקים ומכבים
 * את ארבע שכבות הסקירה.
 */
export class ReviewCamera {
  private readonly camera: THREE.PerspectiveCamera;
  private readonly overlays: ReviewOverlays;
  private readonly keys = new Set<string>();
  private yaw = 0;
  private pitch = -0.45;

  constructor(camera: THREE.PerspectiveCamera, overlays: ReviewOverlays) {
    this.camera = camera;
    this.overlays = overlays;
    this.camera.position.set(0, 620, 900);
    window.addEventListener('keydown', this.handleKeyDown);
    window.addEventListener('keyup', this.handleKeyUp);
    document.addEventListener('mousemove', this.handleMouseMove);
  }

  update(delta: number) {
    const speed = REVIEW_FLY_SPEED * (this.keys.has('ShiftLeft') ? 3 : 1) * delta;
    const forward = new THREE.Vector3(Math.sin(this.yaw), 0, -Math.cos(this.yaw));
    const right = new THREE.Vector3(Math.cos(this.yaw), 0, Math.sin(this.yaw));
    if (this.keys.has('KeyW')) this.camera.position.addScaledVector(forward, speed);
    if (this.keys.has('KeyS')) this.camera.position.addScaledVector(forward, -speed);
    if (this.keys.has('KeyD')) this.camera.position.addScaledVector(right, speed);
    if (this.keys.has('KeyA')) this.camera.position.addScaledVector(right, -speed);
    if (this.keys.has('KeyE')) this.camera.position.y += speed;
    if (this.keys.has('KeyQ')) this.camera.position.y -= speed;
    this.camera.rotation.set(this.pitch, this.yaw, 0, 'YXZ');
  }

  dispose() {
    window.removeEventListener('keydown', this.handleKeyDown);
    window.removeEventListener('keyup', this.handleKeyUp);
    document.removeEventListener('mousemove', this.handleMouseMove);
  }

  private handleKeyDown = (event: KeyboardEvent) => {
    this.keys.add(event.code);
    const layerIndex = ['Digit1', 'Digit2', 'Digit3', 'Digit4'].indexOf(event.code);
    if (layerIndex >= 0) {
      const layer: ReviewLayer = REVIEW_LAYERS[layerIndex];
      this.overlays.setLayerVisible(layer, !this.overlays.isLayerVisible(layer));
    }
  };

  private handleKeyUp = (event: KeyboardEvent) => {
    this.keys.delete(event.code);
  };

  private handleMouseMove = (event: MouseEvent) => {
    if (document.pointerLockElement === null) return;
    this.yaw += event.movementX * 0.0022;
    this.pitch = Math.max(-1.5, Math.min(1.2, this.pitch - event.movementY * 0.0018));
  };
}
