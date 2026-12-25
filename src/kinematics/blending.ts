import { type Vec3, vec3Add, vec3Dist, vec3Normalize, vec3Scale, vec3Sub } from './math';

export interface BlendWaypoint {
  pos: Vec3;
  /** Blending radius in mm (0 = FINE exact stop, 5..50 mm = rounded corner). */
  zoneMm: number;
}

/**
 * Generates a smooth Zone-Blended (CNT) polyline across consecutive Cartesian waypoints.
 * Corners with zoneMm > 0 are trimmed by up to min(zoneMm, 45% of adjacent segment lengths)
 * and connected by a quadratic Bézier curve tangent to both segments.
 */
export function buildBlendedPath(
  waypoints: readonly BlendWaypoint[],
  arcSamples = 8,
): Vec3[] {
  if (waypoints.length <= 2) {
    return waypoints.map((w) => [...w.pos] as Vec3);
  }

  const out: Vec3[] = [[...waypoints[0]!.pos] as Vec3];

  for (let i = 1; i < waypoints.length - 1; i++) {
    const prev = waypoints[i - 1]!.pos;
    const curr = waypoints[i]!.pos;
    const next = waypoints[i + 1]!.pos;
    const zone = Math.max(0, waypoints[i]!.zoneMm);

    const lenIn = vec3Dist(prev, curr);
    const lenOut = vec3Dist(curr, next);

    if (zone < 0.5 || lenIn < 1.0 || lenOut < 1.0) {
      out.push([...curr] as Vec3);
      continue;
    }

    const trim = Math.min(zone, lenIn * 0.45, lenOut * 0.45);
    const dirIn = vec3Normalize(vec3Sub(prev, curr));
    const dirOut = vec3Normalize(vec3Sub(next, curr));

    const entry = vec3Add(curr, vec3Scale(dirIn, trim));
    const exit = vec3Add(curr, vec3Scale(dirOut, trim));

    out.push(entry);
    for (let k = 1; k < arcSamples; k++) {
      const t = k / arcSamples;
      const mt = 1 - t;
      out.push([
        mt * mt * entry[0] + 2 * mt * t * curr[0] + t * t * exit[0],
        mt * mt * entry[1] + 2 * mt * t * curr[1] + t * t * exit[1],
        mt * mt * entry[2] + 2 * mt * t * curr[2] + t * t * exit[2],
      ]);
    }
    out.push(exit);
  }

  const last = waypoints[waypoints.length - 1]!.pos;
  out.push([...last] as Vec3);
  return out;
}

/**
 * Evaluates a single corner blend point given incoming segment end, corner vertex,
 * and outgoing segment direction for live runtime CNT corner cutting.
 */
export function evaluateCornerBlend(
  prevPos: Vec3,
  cornerPos: Vec3,
  nextPos: Vec3,
  zoneMm: number,
  t: number,
): Vec3 {
  const lenIn = vec3Dist(prevPos, cornerPos);
  const lenOut = vec3Dist(cornerPos, nextPos);
  const trim = Math.min(zoneMm, lenIn * 0.45, lenOut * 0.45);
  const dirIn = vec3Normalize(vec3Sub(prevPos, cornerPos));
  const dirOut = vec3Normalize(vec3Sub(nextPos, cornerPos));
  const entry = vec3Add(cornerPos, vec3Scale(dirIn, trim));
  const exit = vec3Add(cornerPos, vec3Scale(dirOut, trim));
  const mt = 1 - t;
  return [
    mt * mt * entry[0] + 2 * mt * t * cornerPos[0] + t * t * exit[0],
    mt * mt * entry[1] + 2 * mt * t * cornerPos[1] + t * t * exit[1],
    mt * mt * entry[2] + 2 * mt * t * cornerPos[2] + t * t * exit[2],
  ];
}
