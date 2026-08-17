/**
 * מעבדת כיול לפרופיל השטח — כלי בחירה, לא בדיקת קבלה.
 *
 * מודדת בבת אחת את **כל** הקריטריונים של `L9` ו־`L11` על צירוף פרמטרים נתון,
 * כדי שכיול לא ייעשה פרמטר־פרמטר תוך שבירת מה שכבר הושג.
 */
import { WORLD_HALF_SIZE } from '../../src/engine/coordinates';
import { createHeightField, MEDITERRANEAN_HILLS, type TerrainProfile } from '../../src/engine/terrain';

type Metrics = {
  autocorrelation: number;
  p50: number; p90: number; p99: number; max: number;
  above30: number; above35: number; above39: number;
  deep: number; monotone: number; worstRise: number; sinks: number; channels: number; km: number;
};

function evaluate(profile: TerrainProfile): Metrics {
  const field = createHeightField(profile);
  const height = field.heightAt;
  const slopeAt = (x: number, z: number) => {
    const s = 2.2;
    const dx = (height(x + s, z) - height(x - s, z)) / (s * 2);
    const dz = (height(x, z + s) - height(x, z - s)) / (s * 2);
    return (Math.atan(Math.hypot(dx, dz)) * 180) / Math.PI;
  };
  const slopes: number[] = [];
  for (let z = -WORLD_HALF_SIZE; z <= WORLD_HALF_SIZE; z += 15) {
    for (let x = -WORLD_HALF_SIZE; x <= WORLD_HALF_SIZE; x += 15) slopes.push(slopeAt(x, z));
  }
  slopes.sort((a, b) => a - b);
  const pct = (p: number) => slopes[Math.min(slopes.length - 1, Math.floor(slopes.length * p))];
  const share = (limit: number) => (slopes.filter((value) => value > limit).length / slopes.length) * 100;

  const GRID = 64;
  let deepCells = 0;
  for (let iz = 0; iz < GRID; iz += 1) {
    for (let ix = 0; ix < GRID; ix += 1) {
      const x = -WORLD_HALF_SIZE + ((ix + 0.5) / GRID) * WORLD_HALF_SIZE * 2;
      const z = -WORLD_HALF_SIZE + ((iz + 0.5) / GRID) * WORLD_HALF_SIZE * 2;
      const here = height(x, z);
      for (let angle = 0; angle < 4; angle += 1) {
        const radians = (angle / 4) * Math.PI;
        const dx = Math.cos(radians) * 40;
        const dz = Math.sin(radians) * 40;
        if (height(x + dx, z + dz) - here >= 6 && height(x - dx, z - dz) - here >= 6) { deepCells += 1; break; }
      }
    }
  }

  let climbing = 0;
  let segments = 0;
  let worstRise = 0;
  field.network.channels.forEach((channel) => {
    let previous = height(channel.nodes[0].x, channel.nodes[0].z);
    for (let index = 1; index < channel.nodes.length; index += 1) {
      const node = channel.nodes[index];
      const value = height(node.x, node.z);
      segments += 1;
      if (value >= previous) { climbing += 1; worstRise = Math.max(worstRise, value - previous); }
      previous = value;
    }
  });

  // שקע סגור: מינימום מקומי ברדיוס 50 מ׳ שאין ממנו מוצא יורד ברדיוס 150 מ׳.
  const sinks: { x: number; z: number }[] = [];
  for (let z = -1400; z <= 1400; z += 20) {
    for (let x = -1400; x <= 1400; x += 20) {
      const here = height(x, z);
      let lowest = true;
      for (let angle = 0; angle < 16 && lowest; angle += 1) {
        const radians = (angle / 16) * Math.PI * 2;
        for (const r of [25, 50]) {
          if (height(x + Math.cos(radians) * r, z + Math.sin(radians) * r) < here) { lowest = false; break; }
        }
      }
      if (!lowest) continue;
      let escapes = false;
      for (let angle = 0; angle < 24 && !escapes; angle += 1) {
        const radians = (angle / 24) * Math.PI * 2;
        for (let r = 20; r <= 150; r += 20) {
          if (height(x + Math.cos(radians) * r, z + Math.sin(radians) * r) < here - 0.05) { escapes = true; break; }
        }
      }
      if (!escapes && !sinks.some((other) => Math.hypot(other.x - x, other.z - z) < 60)) sinks.push({ x, z });
    }
  }

  // אוטוקורלציה בכיוון הטוב ביותר, חציון על פני 3×3 אזורים.
  const smoothField = (px: number, pz: number) => {
    let sum = 0;
    for (let angle = 0; angle < 8; angle += 1) {
      const radians = (angle / 8) * Math.PI * 2;
      sum += height(px + Math.cos(radians) * 150, pz + Math.sin(radians) * 150);
    }
    return sum / 8;
  };
  const detrended = (px: number, pz: number) => height(px, pz) - smoothField(px, pz);
  const regionScores: number[] = [];
  for (let iz = 0; iz < 3; iz += 1) {
    for (let ix = 0; ix < 3; ix += 1) {
      const cx = -1000 + ix * 1000;
      const cz = -1000 + iz * 1000;
      let best = -1;
      for (let angleDegrees = 0; angleDegrees < 180; angleDegrees += 15) {
        const radians = (angleDegrees * Math.PI) / 180;
        const dx = Math.cos(radians);
        const dz = Math.sin(radians);
        const a: number[] = [];
        const b: number[] = [];
        for (let index = 0; index < 200; index += 1) {
          const px = cx + (((index * 137) % 211) / 211 - 0.5) * 760;
          const pz = cz + (((index * 71) % 197) / 197 - 0.5) * 760;
          a.push(detrended(px, pz));
          b.push(detrended(px + dx * 250, pz + dz * 250));
        }
        const mean = (values: number[]) => values.reduce((sum, value) => sum + value, 0) / values.length;
        const ma = mean(a);
        const mb = mean(b);
        let cov = 0;
        let va = 0;
        let vb = 0;
        for (let index = 0; index < a.length; index += 1) {
          cov += (a[index] - ma) * (b[index] - mb);
          va += (a[index] - ma) ** 2;
          vb += (b[index] - mb) ** 2;
        }
        best = Math.max(best, cov / Math.sqrt(va * vb));
      }
      regionScores.push(best);
    }
  }
  regionScores.sort((a, b) => a - b);

  return {
    autocorrelation: regionScores[Math.floor(regionScores.length / 2)],
    p50: pct(0.5), p90: pct(0.9), p99: pct(0.99), max: slopes[slopes.length - 1],
    above30: share(30), above35: share(35), above39: share(39),
    deep: (deepCells / (GRID * GRID)) * 100,
    monotone: ((segments - climbing) / segments) * 100,
    worstRise,
    sinks: sinks.length,
    channels: field.network.channels.length,
    km: field.network.totalLength / 1000,
  };
}

