import type { FKResult } from './forwardKinematics';
import { type Vec3, type Vec6, vec3Cross, vec3Dot, vec3Lerp, vec3Sub } from './math';

export interface TorqueEstimate {
  /** Total estimated torque per joint J1–J6 (Nm). */
  torquesNm: Vec6;
  /** Percentage of rated continuous motor torque limit (0..150+ %). */
  loadPercent: Vec6;
  /** Rated motor torque limits (Nm). */
  limitsNm: Vec6;
  /** True when any joint exceeds 95% rated torque. */
  anyWarning: boolean;
  /** True when any joint exceeds 100% rated torque. */
  anyOverload: boolean;
  /** Estimated instantaneous electrical power consumption (W). */
  powerWatts: number;
}

const GRAVITY_MM_S2 = 9.81 * 1000; // actually keep conversion explicit to meters!
void GRAVITY_MM_S2;
const G = 9.81; // m/s^2

/** Approximate Kinematyk K6 rigid-body link masses (kg) for static gravity torque model. */
const LINK_MASSES_KG: readonly [number, number, number, number, number] = [
  11.0, // Link 2 (lower arm)
  6.5,  // Link 3 (elbow housing)
  5.2,  // Link 4 (forearm tube)
  2.4,  // Link 5 (wrist hub)
  1.8,  // Link 6 (flange + EOAT base)
];

/** Continuous rated joint torque limits (Nm). */
export const JOINT_TORQUE_LIMITS_NM: Vec6 = [135, 165, 95, 38, 30, 18];

/** Approximate effective link inertia (kg*m^2) for dynamic acceleration term. */
const EFFECTIVE_INERTIA: Vec6 = [1.8, 2.2, 0.9, 0.16, 0.12, 0.05];

/**
 * Estimates static gravitational torque + dynamic acceleration torque for joints J1–J6
 * given the current FK state, joint velocities/accelerations (deg/s, deg/s^2), and payload mass (kg).
 */
export function estimateJointTorques(
  fk: FKResult,
  jointVelDegPerSec: Vec6,
  jointAccDegPerSec2: Vec6,
  payloadKg: number,
): TorqueEstimate {
  const o = fk.origins;
  const axes = fk.jointAxes;

  // Approximate centers of mass (mm) for links 2..6 + payload at TCP
  const masses: Array<{ pos: Vec3; massKg: number; firstJointIdx: number }> = [
    { pos: vec3Lerp(o[1], o[2], 0.5), massKg: LINK_MASSES_KG[0], firstJointIdx: 1 },
    { pos: vec3Lerp(o[2], o[3], 0.5), massKg: LINK_MASSES_KG[1], firstJointIdx: 2 },
    { pos: vec3Lerp(o[3], o[4], 0.55), massKg: LINK_MASSES_KG[2], firstJointIdx: 3 },
    { pos: vec3Lerp(o[4], o[6], 0.5), massKg: LINK_MASSES_KG[3], firstJointIdx: 4 },
    { pos: vec3Lerp(o[6], o[7], 0.45), massKg: LINK_MASSES_KG[4], firstJointIdx: 5 },
    { pos: o[7], massKg: Math.max(0, payloadKg), firstJointIdx: 5 },
  ];

  const torques: Vec6 = [0, 0, 0, 0, 0, 0];
  const loadPct: Vec6 = [0, 0, 0, 0, 0, 0];
  let mechanicalWatts = 0;

  for (let j = 0; j < 6; j++) {
    const oj = o[j]!;
    const zj = axes[j]!;
    let tauStatic = 0;

    for (const body of masses) {
      if (body.firstJointIdx < j) continue;
      // r in meters from joint j to body CoM
      const rMm = vec3Sub(body.pos, oj);
      const rM: Vec3 = [rMm[0] * 0.001, rMm[1] * 0.001, rMm[2] * 0.001];
      const forceN: Vec3 = [0, 0, -body.massKg * G];
      const tauVec = vec3Cross(rM, forceN);
      tauStatic += vec3Dot(tauVec, zj);
    }

    const accRad = (jointAccDegPerSec2[j]! * Math.PI) / 180;
    const velRad = (jointVelDegPerSec[j]! * Math.PI) / 180;
    const tauDyn = EFFECTIVE_INERTIA[j]! * accRad + Math.sign(velRad) * (j === 0 ? 1.5 : 0.8);

    const total = Math.abs(tauStatic + tauDyn);
    torques[j] = total;
    loadPct[j] = (total / JOINT_TORQUE_LIMITS_NM[j]!) * 100;
    mechanicalWatts += total * Math.abs(velRad);
  }

  // Controller + servo drive baseline idle power ~ 140 W
  const powerWatts = 140 + mechanicalWatts / 0.72;

  return {
    torquesNm: torques,
    loadPercent: loadPct,
    limitsNm: JOINT_TORQUE_LIMITS_NM,
    anyWarning: loadPct.some((p) => p >= 85),
    anyOverload: loadPct.some((p) => p >= 100),
    powerWatts,
  };
}
