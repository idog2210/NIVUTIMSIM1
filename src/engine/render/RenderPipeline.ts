import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { GTAOPass } from 'three/examples/jsm/postprocessing/GTAOPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { SMAAPass } from 'three/examples/jsm/postprocessing/SMAAPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import type { GraphicsProfile, MissionConfig } from '../../types';
import { BIOME_GRADE, GradeShader, TONE_MAPPING_EXPOSURE, applyGrade } from './grade';

/**
 * שרשרת הרינדור: renderer, פוסט־פרוססינג, שינוי גודל וחוסן ההקשר.
 *
 * הפרדתה מ־`SimulationEngine` היא מה שמאפשר ל־engine להישאר מתזמר: הוא אינו יודע
 * דבר על MSAA, GTAO או אובדן הקשר WebGL.
 */

/**
 * מספר הדגימות של ה־MSAA ב־render target של הפוסט. ה־antialias של ה־renderer
 * אינו בשימוש כשכל הרינדור עובר דרך EffectComposer, ולכן ה־AA חייב לשבת על
 * ה־target עצמו.
 */
export const COMPOSER_MSAA_SAMPLES = 4;

/**
 * רדיוס ה־AO במרחב **העולם** ולא במרחב המסך.
 *
 * עם `screenSpaceRadius: true` השיידר מכפיל את הרדיוס בעומק הפרגמנט, ולכן רדיוס
 * 0.18 הפך ל־~5.9 מ׳ במרחק 300 מ׳: מדרונות רחוקים קיבלו האפלה רחבה בדיוק במקום
 * שבו פרספקטיבה אווירית אמורה להבהיר. רדיוס עולמי קבוע מדגיש מפגשי עצם־קרקע
 * וסדקים בטווח 2–10 מ׳ ומשאיר את המרחקים בהירים.
 */
export const GTAO_WORLD_RADIUS_METERS = 1.1;
export const GTAO_BLEND_INTENSITY = 0.5;
export const GTAO_SAMPLES = 8;

/** ‎threshold 0.95‎ תופס רק ערכי HDR — דיסקת השמש והפנס — ולא קרקע מוארת. */
export const BLOOM_STRENGTH = 0.22;
export const BLOOM_RADIUS = 0.55;
export const BLOOM_THRESHOLD = 0.95;

export type PipelineOptions = {
  canvas: HTMLCanvasElement;
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  /** `preview` מרנדר ישירות אל ה־framebuffer, בלי שרשרת פוסט */
  usePostProcessing: boolean;
  graphicsProfile: GraphicsProfile;
  biome: MissionConfig['biome'];
  onContextLost: () => void;
  onContextRestored: () => void;
};

export class RenderPipeline {
  readonly renderer: THREE.WebGLRenderer;
  private readonly canvas: HTMLCanvasElement;
  private readonly scene: THREE.Scene;
  private readonly camera: THREE.PerspectiveCamera;
  private readonly composer: EffectComposer | null;
  private readonly gtaoPass: GTAOPass | null = null;
  private readonly bloomPass: UnrealBloomPass | null = null;
  private readonly gradePass: ShaderPass | null = null;
  private smaaPass: SMAAPass | null = null;
  /** תקרת ה־pixel ratio שבקר האיכות מכתיב */
  private pixelRatioCap = 1.65;
  private readonly onContextLost: () => void;
  private readonly onContextRestored: () => void;