const variants: { label: string; profile: TerrainProfile }[] = [];
const banks = (process.env.MITZPAN_BANK ?? '0.42').split(',').map(Number);
const ridges = (process.env.MITZPAN_RIDGE ?? '21').split(',').map(Number);
const erosions = (process.env.MITZPAN_EROSION ?? '13').split(',').map(Number);
const depthScale = Number(process.env.MITZPAN_DEPTH ?? '1');
const thresholds = (process.env.MITZPAN_THRESHOLD ?? '12').split(',').map(Number);
const widths = (process.env.MITZPAN_WIDTH ?? '34').split(',').map(Number);
const dissectFreqs = (process.env.MITZPAN_DFREQ ?? '0.0067').split(',').map(Number);
const cliffSpans = (process.env.MITZPAN_SPAN ?? '0.13').split(',').map(Number);
const cliffThresholds = (process.env.MITZPAN_CTHRESH ?? '0.63').split(',').map(Number);
const dissections = (process.env.MITZPAN_DISSECT ?? '14').split(',').map(Number);
const cliffs = (process.env.MITZPAN_CLIFF ?? '13').split(',').map(Number);
banks.forEach((maxBankSlope) => {
  dissections.forEach((dissection) => {
    cliffs.forEach((amplitude) => {
      ridges.forEach((ridgeAmplitude) => {
        erosions.forEach((erosionAmplitude) => {
          thresholds.forEach((channelThresholdCells) => {
          widths.forEach((maxHalfWidth) => {
          dissectFreqs.forEach((dissectFrequency) => {
          cliffSpans.forEach((span) => {
          cliffThresholds.forEach((threshold) => {
          variants.push({
            label: `bank=${maxBankSlope} dis=${dissection} cliff=${amplitude} r=${ridgeAmplitude} e=${erosionAmplitude} th=${channelThresholdCells} w=${maxHalfWidth} df=${dissectFrequency} sp=${span} ct=${threshold}`,
            profile: {
              ...MEDITERRANEAN_HILLS,
              hydrology: {
                ...MEDITERRANEAN_HILLS.hydrology,
                maxBankSlope,
                minBankSlope: maxBankSlope * 0.7,
                channelThresholdCells,
                maxHalfWidth,
                headDepth: MEDITERRANEAN_HILLS.hydrology.headDepth * depthScale,
                mouthDepth: MEDITERRANEAN_HILLS.hydrology.mouthDepth * depthScale,
              },
              dissection: { amplitude: dissection, frequency: dissectFrequency },
              cliff: { ...MEDITERRANEAN_HILLS.cliff, amplitude, span, threshold },
              ridge: { ...MEDITERRANEAN_HILLS.ridge, amplitude: ridgeAmplitude },
              erosion: { ...MEDITERRANEAN_HILLS.erosion, amplitude: erosionAmplitude },
            },
          });
          });
          });
          });
          });
          });
        });
      });
    });
  });
});

console.log('צירוף'.padEnd(52), 'p50   p90   p99   max   >30    >35    >39   עומק  מונו   בורות  r250');
variants.forEach(({ label, profile }) => {
  const m = evaluate(profile);
  console.log(
    label.padEnd(52),
    `${m.p50.toFixed(1).padStart(5)} ${m.p90.toFixed(1).padStart(5)} ${m.p99.toFixed(1).padStart(5)} ${m.max.toFixed(1).padStart(5)}`,
    `${m.above30.toFixed(2).padStart(6)} ${m.above35.toFixed(2).padStart(6)} ${m.above39.toFixed(2).padStart(5)}`,
    `${m.deep.toFixed(1).padStart(5)} ${m.monotone.toFixed(2).padStart(6)} ${String(m.sinks).padStart(5)} ${m.autocorrelation.toFixed(2).padStart(5)}`,
  );
});
