import { JOINTS, clampJoints } from './dh';
import { computeForwardKinematics } from './forwardKinematics';
import { solveInverseKinematics } from './inverseKinematics';
import { type Quat, type Vec3, type Vec6, clamp, quatSlerp, vec3Dist, vec3Lerp } from './math';

export type MotionType = 'PTP' | 'LIN';

/**
 * Symmetric trapezoidal (with smooth S-curve blend option) normalized timing profile.
 * Maps normalized time u in [0, 1] to normalized path progress s in [0, 1].
 * Zero velocity at u=0 and u=1, constant cruise velocity in the middle segment.
 */
export function trapezoidalProgress(u: number, accelFraction = 0.25): number {
  const t = clamp(u, 0, 1);
  if (t <= 0) return 0;
  if (t >= 1) return 1;
  const a = clamp(accelFraction, 0.05, 0.49);
  const vMax = 1 / (1 - a);

  if (t < a) {
    return 0.5 * (vMax / a) * t * t;
  }
  if (t <= 1 - a) {
    return 0.5 * vMax * a + vMax * (t - a);
  }
  const rem = 1 - t;
  return 1 - 0.5 * (vMax / a) * rem * rem;
}

/**
 * Estimates synchronized PTP motion duration (seconds) so that no joint exceeds
 * its rated angular velocity scaled by `speedPercent` (10–200%).
 */
export function computePTPDurationSec(
  startJoints: Vec6,
  endJoints: Vec6,
  speedPercent: number,
  accelFraction = 0.25,
): number {
  const speedScale = clamp(speedPercent, 5, 200) / 100;
  let maxCruiseTime = 0;

  for (let i = 0; i < 6; i++) {
    const delta = Math.abs(endJoints[i]! - startJoints[i]!);
    const maxVel = JOINTS[i]!.maxVelRadPerSec * speedScale;
    const tAxis = delta / Math.max(maxVel, 1e-4);
    if (tAxis > maxCruiseTime) maxCruiseTime = tAxis;
  }

  // Trapezoidal profile peak velocity is 1 / (1 - a) times average velocity.
  const totalTime = maxCruiseTime / (1 - clamp(accelFraction, 0.05, 0.49));
  return Math.max(0.25, totalTime);
}

/**
 * Estimates LIN motion duration (seconds) for a straight-line TCP move.
 * Base nominal linear speed at 100% is 420 mm/s.
 */
export function computeLINDurationSec(
  startPos: Vec3,
  endPos: Vec3,
  speedPercent: number,
  baseSpeedMmPerSec = 420,
  accelFraction = 0.25,
): number {
  const speedScale = clamp(speedPercent, 5, 200) / 100;
  const distMm = vec3Dist(startPos, endPos);
  const avgTime = distMm / Math.max(baseSpeedMmPerSec * speedScale, 1);
  const totalTime = avgTime / (1 - clamp(accelFraction, 0.05, 0.49));
  return Math.max(0.28, totalTime);
}

/**
 * Synchronized joint-space interpolation (all 6 axes start and finish together).
 */
export function samplePTPSegment(
  startJoints: Vec6,
  endJoints: Vec6,
  u: number,
  accelFraction = 0.25,
): Vec6 {
  const s = trapezoidalProgress(u, accelFraction);
  return clampJoints([
    startJoints[0] + (endJoints[0] - startJoints[0]) * s,
    startJoints[1] + (endJoints[1] - startJoints[1]) * s,
    startJoints[2] + (endJoints[2] - startJoints[2]) * s,
    startJoints[3] + (endJoints[3] - startJoints[3]) * s,
    startJoints[4] + (endJoints[4] - startJoints[4]) * s,
    startJoints[5] + (endJoints[5] - startJoints[5]) * s,
  ]);
}

export interface LINSampleResult {
  joints: Vec6;
  targetPos: Vec3;
  targetQuat: Quat;
  posErrorMm: number;
  rotErrorDeg: number;
  status: 'reached' | 'out_of_reach' | 'joint_limit';
}

/**
 * Samples a single point along a straight-line Cartesian segment (TCP lerp + quaternion SLERP)
 * and solves IK seeded from `prevJoints` to keep the joint branch continuous.
 */
export function sampleLINSegment(
  startPos: Vec3,
  startQuat: Quat,
  endPos: Vec3,
  endQuat: Quat,
  prevJoints: Vec6,
  u: number,
  accelFraction = 0.25,
  toolOffsetZ?: number,
): LINSampleResult {
  const s = trapezoidalProgress(u, accelFraction);
  const targetPos = vec3Lerp(startPos, endPos, s);
  const targetQuat = quatSlerp(startQuat, endQuat, s);

  const ik = solveInverseKinematics(targetPos, targetQuat, prevJoints, {
    maxIterations: 80,
    posToleranceMm: 0.1,
    rotToleranceDeg: 0.1,
    damping: 12,
    maxStepRad: 0.25,
    allowRestarts: false,
    toolOffsetZ,
  });

  return {
    joints: ik.joints,
    targetPos,
    targetQuat,
    posErrorMm: ik.posErrorMm,
    rotErrorDeg: ik.rotErrorDeg,
    status: ik.status,
  };
}

/**
 * Pre-samples a complete straight-line segment into discrete joint waypoints so
 * playback and TCP trail visualization follow the exact same mathematically verified curve.
 */
export function generateLINWaypoints(
  startJoints: Vec6,
  endPos: Vec3,
  endQuat: Quat,
  samples = 32,
  toolOffsetZ?: number,
): {
  jointsList: Vec6[];
  tcpPoints: Vec3[];
  maxPosErrorMm: number;
  status: 'reached' | 'out_of_reach' | 'joint_limit';
} {
  const fkStart = computeForwardKinematics(startJoints, toolOffsetZ);
  const startPos = fkStart.tcpPosition;
  const startQuat = fkStart.tcpQuaternion;
  const count = Math.max(2, samples);

  const jointsList: Vec6[] = [startJoints];
  const tcpPoints: Vec3[] = [startPos];
  let prev = startJoints;
  let maxErr = 0;
  let worstStatus: 'reached' | 'out_of_reach' | 'joint_limit' = 'reached';

  for (let i = 1; i <= count; i++) {
    const u = i / count;
    const res = sampleLINSegment(startPos, startQuat, endPos, endQuat, prev, u, 0.25, toolOffsetZ);
    prev = res.joints;
    jointsList.push(res.joints);
    tcpPoints.push(computeForwardKinematics(res.joints, toolOffsetZ).tcpPosition);
    if (res.posErrorMm > maxErr) maxErr = res.posErrorMm;
    if (res.status !== 'reached') worstStatus = res.status;
  }

  return {
    jointsList,
    tcpPoints,
    maxPosErrorMm: maxErr,
    status: worstStatus,
  };
}

/**
 * Pre-samples a PTP joint-space segment into joint waypoints & corresponding TCP curve.
 */
export function generatePTPWaypoints(
  startJoints: Vec6,
  endJoints: Vec6,
  samples = 28,
): {
  jointsList: Vec6[];
  tcpPoints: Vec3[];
} {
  const count = Math.max(2, samples);
  const jointsList: Vec6[] = [];
  const tcpPoints: Vec3[] = [];
  for (let i = 0; i <= count; i++) {
    const q = samplePTPSegment(startJoints, endJoints, i / count, 0.25);
    jointsList.push(q);
    tcpPoints.push(computeForwardKinematics(q).tcpPosition);
  }
  return { jointsList, tcpPoints };
}
