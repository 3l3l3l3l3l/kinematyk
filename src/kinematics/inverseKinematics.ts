import { HOME_JOINTS_RAD, JOINTS, MAX_TCP_REACH_MM, clampJoints, getJointLimitFlags } from './dh';
import {
  type ManipulabilityInfo,
  computeForwardKinematics,
  computeGeometricJacobian,
  computeManipulability,
} from './forwardKinematics';
import {
  type Quat,
  type Rpy,
  type Vec3,
  type Vec6,
  clamp,
  quatAngleBetween,
  quatOrientationError,
  radToDeg,
  rpyToQuat,
  solveLinearSystem6,
  vec3Dist,
  vec3Norm,
} from './math';

export type IKStatus = 'reached' | 'out_of_reach' | 'joint_limit';

export interface PostureBias {
  elbow: 'auto' | 'up' | 'down';
  wrist: 'auto' | 'noflip' | 'flip';
}

export interface IKOptions {
  maxIterations?: number;
  posToleranceMm?: number;
  rotToleranceDeg?: number;
  /** Initial Levenberg-Marquardt damping factor in mm-equivalent units. */
  damping?: number;
  /** Maximum joint angle change per iteration (rad). */
  maxStepRad?: number;
  /** Orientation error weighting length scale (mm per rad). */
  orientationScaleMm?: number;
  /** Tool offset along flange +Z (mm). */
  toolOffsetZ?: number;
  /** If true, retries alternative seed configurations when initial seed fails. */
  allowRestarts?: boolean;
  /** Preferred branch configuration bias (elbow up/down, wrist flip/no-flip). */
  posture?: PostureBias;
}

export interface IKResult {
  joints: Vec6;
  status: IKStatus;
  posErrorMm: number;
  rotErrorDeg: number;
  iterations: number;
  manipulability: ManipulabilityInfo;
  hitLimits: [boolean, boolean, boolean, boolean, boolean, boolean];
  anyLimitHit: boolean;
}

interface SingleSolveResult {
  joints: Vec6;
  posErrorMm: number;
  rotErrorRad: number;
  cost: number;
  iterations: number;
  manipulability: ManipulabilityInfo;
}

