import { type ObstacleBox, checkCollisions } from './collision';
import { JOINTS, clampJoints } from './dh';
import { computeForwardKinematics } from './forwardKinematics';
import { type Vec3, type Vec6 } from './math';

export interface RRTOptions {
  maxIterations?: number;
  stepSizeRad?: number;
  edgeCheckResolutionRad?: number;
  goalBias?: number;
  toolOffsetZ?: number;
  tipExtraZ?: number;
  toolRadiusMm?: number;
  /** Rail Y translation offset (mm) to map world obstacles into robot-local frame. */
  railOffsetY?: number;
  seed?: number;
}

export interface RRTResult {
  success: boolean;
  path: Vec6[];
  iterations: number;
  nodesExplored: number;
  shortcutCount: number;
  exploredTcpPoints: Vec3[];
  reason?: string;
}

interface TreeNode {
  q: Vec6;
  parent: number;
}

function makePrng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 0x100000000;
  };
}

function distQ(a: Vec6, b: Vec6): number {
  let sum = 0;
  for (let i = 0; i < 6; i++) {
    const d = a[i]! - b[i]!;
    sum += d * d;
  }
  return Math.sqrt(sum);
}

function steerQ(from: Vec6, to: Vec6, maxStep: number): Vec6 {
  const d = distQ(from, to);
  if (d <= maxStep) return clampJoints(to);
  const s = maxStep / d;
  return clampJoints([
    from[0] + (to[0] - from[0]) * s,
    from[1] + (to[1] - from[1]) * s,
    from[2] + (to[2] - from[2]) * s,
    from[3] + (to[3] - from[3]) * s,
    from[4] + (to[4] - from[4]) * s,
    from[5] + (to[5] - from[5]) * s,
  ]);
}

function nearestIndex(tree: readonly TreeNode[], target: Vec6): number {
  let best = 0;
  let bestD = Infinity;
  for (let i = 0; i < tree.length; i++) {
    const d = distQ(tree[i]!.q, target);
    if (d < bestD) {
      bestD = d;
      best = i;
    }
  }
  return best;
}

function isConfigValid(
  q: Vec6,
  localObstacles: readonly ObstacleBox[],
  toolOffsetZ: number,
  tipExtraZ: number,
  toolRadiusMm: number,
): boolean {
  const fk = computeForwardKinematics(q, toolOffsetZ);
  return !checkCollisions(fk, localObstacles, -1.0, tipExtraZ, toolRadiusMm).hasCollision;
}

function isEdgeValid(
  a: Vec6,
  b: Vec6,
  localObstacles: readonly ObstacleBox[],
  resolutionRad: number,
  toolOffsetZ: number,
  tipExtraZ: number,
  toolRadiusMm: number,
): boolean {
  const d = distQ(a, b);
  const steps = Math.max(2, Math.ceil(d / resolutionRad));
  for (let i = 1; i <= steps; i++) {
    const t = i / steps;
    const q: Vec6 = [
      a[0] + (b[0] - a[0]) * t,
      a[1] + (b[1] - a[1]) * t,
      a[2] + (b[2] - a[2]) * t,
      a[3] + (b[3] - a[3]) * t,
      a[4] + (b[4] - a[4]) * t,
      a[5] + (b[5] - a[5]) * t,
    ];
    if (!isConfigValid(q, localObstacles, toolOffsetZ, tipExtraZ, toolRadiusMm)) return false;
  }
  return true;
}

function extractPath(tree: readonly TreeNode[], idx: number): Vec6[] {
  const path: Vec6[] = [];
  let cur = idx;
  while (cur >= 0) {
    path.push(tree[cur]!.q);
    cur = tree[cur]!.parent;
  }
  return path.reverse();
}

/**
 * Bidirectional RRT-Connect collision-free motion planner in 6D joint C-space,
 * followed by iterative path shortcutting to produce clean minimal waypoints.
 */
