import * as THREE from 'three';
import { GLSL_WIND } from '../render/glsl';
import type { WorldContext } from './context';

/**
 * רוח אחת לכל הצמחייה.
 *
 * הרוח אינה קישוט: שדה עצים שאינו נע כלל נקרא מיד כתפאורה, ובסימולטור שכל תכליתו
 * היא לגרום לחניך להאמין לשטח שלפניו זהו הפרש גדול. חשוב לא פחות שהיא **אחת**:
 * ‏`uTime` וכיוון הרוח משותפים לכל החומרים, ולכן העשב, השיחים והצמרות נעים באותו
 * gust ולא כל אחד לעצמו.
 *
 * ⚠️ עוצמת הרוח וכיוונה הם החלטה ויזואלית שלא אומתה מול חומר הקורס.
 */

/** כיוון הרוח בשטח — וקטור יחידה במישור XZ */
export const WIND_DIRECTION = new THREE.Vector2(0.82, 0.57).normalize();

export type Wind = {
  uniforms: {
    uTime: { value: number };
    uWindDirection: { value: THREE.Vector2 };
  };
  /**
   * מחבר חומר אל הרוח. `strength` הוא ההזזה המרבית במטרים בקצה הצמח — ולכן הוא
   * נמסר כליטרל לתוך השיידר ולא כ־uniform: חומר אחד = עוצמה אחת.
   */
  apply: (material: THREE.Material, strength: number) => void;
};

export function createWind(ctx: WorldContext): Wind {
  const uniforms = {
    uTime: { value: 0 },
    uWindDirection: { value: WIND_DIRECTION.clone() },
  };
  const start = performance.now();
  ctx.onFrame(() => {
    uniforms.uTime.value = (performance.now() - start) / 1000;
  });

  return {
    uniforms,
    apply(material, strength) {
      const previous = material.onBeforeCompile;
      material.onBeforeCompile = (shader, renderer) => {
        previous?.call(material, shader, renderer);
        Object.assign(shader.uniforms, uniforms);
        shader.vertexShader = shader.vertexShader
          .replace('#include <common>', `#include <common>
            attribute float aSway;
            uniform float uTime;
            uniform vec2 uWindDirection;
            ${GLSL_WIND}`)
          /*
           * ההזזה מוחלת **אחרי** מטריצת המופע ובמרחב העולם: `transformed` הוא
           * עדיין במרחב האובייקט, ובו הסיבוב והקנה־מידה של כל מופע היו הופכים
           * את אותה רוח לכיוון אחר בכל עץ.
           */
          .replace('#include <project_vertex>', `
            vec4 mvPosition = vec4( transformed, 1.0 );
            #ifdef USE_INSTANCING
              mvPosition = instanceMatrix * mvPosition;
            #endif
            vec4 mzWindWorld = modelMatrix * mvPosition;
            mzWindWorld.xyz += mzWindOffset( mzWindWorld.xyz, aSway, uTime, ${strength.toFixed(3)}, uWindDirection );
            mvPosition = viewMatrix * mzWindWorld;
            gl_Position = projectionMatrix * mvPosition;`);
      };
      // שינוי מקור השיידר מחייב הידור מחדש גם אם החומר כבר שימש.
      material.needsUpdate = true;
    },
  };
}

/**
 * מוסיף את מאפיין ההתנדנדות לגיאומטריה.
 *
 * ‏0 בבסיס הצמח ו־1 בקצהו. בלי המאפיין הזה הרוח הייתה מזיזה גם את נקודת המגע עם
 * הקרקע, והצמח היה נראה מרחף.
 */
export function addSwayAttribute(geometry: THREE.BufferGeometry, sway: (x: number, y: number, z: number) => number) {
  const position = geometry.getAttribute('position');
  const values = new Float32Array(position.count);
  for (let index = 0; index < position.count; index += 1) {
    values[index] = sway(position.getX(index), position.getY(index), position.getZ(index));
  }
  geometry.setAttribute('aSway', new THREE.BufferAttribute(values, 1));
  return geometry;
}
