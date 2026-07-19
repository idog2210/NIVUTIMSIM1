import type { WorldPoint } from '../types';

export const WORLD_SIZE_METERS = 1000;
export const WORLD_HALF_SIZE = WORLD_SIZE_METERS / 2;

export function worldToMap(point: WorldPoint, width: number, height: number) {
  return {
    x: ((point.x + WORLD_HALF_SIZE) / WORLD_SIZE_METERS) * width,
    y: ((point.z + WORLD_HALF_SIZE) / WORLD_SIZE_METERS) * height,
  };
}

export function mapToWorld(x: number, y: number, width: number, height: number): WorldPoint {
  return {
    x: (x / width) * WORLD_SIZE_METERS - WORLD_HALF_SIZE,
    z: (y / height) * WORLD_SIZE_METERS - WORLD_HALF_SIZE,
  };
}

export function distanceBetween(a: WorldPoint, b: WorldPoint) {
  return Math.hypot(b.x - a.x, b.z - a.z);
}

export function pathLength(points: WorldPoint[]) {
  return points.slice(1).reduce((sum, point, index) => sum + distanceBetween(points[index], point), 0);
}

export function azimuthBetween(from: WorldPoint, to: WorldPoint) {
  const degrees = Math.atan2(to.x - from.x, -(to.z - from.z)) * 180 / Math.PI;
  return (degrees + 360) % 360;
}

export function smallestAngleDifference(a: number, b: number) {
  return Math.abs(((a - b + 540) % 360) - 180);
}

export function clampToWorld(point: WorldPoint, margin = 8): WorldPoint {
  const limit = WORLD_HALF_SIZE - margin;
  return {
    x: Math.max(-limit, Math.min(limit, point.x)),
    z: Math.max(-limit, Math.min(limit, point.z)),
  };
}