export function planRRTConnect(
  qStart: Vec6,
  qGoal: Vec6,
  obstacles: readonly ObstacleBox[],
  options: RRTOptions = {},
): RRTResult {
  const maxIter = options.maxIterations ?? 900;
  const stepSize = options.stepSizeRad ?? 0.24;
  const edgeRes = options.edgeCheckResolutionRad ?? 0.08;
  const goalBias = options.goalBias ?? 0.16;
  const toolOffsetZ = options.toolOffsetZ ?? 95;
  const tipExtraZ = options.tipExtraZ ?? 14;
  const toolRadiusMm = options.toolRadiusMm ?? 14;
  const railOffsetY = options.railOffsetY ?? 0;
  const rng = makePrng(options.seed ?? 1337);

  // Transform obstacles into robot-local frame if robot sits on linear rail E1
  const localObstacles: ObstacleBox[] = obstacles
    .filter((o) => o.enabled)
    .map((o) => ({
      ...o,
      min: [o.min[0], o.min[1] - railOffsetY, o.min[2]],
      max: [o.max[0], o.max[1] - railOffsetY, o.max[2]],
    }));

  const startClamped = clampJoints(qStart);
  const goalClamped = clampJoints(qGoal);

  if (!isConfigValid(startClamped, localObstacles, toolOffsetZ, tipExtraZ, toolRadiusMm)) {
    return {
      success: false,
      path: [],
      iterations: 0,
      nodesExplored: 0,
      shortcutCount: 0,
      exploredTcpPoints: [],
      reason: 'Punkt startowy znajduje się w kolizji.',
    };
  }
  if (!isConfigValid(goalClamped, localObstacles, toolOffsetZ, tipExtraZ, toolRadiusMm)) {
    return {
      success: false,
      path: [],
      iterations: 0,
      nodesExplored: 0,
      shortcutCount: 0,
      exploredTcpPoints: [],
      reason: 'Punkt docelowy znajduje się w kolizji.',
    };
  }

  // Fast direct straight-line check in C-space
  if (isEdgeValid(startClamped, goalClamped, localObstacles, edgeRes, toolOffsetZ, tipExtraZ, toolRadiusMm)) {
    return {
      success: true,
      path: [startClamped, goalClamped],
      iterations: 1,
      nodesExplored: 2,
      shortcutCount: 0,
      exploredTcpPoints: [
        computeForwardKinematics(startClamped, toolOffsetZ).tcpPosition,
        computeForwardKinematics(goalClamped, toolOffsetZ).tcpPosition,
      ],
    };
  }

  let treeA: TreeNode[] = [{ q: startClamped, parent: -1 }];
  let treeB: TreeNode[] = [{ q: goalClamped, parent: -1 }];
  let swapped = false;
  const exploredTcp: Vec3[] = [];

  // Sample slightly tighter range around working envelope for faster convergence
  const sampleRandom = (): Vec6 => {
    const q: Vec6 = [
      JOINTS[0].minRad * 0.85 + rng() * (JOINTS[0].maxRad - JOINTS[0].minRad) * 0.85,
      JOINTS[1].minRad * 0.45 + rng() * (JOINTS[1].maxRad - JOINTS[1].minRad * 0.45),
      JOINTS[2].minRad * 0.65 + rng() * (JOINTS[2].maxRad - JOINTS[2].minRad * 0.65),
      JOINTS[3].minRad * 0.55 + rng() * (JOINTS[3].maxRad - JOINTS[3].minRad * 0.55),
      JOINTS[4].minRad * 0.8 + rng() * (JOINTS[4].maxRad - JOINTS[4].minRad) * 0.8,
      JOINTS[5].minRad * 0.35 + rng() * (JOINTS[5].maxRad - JOINTS[5].minRad) * 0.35,
    ];
    return clampJoints(q);
  };

  for (let iter = 0; iter < maxIter; iter++) {
    const target = rng() < goalBias ? treeB[0]!.q : sampleRandom();

    // Extend treeA toward target
    const nearA = nearestIndex(treeA, target);
    const qNewA = steerQ(treeA[nearA]!.q, target, stepSize);
    if (isEdgeValid(treeA[nearA]!.q, qNewA, localObstacles, edgeRes, toolOffsetZ, tipExtraZ, toolRadiusMm)) {
      const idxA = treeA.length;
      treeA.push({ q: qNewA, parent: nearA });
      if (exploredTcp.length < 220) {
        const p = computeForwardKinematics(qNewA, toolOffsetZ).tcpPosition;
        exploredTcp.push([p[0], p[1] + railOffsetY, p[2]]);
      }

      // Connect treeB greedily toward qNewA
      let nearB = nearestIndex(treeB, qNewA);
      let connected = false;
      for (let k = 0; k < 24; k++) {
        const qStep = steerQ(treeB[nearB]!.q, qNewA, stepSize);
        if (!isEdgeValid(treeB[nearB]!.q, qStep, localObstacles, edgeRes, toolOffsetZ, tipExtraZ, toolRadiusMm)) {
          break;
        }
        const idxB = treeB.length;
        treeB.push({ q: qStep, parent: nearB });
        nearB = idxB;
        if (distQ(qStep, qNewA) < 1e-3) {
          connected = true;
          break;
        }
      }

      if (connected) {
        const pathA = extractPath(treeA, idxA);
        const pathB = extractPath(treeB, nearB).reverse();
        let full = swapped ? [...pathB.reverse(), ...pathA.reverse()] : [...pathA, ...pathB.slice(1)];
        // Normalize endpoints exactly
        full[0] = startClamped;
        full[full.length - 1] = goalClamped;

        // Iterative path shortcutting
        let shortcutCount = 0;
        for (let s = 0; s < 140 && full.length > 2; s++) {
          const i = Math.floor(rng() * (full.length - 1));
          const j = i + 2 + Math.floor(rng() * (full.length - i - 2));
          if (j >= full.length) continue;
          if (
            isEdgeValid(full[i]!, full[j]!, localObstacles, edgeRes, toolOffsetZ, tipExtraZ, toolRadiusMm)
          ) {
            full = [...full.slice(0, i + 1), ...full.slice(j)];
            shortcutCount += 1;
          }
        }

        return {
          success: true,
          path: full,
          iterations: iter + 1,
          nodesExplored: treeA.length + treeB.length,
          shortcutCount,
          exploredTcpPoints: exploredTcp,
        };
      }
    }

    // Swap trees for balanced bidirectional expansion
    const tmp = treeA;
    treeA = treeB;
    treeB = tmp;
    swapped = !swapped;
  }

  return {
    success: false,
    path: [],
    iterations: maxIter,
    nodesExplored: treeA.length + treeB.length,
    shortcutCount: 0,
    exploredTcpPoints: exploredTcp,
    reason: 'Przekroczono limit iteracji RRT-Connect — nie znaleziono wolnej ścieżki.',
  };
}
