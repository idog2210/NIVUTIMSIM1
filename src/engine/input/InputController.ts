import type { InputState } from '../sim/PlayerController';
import { EMPTY_INPUT } from '../sim/PlayerController';
import {
  MAX_LOOK_YAW_DEGREES,
  MAX_PITCH_DEGREES,
  MIN_PITCH_DEGREES,
  MOUSE_SENSITIVITY,
  PITCH_SENSITIVITY_RATIO,
} from '../movement.config';

const MOVEMENT_KEYS = [
  'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight',
  'KeyW', 'KeyA', 'KeyS', 'KeyD', 'ShiftLeft', 'ShiftRight',
];

export type LookDelta = { yaw: number; pitch: number };

type InputOptions = {
  canvas: HTMLCanvasElement;
  /** רק במצב משחק נרשמים מאזיני מקלדת ועכבר; רקע התפריט אינו מקבל קלט כלל */
  interactive: boolean;
  onPointerLockChange: (active: boolean) => void;
  onVisibilityChange: () => void;
  /** נקרא מתוך מחוות המשתמש שמבקשת נעילת מצביע — הרגע היחיד שבו מותר לפתוח שמע */
  onUserGesture?: () => void;
  /** נקרא כשבקר משחק מתחבר או מתנתק */
  onGamepadChange?: (connected: boolean) => void;
};

/**
 * דד־זון של הסטיק. מתחתיו הסטיק נחשב במנוחה — בלעדיו סחיפת חומרה קטנה מזיזה את
 * החניך לאורך כל המשימה בלי שהוא נוגע בבקר.
 */
export const STICK_DEAD_ZONE = 0.15;

/** רגישות המבט בסטיק הימני, מעלות לשנייה במלוא ההטיה */
export const GAMEPAD_LOOK_DEGREES_PER_SECOND = 210;

/**
 * כל הקלט במקום אחד: מקלדת, נעילת מצביע ותנועת עכבר.
 *
 * המנוע קורא `getInputState()` פעם אחת לכל צעד סימולציה ומקבל מצב מנורמל, במקום
 * לפזר `keys.has('KeyW')` על פני לולאת התנועה.
 */
export class InputController {
  private readonly keys = new Set<string>();
  private readonly canvas: HTMLCanvasElement;
  private readonly interactive: boolean;
  private readonly onPointerLockChange: (active: boolean) => void;
  private readonly onVisibilityChange: () => void;
  private blocked = false;
  private paused = false;
  private mouseLookActive = false;
  private sensitivity = MOUSE_SENSITIVITY;
  private invertY = false;
  /** צבירת תנועת העכבר בין שני צעדי סימולציה */
  private pendingYaw = 0;
  private pendingPitch = 0;
  private readonly onUserGesture?: () => void;
  private readonly onGamepadChange?: (connected: boolean) => void;
  private gamepadIndex: number | null = null;
  /** מצב הכפתורים בפריים הקודם — כדי לזהות לחיצה ולא החזקה */
  private previousButtons: boolean[] = [];
  private pendingActions: ('map' | 'compass' | 'story')[] = [];

  constructor(options: InputOptions) {
    this.canvas = options.canvas;
    this.interactive = options.interactive;
    this.onPointerLockChange = options.onPointerLockChange;
    this.onVisibilityChange = options.onVisibilityChange;
    this.onUserGesture = options.onUserGesture;
    this.onGamepadChange = options.onGamepadChange;
    document.addEventListener('visibilitychange', this.handleVisibilityChange);
    if (!this.interactive) return;
    window.addEventListener('gamepadconnected', this.handleGamepadConnected);
    window.addEventListener('gamepaddisconnected', this.handleGamepadDisconnected);
    window.addEventListener('keydown', this.handleKeyDown, { passive: false });
    window.addEventListener('keyup', this.handleKeyUp);
    window.addEventListener('blur', this.handleWindowBlur);
    document.addEventListener('mousemove', this.handleMouseMove);
    document.addEventListener('pointerlockchange', this.handlePointerLockChange);
    this.canvas.addEventListener('click', this.requestPointerLock);
  }

  setSensitivity(value: number) {
    this.sensitivity = value;
  }

  setInvertY(value: boolean) {
    this.invertY = value;
  }

