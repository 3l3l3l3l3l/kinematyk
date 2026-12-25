export type Vec3 = [number, number, number];
export type Vec6 = [number, number, number, number, number, number];
export type Quat = [number, number, number, number]; // [x, y, z, w]

// Row-major 3x3 matrix (9 elements)
export type Mat3 = [
  number, number, number,
  number, number, number,
  number, number, number,
];

// Row-major 4x4 homogeneous transform matrix (16 elements)
export type Mat4 = [
  number, number, number, number,
  number, number, number, number,
  number, number, number, number,
  number, number, number, number,
];

export interface Rpy {
  roll: number;
  pitch: number;
  yaw: number;
}

export const DEG2RAD = Math.PI / 180;
export const RAD2DEG = 180 / Math.PI;

export function degToRad(deg: number): number {
  return deg * DEG2RAD;
}

export function radToDeg(rad: number): number {
  return rad * RAD2DEG;
}

export function clamp(val: number, min: number, max: number): number {
  if (val < min) return min;
  if (val > max) return max;
  return val;
}

export function wrapAnglePi(angle: number): number {
  let a = angle;
  while (a > Math.PI) a -= 2 * Math.PI;
  while (a < -Math.PI) a += 2 * Math.PI;
  return a;
}

export function vec3Add(a: Vec3, b: Vec3): Vec3 {
  return [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
}

export function vec3Sub(a: Vec3, b: Vec3): Vec3 {
  return [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
}

export function vec3Scale(a: Vec3, s: number): Vec3 {
  return [a[0] * s, a[1] * s, a[2] * s];
}

export function vec3Dot(a: Vec3, b: Vec3): number {
  return a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
}

export function vec3Cross(a: Vec3, b: Vec3): Vec3 {
  return [
    a[1] * b[2] - a[2] * b[1],
    a[2] * b[0] - a[0] * b[2],
    a[0] * b[1] - a[1] * b[0],
  ];
}

export function vec3Norm(a: Vec3): number {
  return Math.hypot(a[0], a[1], a[2]);
}

export function vec3Dist(a: Vec3, b: Vec3): number {
  return Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
}

export function vec3Lerp(a: Vec3, b: Vec3, t: number): Vec3 {
  return [
    a[0] + (b[0] - a[0]) * t,
    a[1] + (b[1] - a[1]) * t,
    a[2] + (b[2] - a[2]) * t,
  ];
}

export function vec3Normalize(a: Vec3): Vec3 {
  const n = vec3Norm(a);
  if (n < 1e-12) return [0, 0, 0];
  return [a[0] / n, a[1] / n, a[2] / n];
}

export function mat4Identity(): Mat4 {
  return [
    1, 0, 0, 0,
    0, 1, 0, 0,
    0, 0, 1, 0,
    0, 0, 0, 1,
  ];
}

export function mat4Mul(a: Mat4, b: Mat4): Mat4 {
  return [
    a[0] * b[0] + a[1] * b[4] + a[2] * b[8] + a[3] * b[12],
    a[0] * b[1] + a[1] * b[5] + a[2] * b[9] + a[3] * b[13],
    a[0] * b[2] + a[1] * b[6] + a[2] * b[10] + a[3] * b[14],
    a[0] * b[3] + a[1] * b[7] + a[2] * b[11] + a[3] * b[15],

    a[4] * b[0] + a[5] * b[4] + a[6] * b[8] + a[7] * b[12],
    a[4] * b[1] + a[5] * b[5] + a[6] * b[9] + a[7] * b[13],
    a[4] * b[2] + a[5] * b[6] + a[6] * b[10] + a[7] * b[14],
    a[4] * b[3] + a[5] * b[7] + a[6] * b[11] + a[7] * b[15],

    a[8] * b[0] + a[9] * b[4] + a[10] * b[8] + a[11] * b[12],
    a[8] * b[1] + a[9] * b[5] + a[10] * b[9] + a[11] * b[13],
    a[8] * b[2] + a[9] * b[6] + a[10] * b[10] + a[11] * b[14],
    a[8] * b[3] + a[9] * b[7] + a[10] * b[11] + a[11] * b[15],

    a[12] * b[0] + a[13] * b[4] + a[14] * b[8] + a[15] * b[12],
    a[12] * b[1] + a[13] * b[5] + a[14] * b[9] + a[15] * b[13],
    a[12] * b[2] + a[13] * b[6] + a[14] * b[10] + a[15] * b[14],
    a[12] * b[3] + a[13] * b[7] + a[14] * b[11] + a[15] * b[15],
  ];
}

export function mat4GetTranslation(m: Mat4): Vec3 {
  return [m[3], m[7], m[11]];
}

export function mat4GetRotation(m: Mat4): Mat3 {
  return [
    m[0], m[1], m[2],
    m[4], m[5], m[6],
    m[8], m[9], m[10],
  ];
}

export function mat4GetZAxis(m: Mat4): Vec3 {
  return [m[2], m[6], m[10]];
}

export function mat4TransformPoint(m: Mat4, p: Vec3): Vec3 {
  return [
    m[0] * p[0] + m[1] * p[1] + m[2] * p[2] + m[3],
    m[4] * p[0] + m[5] * p[1] + m[6] * p[2] + m[7],
    m[8] * p[0] + m[9] * p[1] + m[10] * p[2] + m[11],
  ];
}

export function mat3Mul(a: Mat3, b: Mat3): Mat3 {
  return [
    a[0] * b[0] + a[1] * b[3] + a[2] * b[6],
    a[0] * b[1] + a[1] * b[4] + a[2] * b[7],
    a[0] * b[2] + a[1] * b[5] + a[2] * b[8],

    a[3] * b[0] + a[4] * b[3] + a[5] * b[6],
    a[3] * b[1] + a[4] * b[4] + a[5] * b[7],
    a[3] * b[2] + a[4] * b[5] + a[5] * b[8],

    a[6] * b[0] + a[7] * b[3] + a[8] * b[6],
    a[6] * b[1] + a[7] * b[4] + a[8] * b[7],
    a[6] * b[2] + a[7] * b[5] + a[8] * b[8],
  ];
}

export function mat3Transpose(m: Mat3): Mat3 {
  return [
    m[0], m[3], m[6],
    m[1], m[4], m[7],
    m[2], m[5], m[8],
  ];
}

export function mat3ToQuat(m: Mat3): Quat {
  const m00 = m[0], m01 = m[1], m02 = m[2];
  const m10 = m[3], m11 = m[4], m12 = m[5];
  const m20 = m[6], m21 = m[7], m22 = m[8];
  const trace = m00 + m11 + m22;
  let x: number, y: number, z: number, w: number;

  if (trace > 0) {
    const s = 0.5 / Math.sqrt(trace + 1.0);
    w = 0.25 / s;
    x = (m21 - m12) * s;
    y = (m02 - m20) * s;
    z = (m10 - m01) * s;
  } else if (m00 > m11 && m00 > m22) {
    const s = 2.0 * Math.sqrt(1.0 + m00 - m11 - m22);
    w = (m21 - m12) / s;
    x = 0.25 * s;
    y = (m01 + m10) / s;
    z = (m02 + m20) / s;
  } else if (m11 > m22) {
    const s = 2.0 * Math.sqrt(1.0 + m11 - m00 - m22);
    w = (m02 - m20) / s;
    x = (m01 + m10) / s;
    y = 0.25 * s;
    z = (m12 + m21) / s;
  } else {
    const s = 2.0 * Math.sqrt(1.0 + m22 - m00 - m11);
    w = (m10 - m01) / s;
    x = (m02 + m20) / s;
    y = (m12 + m21) / s;
    z = 0.25 * s;
  }

  return quatNormalize([x, y, z, w]);
}

export function quatToMat3(q: Quat): Mat3 {
  const nq = quatNormalize(q);
  const x = nq[0], y = nq[1], z = nq[2], w = nq[3];
  const xx = x * x, yy = y * y, zz = z * z;
  const xy = x * y, xz = x * z, yz = y * z;
  const wx = w * x, wy = w * y, wz = w * z;

  return [
    1 - 2 * (yy + zz), 2 * (xy - wz), 2 * (xz + wy),
    2 * (xy + wz), 1 - 2 * (xx + zz), 2 * (yz - wx),
    2 * (xz - wy), 2 * (yz + wx), 1 - 2 * (xx + yy),
  ];
}

export function quatNormalize(q: Quat): Quat {
  const len = Math.hypot(q[0], q[1], q[2], q[3]);
  if (len < 1e-12) return [0, 0, 0, 1];
  return [q[0] / len, q[1] / len, q[2] / len, q[3] / len];
}

export function quatConjugate(q: Quat): Quat {
  return [-q[0], -q[1], -q[2], q[3]];
}

export function quatMul(a: Quat, b: Quat): Quat {
  const ax = a[0], ay = a[1], az = a[2], aw = a[3];
  const bx = b[0], by = b[1], bz = b[2], bw = b[3];
  return [
    aw * bx + ax * bw + ay * bz - az * by,
    aw * by - ax * bz + ay * bw + az * bx,
    aw * bz + ax * by - ay * bx + az * bw,
    aw * bw - ax * bx - ay * by - az * bz,
  ];
}

export function quatSlerp(a: Quat, b: Quat, t: number): Quat {
  const qa = quatNormalize(a);
  let qb = quatNormalize(b);
  let dot = qa[0] * qb[0] + qa[1] * qb[1] + qa[2] * qb[2] + qa[3] * qb[3];

  if (dot < 0) {
    qb = [-qb[0], -qb[1], -qb[2], -qb[3]];
    dot = -dot;
  }

  if (dot > 0.9995) {
    return quatNormalize([
      qa[0] + (qb[0] - qa[0]) * t,
      qa[1] + (qb[1] - qa[1]) * t,
      qa[2] + (qb[2] - qa[2]) * t,
      qa[3] + (qb[3] - qa[3]) * t,
    ]);
  }

  const theta0 = Math.acos(clamp(dot, -1, 1));
  const theta = theta0 * t;
  const sinTheta0 = Math.sin(theta0);
  const s0 = Math.cos(theta) - (dot * Math.sin(theta)) / sinTheta0;
  const s1 = Math.sin(theta) / sinTheta0;

  return quatNormalize([
    qa[0] * s0 + qb[0] * s1,
    qa[1] * s0 + qb[1] * s1,
    qa[2] * s0 + qb[2] * s1,
    qa[3] * s0 + qb[3] * s1,
  ]);
}

/**
 * Rotation vector (axis * angle in radians) in the base frame that rotates
 * `current` orientation to `target` orientation: R_err = R_target * R_current^T.
 */
export function quatOrientationError(current: Quat, target: Quat): Vec3 {
  const qc = quatNormalize(current);
  const qt = quatNormalize(target);
  let qe = quatMul(qt, quatConjugate(qc));
  if (qe[3] < 0) {
    qe = [-qe[0], -qe[1], -qe[2], -qe[3]];
  }
  const vNorm = Math.hypot(qe[0], qe[1], qe[2]);
  if (vNorm < 1e-10) {
    return [0, 0, 0];
  }
  const angle = 2 * Math.atan2(vNorm, clamp(qe[3], -1, 1));
  const s = angle / vNorm;
  return [qe[0] * s, qe[1] * s, qe[2] * s];
}

export function quatAngleBetween(a: Quat, b: Quat): number {
  const qa = quatNormalize(a);
  const qb = quatNormalize(b);
  const dot = Math.abs(qa[0] * qb[0] + qa[1] * qb[1] + qa[2] * qb[2] + qa[3] * qb[3]);
  return 2 * Math.acos(clamp(dot, 0, 1));
}

/**
 * Intrinsic ZYX Euler (Roll around X, Pitch around Y, Yaw around Z):
 * R = Rz(yaw) * Ry(pitch) * Rx(roll)
 */
export function rpyToMat3(rpy: Rpy): Mat3 {
  const cr = Math.cos(rpy.roll), sr = Math.sin(rpy.roll);
  const cp = Math.cos(rpy.pitch), sp = Math.sin(rpy.pitch);
  const cy = Math.cos(rpy.yaw), sy = Math.sin(rpy.yaw);

  return [
    cy * cp, cy * sp * sr - sy * cr, cy * sp * cr + sy * sr,
    sy * cp, sy * sp * sr + cy * cr, sy * sp * cr - cy * sr,
    -sp, cp * sr, cp * cr,
  ];
}

export function rpyToQuat(rpy: Rpy): Quat {
  return mat3ToQuat(rpyToMat3(rpy));
}

export function mat3ToRpy(m: Mat3): Rpy {
  const sp = clamp(-m[6], -1, 1);
  const pitch = Math.asin(sp);

  if (Math.abs(sp) < 0.99999) {
    const roll = Math.atan2(m[7], m[8]);
    const yaw = Math.atan2(m[3], m[0]);
    return { roll, pitch, yaw };
  }

  // Gimbal lock fallback (pitch = +-90 deg)
  const yaw = 0;
  const roll = Math.atan2(-m[1], m[4]);
  return { roll, pitch, yaw };
}

export function quatToRpy(q: Quat): Rpy {
  return mat3ToRpy(quatToMat3(q));
}

/**
 * Solves a 6x6 linear system A * x = b via Gaussian elimination with partial pivoting.
 * Returns null if singular.
 */
export function solveLinearSystem6(A: number[][], b: number[]): number[] | null {
  const n = 6;
  const M: number[][] = [];
  for (let i = 0; i < n; i++) {
    const row = A[i]!;
    M.push([row[0]!, row[1]!, row[2]!, row[3]!, row[4]!, row[5]!, b[i]!]);
  }

  for (let col = 0; col < n; col++) {
    let pivotRow = col;
    let maxAbs = Math.abs(M[col]![col]!);
    for (let r = col + 1; r < n; r++) {
      const val = Math.abs(M[r]![col]!);
      if (val > maxAbs) {
        maxAbs = val;
        pivotRow = r;
      }
    }
    if (maxAbs < 1e-14) return null;

    if (pivotRow !== col) {
      const tmp = M[col]!;
      M[col] = M[pivotRow]!;
      M[pivotRow] = tmp;
    }

    const pivot = M[col]![col]!;
    for (let r = col + 1; r < n; r++) {
      const factor = M[r]![col]! / pivot;
      M[r]![col] = 0;
      for (let c = col + 1; c <= n; c++) {
        M[r]![c] = M[r]![c]! - factor * M[col]![c]!;
      }
    }
  }

  const x = [0, 0, 0, 0, 0, 0];
  for (let i = n - 1; i >= 0; i--) {
    let sum = M[i]![n]!;
    for (let c = i + 1; c < n; c++) {
      sum -= M[i]![c]! * x[c]!;
    }
    x[i] = sum / M[i]![i]!;
  }
  return x;
}

/**
 * Exact determinant of a 6x6 matrix via Gaussian elimination with partial pivoting.
 */
export function determinant6(A: number[][]): number {
  const n = 6;
  const M: number[][] = [];
  for (let i = 0; i < n; i++) {
    const row = A[i]!;
    M.push([row[0]!, row[1]!, row[2]!, row[3]!, row[4]!, row[5]!]);
  }
  let sign = 1;
  let det = 1;
  for (let col = 0; col < n; col++) {
    let pivotRow = col;
    let maxAbs = Math.abs(M[col]![col]!);
    for (let r = col + 1; r < n; r++) {
      const val = Math.abs(M[r]![col]!);
      if (val > maxAbs) {
        maxAbs = val;
        pivotRow = r;
      }
    }
    if (maxAbs < 1e-18) return 0;
    if (pivotRow !== col) {
      const tmp = M[col]!;
      M[col] = M[pivotRow]!;
      M[pivotRow] = tmp;
      sign = -sign;
    }
    const pivot = M[col]![col]!;
    det *= pivot;
    for (let r = col + 1; r < n; r++) {
      const factor = M[r]![col]! / pivot;
      for (let c = col + 1; c < n; c++) {
        M[r]![c] = M[r]![c]! - factor * M[col]![c]!;
      }
    }
  }
  return sign * det;
}
