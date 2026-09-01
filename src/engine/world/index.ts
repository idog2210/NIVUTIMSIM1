import * as THREE from 'three';
import { fogDensityForVisibility, horizonColorFor } from '../atmosphere';
import { solarPosition } from '../sun';
import type { WorldContext } from './context';
import { buildDrillCorridor } from './corridor';
import { buildLandmarks } from './landmarks';
import { buildLighting } from './lighting';
import { buildRocks } from './rocks';
import { buildSky } from './sky';
import { buildTerrainMesh } from './terrainMesh';
import { buildTerrainSkirt } from './terrainSkirt';
import { buildTrail } from './trail';
import { buildVegetation } from './vegetation';
import { buildWater } from './water';
import { buildReviewOverlays } from './review';
import { reviewModeEnabled } from '../reviewMode';

export * from './context';

/**
 * הרכבת העולם מבוני־המשנה.
 *
 * כל בונה אחראי לתחום אחד ורושם בעצמו את מה שהוא מקצה, כך שהוספת ביומה חדשה או
 * החלפת שכבה אינה נוגעת ב־SimulationEngine בכלל.
 */
export function buildWorld(ctx: WorldContext) {
  // צבע האופק נגזר מגובה השמש, ולכן הרקע, הערפל וכיפת השמיים אינם יכולים להיפרד.
  const horizon = horizonColorFor(solarPosition(ctx.mission.lighting).elevationDegrees);
  ctx.scene.background = new THREE.Color(horizon);
  ctx.scene.fog = new THREE.FogExp2(horizon, fogDensityForVisibility(ctx.mission.visibilityKm));
  buildTerrainMesh(ctx);
  buildLighting(ctx);
  buildSky(ctx);
  buildTerrainSkirt(ctx);
  buildVegetation(ctx);
  buildRocks(ctx);
  buildTrail(ctx);
  buildWater(ctx);
  buildLandmarks(ctx);
  buildDrillCorridor(ctx);
  // מצב סקירה קיים רק בבנייה מקומית ורק כשהדגל הופעל במפורש.
  return reviewModeEnabled() ? buildReviewOverlays(ctx) : null;
}