  setBlocked(blocked: boolean) {
    if (this.blocked === blocked) return;
    this.blocked = blocked;
    if (blocked) {
      this.keys.clear();
      this.pendingYaw = 0;
      this.pendingPitch = 0;
      if (document.pointerLockElement === this.canvas) document.exitPointerLock?.();
    }
  }

  setPaused(paused: boolean) {
    this.paused = paused;
    if (paused && document.pointerLockElement === this.canvas) document.exitPointerLock?.();
  }

  get isMouseLookActive() {
    return this.mouseLookActive;
  }

  /** true כשמקש תנועה כלשהו לחוץ — משמש לדיווח «רץ» בטלמטריה */
  get hasMovementInput() {
    return this.keys.has('KeyW') || this.keys.has('KeyS') || this.keys.has('ArrowUp') || this.keys.has('ArrowDown');
  }

  getInputState(): InputState {
    if (this.blocked) return { ...EMPTY_INPUT };
    const keyboard: InputState = {
      forward: Number(this.keys.has('KeyW') || this.keys.has('ArrowUp')) - Number(this.keys.has('KeyS') || this.keys.has('ArrowDown')),
      turn: Number(this.keys.has('ArrowRight') || this.keys.has('KeyD')) - Number(this.keys.has('ArrowLeft') || this.keys.has('KeyA')),
      pitch: Number(this.keys.has('ArrowUp')) - Number(this.keys.has('ArrowDown')),
      running: this.keys.has('ShiftLeft') || this.keys.has('ShiftRight'),
    };
    const pad = this.readGamepad();
    if (!pad) return keyboard;
    return {
      forward: keyboard.forward !== 0 ? keyboard.forward : pad.forward,
      turn: keyboard.turn !== 0 ? keyboard.turn : pad.turn,
      pitch: keyboard.pitch !== 0 ? keyboard.pitch : pad.pitch,
      running: keyboard.running || pad.running,
    };
  }

  /** האם בקר מחובר כרגע — ה־HUD מציג רמזי כפתורים בהתאם */
  get gamepadConnected() {
    return this.gamepadIndex !== null;
  }

  /** פעולות ממשק שהבקר ביקש מאז הקריאה הקודמת */
  takeGamepadActions() {
    const actions = this.pendingActions;
    this.pendingActions = [];
    return actions;
  }

  /**
   * דגימת הבקר.
   *
   * ‏**polling ולא אירועים** — זו הדרך היחידה ש־Gamepad API עובד — ולכן היא חייבת
   * לשבת בלולאת הסימולציה. תגובה ריבועית על הסטיק: הטיה עדינה נותנת הליכה איטית
   * ומדודה, וזה מה שמאפשר לחניך שאינו גיימר לשלוט בקצב במקום לרוץ או לעמוד.
   */
  private readGamepad(): (InputState & { lookYaw: number; lookPitch: number }) | null {
    if (this.gamepadIndex === null || this.paused) return null;
    const pad = navigator.getGamepads?.()[this.gamepadIndex];
    if (!pad) return null;
    const shape = (value: number) => {
      const magnitude = Math.abs(value);
      if (magnitude < STICK_DEAD_ZONE) return 0;
      const scaled = (magnitude - STICK_DEAD_ZONE) / (1 - STICK_DEAD_ZONE);
      return Math.sign(value) * scaled * scaled;
    };
    const buttons = pad.buttons.map((button) => button.pressed);
    const pressed = (index: number) => Boolean(buttons[index]) && !this.previousButtons[index];
    if (pressed(0)) this.pendingActions.push('map');
    if (pressed(1)) this.pendingActions.push('compass');
    if (pressed(2)) this.pendingActions.push('story');
    this.previousButtons = buttons;
    return {
      forward: -shape(pad.axes[1] ?? 0),
      turn: shape(pad.axes[0] ?? 0),
      pitch: 0,
      running: Boolean(buttons[7]) || Boolean(buttons[4]),
      lookYaw: shape(pad.axes[2] ?? 0),
      lookPitch: shape(pad.axes[3] ?? 0),
    };
  }

  /** תוספת המבט מהסטיק הימני, בהתאם לרגישות ולהיפוך שבהגדרות */
  applyGamepadLook(deltaSeconds: number) {
    const pad = this.readGamepad();
    if (!pad) return;
    const scale = GAMEPAD_LOOK_DEGREES_PER_SECOND * deltaSeconds * (this.sensitivity / MOUSE_SENSITIVITY);
    this.pendingYaw += pad.lookYaw * scale;
    const vertical = pad.lookPitch * scale * PITCH_SENSITIVITY_RATIO;
    this.pendingPitch += this.invertY ? vertical : -vertical;
  }