function solveFromSeed(
  targetPos: Vec3,
  targetQuat: Quat,
  seed: Vec6,
  maxIterations: number,
  posTolMm: number,
  rotTolRad: number,
  dampingInit: number,
  maxStepRad: number,
  orientScale: number,
  toolOffsetZ?: number,
): SingleSolveResult {
  let q: Vec6 = clampJoints(seed);
  let fk = computeForwardKinematics(q, toolOffsetZ);
  let ePos: Vec3 = [
    targetPos[0] - fk.tcpPosition[0],
    targetPos[1] - fk.tcpPosition[1],
    targetPos[2] - fk.tcpPosition[2],
  ];
  let eRot: Vec3 = quatOrientationError(fk.tcpQuaternion, targetQuat);
  let posErr = vec3Norm(ePos);
  let rotErr = vec3Norm(eRot);
  let cost = posErr * posErr + orientScale * orientScale * rotErr * rotErr;

  let lambda = dampingInit;
  let lastManip = computeManipulability(computeGeometricJacobian(fk));
  let iter = 0;

  for (; iter < maxIterations; iter++) {
    if (posErr <= posTolMm && rotErr <= rotTolRad) {
      break;
    }

    const J = computeGeometricJacobian(fk);
    lastManip = computeManipulability(J);

    // Extra damping when near singularity prevents explosive joint flips
    const singBoost = lastManip.index < 0.008 ? 35 : lastManip.index < 0.018 ? 12 : 0;
    const effLambda = Math.max(lambda, singBoost);
    const lamSq = effLambda * effLambda;

    // Weighted error e = [ePos, orientScale * eRot]
    const e = [
      ePos[0],
      ePos[1],
      ePos[2],
      eRot[0] * orientScale,
      eRot[1] * orientScale,
      eRot[2] * orientScale,
    ];

    // Weighted Jacobian Jw
    const Jw: number[][] = [
      J[0]!,
      J[1]!,
      J[2]!,
      J[3]!.map((v) => v * orientScale),
      J[4]!.map((v) => v * orientScale),
      J[5]!.map((v) => v * orientScale),
    ];

    // Build A = Jw * Jw^T + lambda^2 * I (6x6 symmetric positive definite)
    const A: number[][] = [
      [0, 0, 0, 0, 0, 0],
      [0, 0, 0, 0, 0, 0],
      [0, 0, 0, 0, 0, 0],
      [0, 0, 0, 0, 0, 0],
      [0, 0, 0, 0, 0, 0],
      [0, 0, 0, 0, 0, 0],
    ];
    for (let r = 0; r < 6; r++) {
      for (let c = r; c < 6; c++) {
        let sum = 0;
        const rowR = Jw[r]!;
        const rowC = Jw[c]!;
        for (let k = 0; k < 6; k++) {
          sum += rowR[k]! * rowC[k]!;
        }
        A[r]![c] = sum;
        A[c]![r] = sum;
      }
      A[r]![r] = A[r]![r]! + lamSq;
    }

    const y = solveLinearSystem6(A, e);
    if (!y) {
      lambda = Math.min(2000, lambda * 4);
      continue;
    }

    // dq = Jw^T * y
    const dq: Vec6 = [0, 0, 0, 0, 0, 0];
    let maxDq = 0;
    for (let j = 0; j < 6; j++) {
      let sum = 0;
      for (let r = 0; r < 6; r++) {
        sum += Jw[r]![j]! * y[r]!;
      }
      dq[j] = sum;
      const absVal = Math.abs(sum);
      if (absVal > maxDq) maxDq = absVal;
    }

    if (maxDq < 1e-8) {
      break;
    }

    const stepScale = maxDq > maxStepRad ? maxStepRad / maxDq : 1;
    const qCandidate: Vec6 = clampJoints([
      q[0] + dq[0] * stepScale,
      q[1] + dq[1] * stepScale,
      q[2] + dq[2] * stepScale,
      q[3] + dq[3] * stepScale,
      q[4] + dq[4] * stepScale,
      q[5] + dq[5] * stepScale,
    ]);

    const fkCand = computeForwardKinematics(qCandidate, toolOffsetZ);
    const ePosCand: Vec3 = [
      targetPos[0] - fkCand.tcpPosition[0],
      targetPos[1] - fkCand.tcpPosition[1],
      targetPos[2] - fkCand.tcpPosition[2],
    ];
    const eRotCand = quatOrientationError(fkCand.tcpQuaternion, targetQuat);
    const posErrCand = vec3Norm(ePosCand);
    const rotErrCand = vec3Norm(eRotCand);
    const costCand = posErrCand * posErrCand + orientScale * orientScale * rotErrCand * rotErrCand;

    if (costCand < cost) {
      q = qCandidate;
      fk = fkCand;
      ePos = ePosCand;
      eRot = eRotCand;
      posErr = posErrCand;
      rotErr = rotErrCand;
      cost = costCand;
      lambda = Math.max(0.5, lambda * 0.55);
    } else {
      lambda = Math.min(2000, lambda * 2.4);
      if (lambda >= 2000) {
        // Attempt a smaller line-search step before stopping
        const tiny: Vec6 = clampJoints([
          q[0] + dq[0] * stepScale * 0.15,
          q[1] + dq[1] * stepScale * 0.15,
          q[2] + dq[2] * stepScale * 0.15,
          q[3] + dq[3] * stepScale * 0.15,
          q[4] + dq[4] * stepScale * 0.15,
          q[5] + dq[5] * stepScale * 0.15,
        ]);
        const fkTiny = computeForwardKinematics(tiny, toolOffsetZ);
        const epT: Vec3 = [
          targetPos[0] - fkTiny.tcpPosition[0],
          targetPos[1] - fkTiny.tcpPosition[1],
          targetPos[2] - fkTiny.tcpPosition[2],
        ];
        const erT = quatOrientationError(fkTiny.tcpQuaternion, targetQuat);
        const cT = vec3Norm(epT) ** 2 + orientScale ** 2 * vec3Norm(erT) ** 2;
        if (cT < cost) {
          q = tiny;
          fk = fkTiny;
          ePos = epT;
          eRot = erT;
          posErr = vec3Norm(epT);
          rotErr = vec3Norm(erT);
          cost = cT;
          lambda = 120;
        } else {
          break;
        }
      }
    }
  }

  lastManip = computeManipulability(computeGeometricJacobian(fk));
  const exactRotErr = quatAngleBetween(fk.tcpQuaternion, targetQuat);

  return {
    joints: q,
    posErrorMm: vec3Dist(fk.tcpPosition, targetPos),
    rotErrorRad: exactRotErr,
    cost,
    iterations: iter,
    manipulability: lastManip,
  };
}

/**
 * Numerical Inverse Kinematics solver via Levenberg-Marquardt Damped Least Squares (DLS).
 */
