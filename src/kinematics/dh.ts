import { type Vec6, clamp, degToRad, radToDeg } from './math';

export interface JointConfig {
  readonly id: number;
  readonly name: 'J1' | 'J2' | 'J3' | 'J4' | 'J5' | 'J6';
  readonly label: string;
  /** Link length a_i along X_i (mm) */
  readonly a: number;
  /** Link offset d_i along Z_{i-1} (mm) */
  readonly d: number;
  /** Link twist alpha_i around X_i (rad) */
  readonly alpha: number;
  /** Zero-angle offset theta_0i (rad) */
  readonly thetaOffset: number;
  /** Lower mechanical limit (rad) */
  readonly minRad: number;
  /** Upper mechanical limit (rad) */
  readonly maxRad: number;
  /** Lower mechanical limit (deg) */
  readonly minDeg: number;
  /** Upper mechanical limit (deg) */
  readonly maxDeg: number;
  /** Maximum angular speed (deg/s) */
  readonly maxVelDegPerSec: number;
  /** Maximum angular speed (rad/s) */
  readonly maxVelRadPerSec: number;
}

/**
 * Standard Denavit-Hartenberg parameters for the Kinematyk K6 6-DOF manipulator
 * (spherical wrist architecture, Z-up world frame, millimeters & radians).
 *
 * Zero pose [0, 0, 0, 0, 0, 0]:
 * - Base O0 = (0, 0, 0)
 * - Shoulder O1 = (50, 0, 290)
 * - Elbow O2 = (50, 0, 580)
 * - Forearm root O3 = (50, 0, 625)
 * - Wrist center O4 = O5 = (330, 0, 625)
 * - Flange O6 = (400, 0, 625)
 * - TCP (with 95 mm gripper offset) = (495, 0, 625), pointing along +X.
 *
 * Positive joint motion intuition:
 * - J1: rotates base turret around +Z (CCW from top)
 * - J2: pitches lower arm forward from vertical (+X)
 * - J3: pitches forearm forward/downward
 * - J4: rolls forearm around its axis
 * - J5: pitches wrist downward (at q2=q3=0, q5=+90 deg points tool straight down)
 * - J6: rotates tool flange around TCP Z axis
 */
export const JOINTS: readonly [
  JointConfig,
  JointConfig,
  JointConfig,
  JointConfig,
  JointConfig,
  JointConfig,
] = [
  {
    id: 0,
    name: 'J1',
    label: 'Baza (obrót)',
    a: 50,
    d: 290,
    alpha: -Math.PI / 2,
    thetaOffset: 0,
    minDeg: -170,
    maxDeg: 170,
    minRad: degToRad(-170),
    maxRad: degToRad(170),
    maxVelDegPerSec: 180,
    maxVelRadPerSec: degToRad(180),
  },
  {
    id: 1,
    name: 'J2',
    label: 'Ramię dolne',
    a: 290,
    d: 0,
    alpha: 0,
    thetaOffset: -Math.PI / 2,
    minDeg: -105,
    maxDeg: 135,
    minRad: degToRad(-105),
    maxRad: degToRad(135),
    maxVelDegPerSec: 160,
    maxVelRadPerSec: degToRad(160),
  },
  {
    id: 2,
    name: 'J3',
    label: 'Łokieć',
    a: 45,
    d: 0,
    alpha: -Math.PI / 2,
    thetaOffset: 0,
    minDeg: -135,
    maxDeg: 135,
    minRad: degToRad(-135),
    maxRad: degToRad(135),
    maxVelDegPerSec: 180,
    maxVelRadPerSec: degToRad(180),
  },
  {
    id: 3,
    name: 'J4',
    label: 'Przedramię (obrót)',
    a: 0,
    d: 280,
    alpha: Math.PI / 2,
    thetaOffset: 0,
    minDeg: -190,
    maxDeg: 190,
    minRad: degToRad(-190),
    maxRad: degToRad(190),
    maxVelDegPerSec: 260,
    maxVelRadPerSec: degToRad(260),
  },
  {
    id: 4,
    name: 'J5',
    label: 'Nadgarstek (pochył)',
    a: 0,
    d: 0,
    alpha: -Math.PI / 2,
    thetaOffset: 0,
    minDeg: -120,
    maxDeg: 120,
    minRad: degToRad(-120),
    maxRad: degToRad(120),
    maxVelDegPerSec: 260,
    maxVelRadPerSec: degToRad(260),
  },
  {
    id: 5,
    name: 'J6',
    label: 'Kołnierz (TCP)',
    a: 0,
    d: 70,
    alpha: 0,
    thetaOffset: 0,
    minDeg: -360,
    maxDeg: 360,
    minRad: degToRad(-360),
    maxRad: degToRad(360),
    maxVelDegPerSec: 360,
    maxVelRadPerSec: degToRad(360),
  },
] as const;

