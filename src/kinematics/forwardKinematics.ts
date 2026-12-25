import { JOINTS, TOOL_OFFSET_Z } from './dh';
import {
  type Mat3,
  type Mat4,
  type Quat,
  type Rpy,
  type Vec3,
  type Vec6,
  determinant6,
  mat3ToQuat,
  mat3ToRpy,
  mat4GetRotation,
  mat4GetTranslation,
  mat4GetZAxis,
  mat4Identity,
  mat4Mul,
  radToDeg,
  vec3Cross,
  vec3Sub,
} from './math';

export interface FKResult {
  /** Frames [T0, T1, T2, T3, T4, T5, T6, T_tcp] in base coordinates (mm). */
  frames: [Mat4, Mat4, Mat4, Mat4, Mat4, Mat4, Mat4, Mat4];
  /** Origins [O0, O1, O2, O3, O4, O5, O6, O_tcp] in base coordinates (mm). */
  origins: [Vec3, Vec3, Vec3, Vec3, Vec3, Vec3, Vec3, Vec3];
  /** Rotation axes [Z0, Z1, Z2, Z3, Z4, Z5] in base coordinates (unit vectors). */
  jointAxes: [Vec3, Vec3, Vec3, Vec3, Vec3, Vec3];
  tcpMatrix: Mat4;
  tcpPosition: Vec3;
  tcpRotation: Mat3;
  tcpQuaternion: Quat;
  tcpRpyRad: Rpy;
  tcpRpyDeg: Rpy;
}

export interface ManipulabilityInfo {
  /** Yoshikawa manipulability index computed with length scaled to meters. */
  index: number;
  /** Signed determinant of length-scaled 6x6 Jacobian. */
  determinant: number;
  /** True when approaching singularity (warn state). */
  nearSingularity: boolean;
  /** True when very close to a singular configuration. */
  isSingular: boolean;
}

/**
 * Standard Denavit-Hartenberg homogeneous transform:
 * T = Rot_z(theta) * Trans_z(d) * Trans_x(a) * Rot_x(alpha)
 */
export function dhTransform(a: number, d: number, alpha: number, theta: number): Mat4 {
  const ct = Math.cos(theta);
  const st = Math.sin(theta);
  const ca = Math.cos(alpha);
  const sa = Math.sin(alpha);

  return [
    ct, -st * ca, st * sa, a * ct,
    st, ct * ca, -ct * sa, a * st,
    0, sa, ca, d,
    0, 0, 0, 1,
  ];
}

export function computeForwardKinematics(
  joints: Vec6,
  toolOffsetZ: number = TOOL_OFFSET_Z,
): FKResult {
  const t0 = mat4Identity();
  const t1 = mat4Mul(t0, dhTransform(JOINTS[0].a, JOINTS[0].d, JOINTS[0].alpha, joints[0] + JOINTS[0].thetaOffset));
  const t2 = mat4Mul(t1, dhTransform(JOINTS[1].a, JOINTS[1].d, JOINTS[1].alpha, joints[1] + JOINTS[1].thetaOffset));
  const t3 = mat4Mul(t2, dhTransform(JOINTS[2].a, JOINTS[2].d, JOINTS[2].alpha, joints[2] + JOINTS[2].thetaOffset));
  const t4 = mat4Mul(t3, dhTransform(JOINTS[3].a, JOINTS[3].d, JOINTS[3].alpha, joints[3] + JOINTS[3].thetaOffset));
  const t5 = mat4Mul(t4, dhTransform(JOINTS[4].a, JOINTS[4].d, JOINTS[4].alpha, joints[4] + JOINTS[4].thetaOffset));
  const t6 = mat4Mul(t5, dhTransform(JOINTS[5].a, JOINTS[5].d, JOINTS[5].alpha, joints[5] + JOINTS[5].thetaOffset));

  const tTool: Mat4 = [
    1, 0, 0, 0,
    0, 1, 0, 0,
    0, 0, 1, toolOffsetZ,
    0, 0, 0, 1,
  ];
  const tTcp = mat4Mul(t6, tTool);

  const origins: [Vec3, Vec3, Vec3, Vec3, Vec3, Vec3, Vec3, Vec3] = [
    mat4GetTranslation(t0),
    mat4GetTranslation(t1),
    mat4GetTranslation(t2),
    mat4GetTranslation(t3),
    mat4GetTranslation(t4),
    mat4GetTranslation(t5),
    mat4GetTranslation(t6),
    mat4GetTranslation(tTcp),
  ];

  const jointAxes: [Vec3, Vec3, Vec3, Vec3, Vec3, Vec3] = [
    mat4GetZAxis(t0),
    mat4GetZAxis(t1),
    mat4GetZAxis(t2),
    mat4GetZAxis(t3),
    mat4GetZAxis(t4),
    mat4GetZAxis(t5),
  ];

  const tcpRotation = mat4GetRotation(tTcp);
  const tcpQuaternion = mat3ToQuat(tcpRotation);
  const tcpRpyRad = mat3ToRpy(tcpRotation);

  return {
    frames: [t0, t1, t2, t3, t4, t5, t6, tTcp],
    origins,
    jointAxes,
    tcpMatrix: tTcp,
    tcpPosition: origins[7],
    tcpRotation,
    tcpQuaternion,
    tcpRpyRad,
    tcpRpyDeg: {
      roll: radToDeg(tcpRpyRad.roll),
      pitch: radToDeg(tcpRpyRad.pitch),
      yaw: radToDeg(tcpRpyRad.yaw),
    },
  };
}

/**
 * 6x6 geometric Jacobian mapping joint rates (rad/s) to TCP twist:
 * rows 0..2: linear velocity (mm/s)
 * rows 3..5: angular velocity (rad/s)
 */
export function computeGeometricJacobian(fk: FKResult): number[][] {
  const pTcp = fk.tcpPosition;
  const J: number[][] = [
    [0, 0, 0, 0, 0, 0],
    [0, 0, 0, 0, 0, 0],
    [0, 0, 0, 0, 0, 0],
    [0, 0, 0, 0, 0, 0],
    [0, 0, 0, 0, 0, 0],
    [0, 0, 0, 0, 0, 0],
  ];

  for (let i = 0; i < 6; i++) {
    const z = fk.jointAxes[i]!;
    const o = fk.origins[i]!;
    const lin = vec3Cross(z, vec3Sub(pTcp, o));
    J[0]![i] = lin[0];
    J[1]![i] = lin[1];
    J[2]![i] = lin[2];
    J[3]![i] = z[0];
    J[4]![i] = z[1];
    J[5]![i] = z[2];
  }

  return J;
}

/**
 * Computes Jacobian determinant and Yoshikawa manipulability index with linear
 * rows converted from mm to meters so linear and angular units are balanced.
 */
export function computeManipulability(jacobianMm: number[][]): ManipulabilityInfo {
  const Jscaled: number[][] = [
    jacobianMm[0]!.map((v) => v * 0.001),
    jacobianMm[1]!.map((v) => v * 0.001),
    jacobianMm[2]!.map((v) => v * 0.001),
    [...jacobianMm[3]!],
    [...jacobianMm[4]!],
    [...jacobianMm[5]!],
  ];

  const det = determinant6(Jscaled);
  const index = Math.abs(det); // For a square 6x6 Jacobian, sqrt(det(J*J^T)) == |det(J)|.

  return {
    index,
    determinant: det,
    nearSingularity: index < 0.008,
    isSingular: index < 0.0018,
  };
}
