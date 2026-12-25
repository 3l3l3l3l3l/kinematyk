import { computeForwardKinematics } from './forwardKinematics';
import { solveInverseKinematics } from './inverseKinematics';
import {
  type Quat,
  type Vec3,
  type Vec6,
  quatSlerp,
  vec3Add,
  vec3Cross,
  vec3Dist,
  vec3Dot,
  vec3Lerp,
  vec3Norm,
  vec3Normalize,
  vec3Scale,
  vec3Sub,
} from './math';

export interface CircArcGeometry {
  center: Vec3;
  radiusMm: number;
  /** Orthonormal basis in arc plane. */
  uAxis: Vec3;
  vAxis: Vec3;
  normal: Vec3;
  /** Positive sweep angle (rad) from start through via to end. */
  sweepAngleRad: number;
  arcLengthMm: number;
  isCollinear: boolean;
}

/**
 * Computes exact 3D circular arc geometry passing from `pStart` through `pVia` to `pEnd`.
 * Falls back gracefully to a collinear linear segment when points are nearly aligned.
 */
export function computeCircArc(pStart: Vec3, pVia: Vec3, pEnd: Vec3): CircArcGeometry {
  const a = vec3Sub(pVia, pStart);
  const b = vec3Sub(pEnd, pStart);
  const cross = vec3Cross(a, b);
  const crossNorm = vec3Norm(cross);

  const straightDist = vec3Dist(pStart, pEnd);
  if (crossNorm < 1e-3 || vec3Norm(a) < 1e-3 || straightDist < 1e-3) {
    return {
      center: vec3Lerp(pStart, pEnd, 0.5),
      radiusMm: Infinity,
      uAxis: vec3Normalize(b),
      vAxis: [0, 0, 0],
      normal: [0, 0, 1],
      sweepAngleRad: 0,
      arcLengthMm: vec3Dist(pStart, pVia) + vec3Dist(pVia, pEnd),
      isCollinear: true,
    };
  }

  const normal = vec3Normalize(cross);
  // Circumcenter formula in 3D:
  // C = pStart + (|b|^2 * (cross x a) + |a|^2 * (b x cross)) / (2 * |cross|^2)
  const aSq = vec3Dot(a, a);
  const bSq = vec3Dot(b, b);
  const denom = 2 * crossNorm * crossNorm;
  const term1 = vec3Scale(vec3Cross(cross, a), bSq / denom);
  const term2 = vec3Scale(vec3Cross(b, cross), aSq / denom);
  const center = vec3Add(pStart, vec3Add(term1, term2));

  const rStart = vec3Sub(pStart, center);
  const radiusMm = vec3Norm(rStart);
  const uAxis = vec3Normalize(rStart);
  const vAxis = vec3Cross(normal, uAxis);

  const angleOf = (p: Vec3) => {
    const d = vec3Sub(p, center);
    let ang = Math.atan2(vec3Dot(d, vAxis), vec3Dot(d, uAxis));
    if (ang < 0) ang += Math.PI * 2;
    return ang;
  };

  const viaAng = angleOf(pVia);
  let endAng = angleOf(pEnd);
  // Because normal = normalize((via - start) x (end - start)), viaAng is strictly between 0 and endAng
  if (endAng < viaAng) {
    endAng += Math.PI * 2;
  }

  return {
    center,
    radiusMm,
    uAxis,
    vAxis,
    normal,
    sweepAngleRad: endAng,
    arcLengthMm: radiusMm * endAng,
    isCollinear: false,
  };
}

export function evaluateCircPoint(arc: CircArcGeometry, pStart: Vec3, pEnd: Vec3, s: number): Vec3 {
  if (arc.isCollinear) {
    return vec3Lerp(pStart, pEnd, s);
  }
  const theta = arc.sweepAngleRad * s;
  const ct = Math.cos(theta) * arc.radiusMm;
  const st = Math.sin(theta) * arc.radiusMm;
  return [
    arc.center[0] + arc.uAxis[0] * ct + arc.vAxis[0] * st,
    arc.center[1] + arc.uAxis[1] * ct + arc.vAxis[1] * st,
    arc.center[2] + arc.uAxis[2] * ct + arc.vAxis[2] * st,
  ];
}

export function computeCIRCDurationSec(
  pStart: Vec3,
  pVia: Vec3,
  pEnd: Vec3,
  speedPercent: number,
  baseSpeedMmPerSec = 380,
  accelFraction = 0.22,
): number {
  const arc = computeCircArc(pStart, pVia, pEnd);
  const scale = Math.max(0.05, Math.min(2.0, speedPercent / 100));
  const avgTime = arc.arcLengthMm / Math.max(baseSpeedMmPerSec * scale, 1);
  return Math.max(0.32, avgTime / (1 - accelFraction));
}

export function sampleCIRCSegment(
  pStart: Vec3,
  pVia: Vec3,
  pEnd: Vec3,
  qStart: Quat,
  qEnd: Quat,
  prevJoints: Vec6,
  s: number,
  toolOffsetZ?: number,
): {
  joints: Vec6;
  targetPos: Vec3;
  posErrorMm: number;
  rotErrorDeg: number;
  status: 'reached' | 'out_of_reach' | 'joint_limit';
} {
  const arc = computeCircArc(pStart, pVia, pEnd);
  const targetPos = evaluateCircPoint(arc, pStart, pEnd, s);
  const targetQuat = quatSlerp(qStart, qEnd, s);
  const ik = solveInverseKinematics(targetPos, targetQuat, prevJoints, {
    maxIterations: 90,
    posToleranceMm: 0.12,
    rotToleranceDeg: 0.12,
    damping: 12,
    maxStepRad: 0.25,
    allowRestarts: false,
    toolOffsetZ,
  });
  return {
    joints: ik.joints,
    targetPos,
    posErrorMm: ik.posErrorMm,
    rotErrorDeg: ik.rotErrorDeg,
    status: ik.status,
  };
}

export function generateCIRCWaypoints(
  startJoints: Vec6,
  pVia: Vec3,
  pEnd: Vec3,
  endQuat: Quat,
  samples = 36,
  toolOffsetZ?: number,
): {
  arc: CircArcGeometry;
  jointsList: Vec6[];
  tcpPoints: Vec3[];
  maxPosErrorMm: number;
  status: 'reached' | 'out_of_reach' | 'joint_limit';
} {
  const fk0 = computeForwardKinematics(startJoints, toolOffsetZ);
  const pStart = fk0.tcpPosition;
  const qStart = fk0.tcpQuaternion;
  const arc = computeCircArc(pStart, pVia, pEnd);
  const jointsList: Vec6[] = [startJoints];
  const tcpPoints: Vec3[] = [pStart];
  let prev = startJoints;
  let maxErr = 0;
  let status: 'reached' | 'out_of_reach' | 'joint_limit' = 'reached';

  for (let i = 1; i <= samples; i++) {
    const s = i / samples;
    const sample = sampleCIRCSegment(pStart, pVia, pEnd, qStart, endQuat, prev, s, toolOffsetZ);
    prev = sample.joints;
    jointsList.push(sample.joints);
    tcpPoints.push(computeForwardKinematics(sample.joints, toolOffsetZ).tcpPosition);
    if (sample.posErrorMm > maxErr) maxErr = sample.posErrorMm;
    if (sample.status !== 'reached') status = sample.status;
  }

  return { arc, jointsList, tcpPoints, maxPosErrorMm: maxErr, status };
}