/** Gripper TCP offset along flange +Z axis (mm) — centered between finger pads. */
export const TOOL_OFFSET_Z = 95;

/** Extra extension of finger tips past TCP grip center (mm). */
export const GRIPPER_TIP_EXTRA_Z = 14;

/** Maximum nominal distance from shoulder (O1) to wrist center (O4). */
export const SHOULDER_TO_WRIST_MAX_MM =
  JOINTS[1].a + Math.hypot(JOINTS[2].a, JOINTS[3].d);

/** Maximum horizontal TCP reach from robot centerline (mm). */
export const MAX_TCP_REACH_MM =
  JOINTS[0].a + SHOULDER_TO_WRIST_MAX_MM + JOINTS[5].d + TOOL_OFFSET_Z;

/** Shoulder height above floor Z=0 (mm). */
export const SHOULDER_HEIGHT_MM = JOINTS[0].d;

/** Default ready pose (tool pointing straight down, well clear of singularities). */
export const HOME_JOINTS_DEG: Vec6 = [0, 15, 15, 0, 60, 0];
export const HOME_JOINTS_RAD: Vec6 = [
  degToRad(HOME_JOINTS_DEG[0]),
  degToRad(HOME_JOINTS_DEG[1]),
  degToRad(HOME_JOINTS_DEG[2]),
  degToRad(HOME_JOINTS_DEG[3]),
  degToRad(HOME_JOINTS_DEG[4]),
  degToRad(HOME_JOINTS_DEG[5]),
];

/** Exact DH zero pose. */
export const ZERO_JOINTS_RAD: Vec6 = [0, 0, 0, 0, 0, 0];

export function clampJoints(q: Vec6): Vec6 {
  return [
    clamp(q[0], JOINTS[0].minRad, JOINTS[0].maxRad),
    clamp(q[1], JOINTS[1].minRad, JOINTS[1].maxRad),
    clamp(q[2], JOINTS[2].minRad, JOINTS[2].maxRad),
    clamp(q[3], JOINTS[3].minRad, JOINTS[3].maxRad),
    clamp(q[4], JOINTS[4].minRad, JOINTS[4].maxRad),
    clamp(q[5], JOINTS[5].minRad, JOINTS[5].maxRad),
  ];
}

export function jointsRadToDeg(q: Vec6): Vec6 {
  return [
    radToDeg(q[0]),
    radToDeg(q[1]),
    radToDeg(q[2]),
    radToDeg(q[3]),
    radToDeg(q[4]),
    radToDeg(q[5]),
  ];
}

export function jointsDegToRad(qDeg: Vec6): Vec6 {
  return [
    degToRad(qDeg[0]),
    degToRad(qDeg[1]),
    degToRad(qDeg[2]),
    degToRad(qDeg[3]),
    degToRad(qDeg[4]),
    degToRad(qDeg[5]),
  ];
}

export function getJointLimitFlags(q: Vec6, marginDeg = 1.0): [boolean, boolean, boolean, boolean, boolean, boolean] {
  const margin = degToRad(marginDeg);
  return [
    q[0] <= JOINTS[0].minRad + margin || q[0] >= JOINTS[0].maxRad - margin,
    q[1] <= JOINTS[1].minRad + margin || q[1] >= JOINTS[1].maxRad - margin,
    q[2] <= JOINTS[2].minRad + margin || q[2] >= JOINTS[2].maxRad - margin,
    q[3] <= JOINTS[3].minRad + margin || q[3] >= JOINTS[3].maxRad - margin,
    q[4] <= JOINTS[4].minRad + margin || q[4] >= JOINTS[4].maxRad - margin,
    q[5] <= JOINTS[5].minRad + margin || q[5] >= JOINTS[5].maxRad - margin,
  ];
}
