import { GRIPPER_TIP_EXTRA_Z } from './dh';
import type { FKResult } from './forwardKinematics';
import { type Vec3, clamp, mat4GetZAxis, vec3Add, vec3Dist, vec3Lerp, vec3Scale } from './math';

export interface ObstacleBox {
  id: string;
  name: string;
  /** Minimum corner (mm) in Z-up world coordinates. */
  min: Vec3;
  /** Maximum corner (mm) in Z-up world coordinates. */
  max: Vec3;
  enabled: boolean;
}

export interface CollisionEvent {
  linkName: string;
  targetName: string;
  kind: 'floor' | 'obstacle';
  obstacleId?: string;
  penetrationMm: number;
  message: string;
}

export interface CollisionReport {
  hasCollision: boolean;
  events: CollisionEvent[];
}

interface LinkCapsule {
  name: string;
  start: Vec3;
  end: Vec3;
  radiusMm: number;
  checkFloor: boolean;
}

function pointToAABBDistance(p: Vec3, box: ObstacleBox): number {
  const cx = clamp(p[0], box.min[0], box.max[0]);
  const cy = clamp(p[1], box.min[1], box.max[1]);
  const cz = clamp(p[2], box.min[2], box.max[2]);
  return Math.hypot(p[0] - cx, p[1] - cy, p[2] - cz);
}

/**
 * Checks whether a point lies strictly inside an AABB.
 */
function isPointInsideAABB(p: Vec3, box: ObstacleBox): boolean {
  return (
    p[0] >= box.min[0] && p[0] <= box.max[0] &&
    p[1] >= box.min[1] && p[1] <= box.max[1] &&
    p[2] >= box.min[2] && p[2] <= box.max[2]
  );
}

/**
 * Computes minimum distance from line segment [a, b] to an axis-aligned box.
 * Uses dense sampling along the segment plus local ternary refinement so
 * penetration depths are accurate to < 0.1 mm even on narrow obstacles.
 */
export function segmentToAABBDistance(a: Vec3, b: Vec3, box: ObstacleBox): number {
  const len = vec3Dist(a, b);
  const steps = Math.max(12, Math.ceil(len / 12));
  let bestT = 0;
  let bestDist = Infinity;

  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const p = vec3Lerp(a, b, t);
    if (isPointInsideAABB(p, box)) return 0;
    const d = pointToAABBDistance(p, box);
    if (d < bestDist) {
      bestDist = d;
      bestT = t;
    }
  }

  // Refine around bestT
  const dt = 1 / steps;
  let lo = Math.max(0, bestT - dt);
  let hi = Math.min(1, bestT + dt);
  for (let i = 0; i < 10; i++) {
    const t1 = lo + (hi - lo) / 3;
    const t2 = hi - (hi - lo) / 3;
    const p1 = vec3Lerp(a, b, t1);
    const p2 = vec3Lerp(a, b, t2);
    if (isPointInsideAABB(p1, box) || isPointInsideAABB(p2, box)) return 0;
    const d1 = pointToAABBDistance(p1, box);
    const d2 = pointToAABBDistance(p2, box);
    if (d1 < d2) {
      hi = t2;
      if (d1 < bestDist) bestDist = d1;
    } else {
      lo = t1;
      if (d2 < bestDist) bestDist = d2;
    }
  }

  return bestDist;
}

/**
 * Checks all robot arm links (modeled as capsules) against the floor plane (Z < 0)
 * and all enabled axis-aligned obstacle boxes.
 */
export function checkCollisions(
  fk: FKResult,
  obstacles: readonly ObstacleBox[],
  floorToleranceMm = -1.0,
  tipExtraZ = GRIPPER_TIP_EXTRA_Z,
  toolRadiusMm = 14,
): CollisionReport {
  const o = fk.origins;
  const tcpZ = mat4GetZAxis(fk.tcpMatrix);
  const gripperTip = vec3Add(o[7], vec3Scale(tcpZ, tipExtraZ));

  const links: LinkCapsule[] = [
    { name: 'Kolumna bazy (J1)', start: o[0], end: o[1], radiusMm: 45, checkFloor: false },
    { name: 'Ramię dolne (J2–J3)', start: o[1], end: o[2], radiusMm: 36, checkFloor: true },
    { name: 'Łokieć (J3)', start: o[2], end: o[3], radiusMm: 34, checkFloor: true },
    { name: 'Przedramię (J3–J4)', start: o[3], end: o[4], radiusMm: 28, checkFloor: true },
    { name: 'Nadgarstek (J5–J6)', start: o[4], end: o[6], radiusMm: 24, checkFloor: true },
    { name: 'Narzędzie (TCP)', start: o[6], end: gripperTip, radiusMm: toolRadiusMm, checkFloor: true },
  ];

  const events: CollisionEvent[] = [];

  for (const link of links) {
    // 1. Floor check (Z < 0)
    if (link.checkFloor) {
      const lowestZ = Math.min(link.start[2], link.end[2]);
      // For the tool tip we check a tight clearance so picking/drawing on surface is valid.
      const effectiveRadius = link.name.startsWith('Narzędzie') ? 2 : link.radiusMm * 0.65;
      const clearance = lowestZ - effectiveRadius;
      if (clearance < floorToleranceMm) {
        const pen = Math.abs(clearance);
        events.push({
          linkName: link.name,
          targetName: 'Stół / Podłoga (Z < 0)',
          kind: 'floor',
          penetrationMm: pen,
          message: `${link.name} ↔ Stół (${pen.toFixed(1)} mm)`,
        });
      }
    }

    // 2. Obstacle AABB checks
    for (const obs of obstacles) {
      if (!obs.enabled) continue;
      const dist = segmentToAABBDistance(link.start, link.end, obs);
      const effectiveRadius = link.name.startsWith('Narzędzie') ? toolRadiusMm : link.radiusMm * 0.85;
      if (dist < effectiveRadius) {
        const pen = effectiveRadius - dist;
        events.push({
          linkName: link.name,
          targetName: obs.name,
          kind: 'obstacle',
          obstacleId: obs.id,
          penetrationMm: pen,
          message: `${link.name} ↔ ${obs.name} (${pen.toFixed(1)} mm)`,
        });
      }
    }
  }

  return {
    hasCollision: events.length > 0,
    events,
  };
}
