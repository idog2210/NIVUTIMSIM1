/**
 * מייצר את קובצי הגדרת השטח מהפרופילים המובנים — כלי חד־פעמי.
 * מרגע שהקבצים קיימים הם **מקור האמת**, והפרופילים המובנים נטענים מהם.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { WORLD_HALF_SIZE } from '../../src/engine/coordinates';
import { TERRAIN_PROFILES } from '../../src/engine/terrainProfile';
import { landmarks } from '../../src/content/terrainFeatures';
import { SUPPORTED_SCHEMA_VERSION, validateTerrainDefinition, type TerrainDefinition } from '../../src/engine/terrainLoader';

const dir = join(process.cwd(), 'src/content/terrains');
mkdirSync(dir, { recursive: true });

TERRAIN_PROFILES.forEach((profile) => {
  const definition: TerrainDefinition = {
    schemaVersion: SUPPORTED_SCHEMA_VERSION,
    id: profile.id,
    name: profile.label,
    biome: profile.id === 'desert-ridges' ? 'desert' : profile.id === 'pine-forest' ? 'forest' : 'mountain',
    bounds: {
      minX: -WORLD_HALF_SIZE,
      maxX: WORLD_HALF_SIZE,
      minZ: -WORLD_HALF_SIZE,
      maxZ: WORLD_HALF_SIZE,
      minElevation: profile.heightRange[0],
      maxElevation: profile.heightRange[1],
    },
    north: { worldVector: [0, 0, -1], magneticDeclinationDegrees: 5 },
    heightField: { type: 'procedural', seed: profile.seed, profile },
    spawn: { x: -400, z: -350, heading: 38 },
    goal: { x: -1250, z: 650, successRadiusMeters: 20 },
    impassableZones: [],
    hostileZones: [],
    landmarks: landmarks.map((landmark) => ({
      id: landmark.id,
      x: landmark.position.x,
      z: landmark.position.z,
      mapSymbol: landmark.mapSymbol,
      recognitionRangeMeters: landmark.recognitionRangeMeters,
    })),
    recognitionPoints: [],
    mapLayers: { contourIntervalMeters: 10 },
    sourceRef: null,
  };
  const problems = validateTerrainDefinition(definition);
  if (problems.length) {
    console.error(`${profile.id}: ${problems.map((p) => `${p.field} — ${p.message}`).join('; ')}`);
    process.exitCode = 1;
    return;
  }
  writeFileSync(join(dir, `${profile.id}.json`), `${JSON.stringify(definition, null, 2)}\n`, 'utf8');
  console.log(`נכתב ${profile.id}.json`);
});