  /** שולף את תנועת העכבר שנצברה מאז הקריאה הקודמת ומאפס אותה */
  takeLookDelta(): LookDelta {
    const delta = { yaw: this.pendingYaw, pitch: this.pendingPitch };
    this.pendingYaw = 0;
    this.pendingPitch = 0;
    return delta;
  }

  clampLookYaw(value: number) {
    return Math.max(-MAX_LOOK_YAW_DEGREES, Math.min(MAX_LOOK_YAW_DEGREES, value));
  }

  clampPitch(value: number) {
    return Math.max(MIN_PITCH_DEGREES, Math.min(MAX_PITCH_DEGREES, value));
  }

  dispose() {
    document.removeEventListener('visibilitychange', this.handleVisibilityChange);
    window.removeEventListener('keydown', this.handleKeyDown);
    window.removeEventListener('keyup', this.handleKeyUp);
    window.removeEventListener('blur', this.handleWindowBlur);
    document.removeEventListener('mousemove', this.handleMouseMove);
    document.removeEventListener('pointerlockchange', this.handlePointerLockChange);
    this.canvas.removeEventListener('click', this.requestPointerLock);
    window.removeEventListener('gamepadconnected', this.handleGamepadConnected);
    window.removeEventListener('gamepaddisconnected', this.handleGamepadDisconnected);
    if (document.pointerLockElement === this.canvas) document.exitPointerLock?.();
  }

  /** חלון ממוזער או מוסתר עובר לאותו נתיב רינדור מואט כמו השהיה */
  private handleVisibilityChange = () => {
    this.keys.clear();
    this.onVisibilityChange();
  };

  private handleKeyDown = (event: KeyboardEvent) => {
    // כלי פתוח או משימה מושהית: המקשים שייכים לממשק ולא לתנועה. בלי שלושת
    // השערים האלה `preventDefault` על החצים חסם את סליידר ההצפנה — מנגנון הליבה
    // של משימה 01 — ואת ניווט המקלדת בכל חלון פתוח.
    if (this.blocked || this.paused) return;
    if (event.target instanceof HTMLElement
      && event.target.closest('input,textarea,select,[role="dialog"],[role="alertdialog"]')) return;
    if (MOVEMENT_KEYS.includes(event.code)) {
      event.preventDefault();
      this.keys.add(event.code);
    }
  };

  private handleKeyUp = (event: KeyboardEvent) => {
    this.keys.delete(event.code);
  };

  private handleWindowBlur = () => {
    this.keys.clear();
  };

  private handleGamepadConnected = (event: Event) => {
    this.gamepadIndex = (event as GamepadEvent).gamepad.index;
    this.onGamepadChange?.(true);
  };

  private handleGamepadDisconnected = (event: Event) => {
    if ((event as GamepadEvent).gamepad.index !== this.gamepadIndex) return;
    this.gamepadIndex = null;
    this.previousButtons = [];
    this.onGamepadChange?.(false);
  };

  private requestPointerLock = () => {
    // הרגע היחיד שבו הדפדפן מרשה לפתוח AudioContext הוא בתוך מחוות משתמש.
    this.onUserGesture?.();
    if (!this.interactive || this.paused || this.blocked || document.pointerLockElement === this.canvas) return;
    this.canvas.focus();
    try {
      const request = this.canvas.requestPointerLock() as unknown as Promise<void> | undefined;
      request?.catch?.(() => undefined);
    } catch {
      this.mouseLookActive = false;
    }
  };

  private handlePointerLockChange = () => {
    this.mouseLookActive = document.pointerLockElement === this.canvas;
    this.onPointerLockChange(this.mouseLookActive);
  };

  private handleMouseMove = (event: MouseEvent) => {
    if (!this.interactive || !this.mouseLookActive || this.paused) return;
    this.pendingYaw += event.movementX * this.sensitivity;
    // היפוך ציר Y הופך את כיוון תנועת המצלמה האנכית בלבד.
    const vertical = event.movementY * this.sensitivity * PITCH_SENSITIVITY_RATIO;
    this.pendingPitch += this.invertY ? vertical : -vertical;
  };
}