  constructor(options: PipelineOptions) {
    this.canvas = options.canvas;
    this.scene = options.scene;
    this.camera = options.camera;
    this.onContextLost = options.onContextLost;
    this.onContextRestored = options.onContextRestored;

    this.renderer = new THREE.WebGLRenderer({
      canvas: options.canvas,
      antialias: true,
      alpha: false,
      powerPreference: 'high-performance',
      stencil: false,
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, this.pixelRatioCap));
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    this.canvas.addEventListener('webglcontextlost', this.handleContextLost);
    this.canvas.addEventListener('webglcontextrestored', this.handleContextRestored);

    if (!options.usePostProcessing) {
      // רקע התפריט מרונדר ישירות אל ה־framebuffer של הקנבס: אין composer ואין
      // GradeShader, ולכן כאן — ורק כאן — renderer.toneMapping הוא כן שלב
      // הדחיסה מ-HDR ל-LDR בפועל.
      this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
      this.renderer.toneMappingExposure = TONE_MAPPING_EXPOSURE;
      this.composer = null;
      return;
    }

    // בנתיב ה-composer דחיסת ה-HDR קורית בתוך GradeShader עצמו, לפני ה-clamp
    // הסגנוני (ראו grade.ts: mzAcesFilmic) ולא כאן — OutputPass למטה מבצע רק
    // המרת מרחב צבע ל-sRGB.
    this.renderer.toneMapping = THREE.NoToneMapping;

    // EffectComposer יוצר ברירת מחדל של render target ללא samples, ולכן ה־MSAA של
    // ה־framebuffer הראשי לעולם אינו בשימוש והתמונה מוצגת ללא AA.
    const msaaSamples = options.graphicsProfile === 'performance' ? 0 : COMPOSER_MSAA_SAMPLES;
    const aaTarget = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: msaaSamples });
    this.composer = new EffectComposer(this.renderer, aaTarget);
    this.composer.setPixelRatio(Math.min(window.devicePixelRatio, this.pixelRatioCap));
    this.composer.addPass(new RenderPass(this.scene, this.camera));

    this.gtaoPass = new GTAOPass(this.scene, this.camera, 1, 1);
    this.gtaoPass.blendIntensity = GTAO_BLEND_INTENSITY;
    this.gtaoPass.updateGtaoMaterial({
      radius: GTAO_WORLD_RADIUS_METERS,
      distanceExponent: 1,
      thickness: 1,
      distanceFallOff: 0.6,
      scale: 1,
      samples: GTAO_SAMPLES,
      screenSpaceRadius: false,
    });
    this.gtaoPass.updatePdMaterial({ radius: 6, rings: 2, samples: 12, lumaPhi: 10, depthPhi: 2, normalPhi: 4 });
    this.composer.addPass(this.gtaoPass);

    // ה־render targets של ה־composer הם HalfFloat, ולכן ערכי HDR מעל 1 שורדים עד
    // כאן וה־threshold תופס אך ורק את מקורות האור עצמם.
    this.bloomPass = new UnrealBloomPass(new THREE.Vector2(1, 1), BLOOM_STRENGTH, BLOOM_RADIUS, BLOOM_THRESHOLD);
    this.composer.addPass(this.bloomPass);

    this.gradePass = new ShaderPass(GradeShader);
    applyGrade(this.gradePass.uniforms as typeof GradeShader.uniforms, BIOME_GRADE[options.biome]);
    this.composer.addPass(this.gradePass);

    this.composer.addPass(new OutputPass());
    // בפרופיל הביצועים אין MSAA כלל, ולכן ההחלקה נעשית בשלב מסך אחרי הטון־מיפוי.
    if (msaaSamples === 0) {
      this.smaaPass = new SMAAPass(1, 1);
      this.composer.addPass(this.smaaPass);
    }
  }

  /**
   * החלת רמת איכות בזמן ריצה.
   *
   * ‏`composer.setPixelRatio` **חייב** להיקרא לצד `renderer.setPixelRatio`:
   * בלעדיו ה־render targets של הפוסט נשארים ברזולוציה הישנה, וכל ההורדה לא
   * חוסכת דבר בשלב היקר ביותר.
   */
  applyQuality(settings: { pixelRatio: number; ambientOcclusion: boolean }) {
    this.pixelRatioCap = settings.pixelRatio;
    const ratio = Math.min(window.devicePixelRatio, this.pixelRatioCap);
    this.renderer.setPixelRatio(ratio);
    this.composer?.setPixelRatio(ratio);
    if (this.gtaoPass) this.gtaoPass.enabled = settings.ambientOcclusion;
    this.resize();
  }

  setBiome(biome: MissionConfig['biome']) {
    if (!this.gradePass) return;
    applyGrade(this.gradePass.uniforms as typeof GradeShader.uniforms, BIOME_GRADE[biome]);
  }

  resize() {
    const width = Math.max(1, this.canvas.clientWidth);
    const height = Math.max(1, this.canvas.clientHeight);
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(width, height, false);
    this.composer?.setSize(width, height);
    this.bloomPass?.setSize(width, height);
  }

  render() {
    if (this.composer) {
      // הגרעין חייב להשתנות בין פריימים, אחרת הוא נקרא כלכלוך על העדשה ולא כרעש.
      if (this.gradePass) this.gradePass.uniforms.uTime.value = performance.now() / 1000;
      this.composer.render();
    } else {
      this.renderer.render(this.scene, this.camera);
    }
  }

  /** מדדי הזיכרון של ה־GPU — נקראים בבדיקת הדליפות בין ניסיונות */
  memory() {
    return { ...this.renderer.info.memory };
  }

  dispose() {
    this.canvas.removeEventListener('webglcontextlost', this.handleContextLost);
    this.canvas.removeEventListener('webglcontextrestored', this.handleContextRestored);
    this.smaaPass?.dispose();
    this.gradePass?.dispose();
    this.bloomPass?.dispose();
    this.gtaoPass?.dispose();
    this.composer?.dispose();
    this.renderer.dispose();
    /**
     * ‎dispose()‎ לבדו אינו משחרר את ההקשר עצמו: בלעדיו כל ניסיון חוזר משאיר
     * הקשר WebGL חי עד שה־GC יאסוף אותו, אם בכלל, והדפדפן מתחיל להשליך הקשרים
     * ישנים אחרי כמה מחזורים.
     *
     * אבל ‎forceContextLoss()‎ הורגת את ההקשר של **אלמנט הקנבס** לצמיתות: קנבס
     * שעבר אותה לא יחזיר עוד הקשר. React מפרק ובונה effect על אותו צומת קנבס
     * (StrictMode עושה זאת בכל mount בפיתוח), ובלי השער הזה המנוע השני נבנה על
     * קנבס מת ונופל. הבדיקה נדחית לטיק הבא: בפירוק אמיתי הצומת כבר הוסר מהמסמך,
     * ובבנייה מחדש הוא עדיין מחובר ומחזיק מנוע חדש.
     */
    const { canvas, renderer } = this;
    setTimeout(() => {
      if (!canvas.isConnected) renderer.forceContextLoss();
    }, 0);
  }

  private handleContextLost = (event: Event) => {
    event.preventDefault();
    this.onContextLost();
  };

  private handleContextRestored = () => {
    this.onContextRestored();
  };
}