export function solveInverseKinematics(
  targetPos: Vec3,
  targetQuat: Quat,
  initialJoints: Vec6,
  options: IKOptions = {},
): IKResult {
  const maxIterations = options.maxIterations ?? 120;
  const posTolMm = options.posToleranceMm ?? 0.15;
  const rotTolDeg = options.rotToleranceDeg ?? 0.15;
  const rotTolRad = (rotTolDeg * Math.PI) / 180;
  const damping = options.damping ?? 15;
  const maxStepRad = options.maxStepRad ?? 0.25;
  const orientScale = options.orientationScaleMm ?? 220;
  const allowRestarts = options.allowRestarts ?? false;
  const posture = options.posture;

  const posturePenalty = (q: Vec6): number => {
    if (!posture) return 0;
    let pen = 0;
    if (posture.elbow === 'up' && q[2] < -0.05) pen += 1;
    if (posture.elbow === 'down' && q[2] > 0.05) pen += 1;
    if (posture.wrist === 'noflip' && q[4] < -0.05) pen += 1;
    if (posture.wrist === 'flip' && q[4] > 0.05) pen += 1;
    return pen;
  };

  let best = solveFromSeed(
    targetPos,
    targetQuat,
    initialJoints,
    maxIterations,
    posTolMm,
    rotTolRad,
    damping,
    maxStepRad,
    orientScale,
    options.toolOffsetZ,
  );

  const needsPostureSearch = Boolean(
    posture && (posture.elbow !== 'auto' || posture.wrist !== 'auto') && posturePenalty(best.joints) > 0,
  );

  if (
    allowRestarts &&
    (best.posErrorMm > posTolMm || best.rotErrorRad > rotTolRad || needsPostureSearch)
  ) {
    const yawToTarget = clamp(
      Math.atan2(targetPos[1], targetPos[0]),
      JOINTS[0].minRad,
      JOINTS[0].maxRad,
    );
    const wristSign = posture?.wrist === 'flip' ? -1 : 1;
    const j4Seed = posture?.wrist === 'flip' ? Math.PI : 0;
    const elbowSeeds =
      posture?.elbow === 'down'
        ? [
            [yawToTarget, 0.55, -0.55, j4Seed, 1.0 * wristSign, 0] as Vec6,
            [yawToTarget, 0.85, -0.8, j4Seed, 0.9 * wristSign, 0] as Vec6,
          ]
        : [
            [yawToTarget, 0.25, 0.35, j4Seed, 1.0 * wristSign, 0] as Vec6,
            [yawToTarget, 0.6, 0.25, j4Seed, 0.85 * wristSign, 0] as Vec6,
          ];

    const seeds: Vec6[] = [
      ...elbowSeeds,
      [yawToTarget, -0.1, 0.7, 0, 0.9 * wristSign, 0],
      [yawToTarget, 0.45, -0.35, 0, 1.1 * wristSign, 0],
      [HOME_JOINTS_RAD[0], HOME_JOINTS_RAD[1], HOME_JOINTS_RAD[2], HOME_JOINTS_RAD[3], HOME_JOINTS_RAD[4], HOME_JOINTS_RAD[5]],
      [yawToTarget, 0.3, 0.5, Math.PI, -0.8, 0],
    ];

    for (const seed of seeds) {
      const candidate = solveFromSeed(
        targetPos,
        targetQuat,
        seed,
        maxIterations,
        posTolMm,
        rotTolRad,
        damping,
        maxStepRad,
        orientScale,
        options.toolOffsetZ,
      );
      const bestConverged = best.posErrorMm <= posTolMm * 2 && best.rotErrorRad <= rotTolRad * 2;
      const candConverged = candidate.posErrorMm <= posTolMm * 2 && candidate.rotErrorRad <= rotTolRad * 2;

      if (candConverged && !bestConverged) {
        best = candidate;
      } else if (candConverged && bestConverged) {
        if (posturePenalty(candidate.joints) < posturePenalty(best.joints)) {
          best = candidate;
        }
      } else if (candidate.cost < best.cost) {
        best = candidate;
      }

      if (candConverged && posturePenalty(best.joints) === 0) {
        break;
      }
    }
  }

  const hitLimits = getJointLimitFlags(best.joints, 0.05);
  const anyLimitHit = hitLimits.some(Boolean);
  const rotErrorDeg = radToDeg(best.rotErrorRad);

  let status: IKStatus = 'reached';
  if (best.posErrorMm > Math.max(posTolMm * 3, 1.0) || rotErrorDeg > Math.max(rotTolDeg * 3, 1.0)) {
    const radialDistFromShoulder = Math.hypot(
      targetPos[0],
      targetPos[1],
      targetPos[2] - JOINTS[0].d,
    );
    if (radialDistFromShoulder > MAX_TCP_REACH_MM * 0.98) {
      status = 'out_of_reach';
    } else if (anyLimitHit) {
      status = 'joint_limit';
    } else {
      status = 'out_of_reach';
    }
  }

  return {
    joints: best.joints,
    status,
    posErrorMm: best.posErrorMm,
    rotErrorDeg,
    iterations: best.iterations,
    manipulability: best.manipulability,
    hitLimits,
    anyLimitHit,
  };
}

export function solveInverseKinematicsRpy(
  targetPos: Vec3,
  targetRpyRad: Rpy,
  initialJoints: Vec6,
  options: IKOptions = {},
): IKResult {
  return solveInverseKinematics(targetPos, rpyToQuat(targetRpyRad), initialJoints, options);
}
