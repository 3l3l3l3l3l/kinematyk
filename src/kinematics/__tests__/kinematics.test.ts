import { describe, expect, it } from 'vitest';
import {
  type ObstacleBox,
  type Vec3,
  type Vec6,
  HOME_JOINTS_RAD,
  JOINTS,
  TOOLS,
  TOOL_LIST,
  ZERO_JOINTS_RAD,
  buildBlendedPath,
  checkCollisions,
  computeCircArc,
  computeForwardKinematics,
  computeGeometricJacobian,
  computeManipulability,
  degToRad,
  estimateJointTorques,
  evaluateCircPoint,
  exportProgramCode,
  generateCIRCWaypoints,
  generateLINWaypoints,
  generatePalletizingSteps,
  getContourTemplate,
  parseSvgContent,
  parseSvgPathD,
  planRRTConnect,
  polylinesToRobotSteps,
  quatAngleBetween,
  radToDeg,
  rpyToQuat,
  samplePTPSegment,
  solveInverseKinematics,
  vec3Cross,
  vec3Dist,
  vec3Norm,
  vec3Sub,
} from '../index';
import { PRESET_PROGRAMS } from '../../presets/programs';
import { parseProgramText, stepsToText } from '../../types/program';

function makeRng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 0x100000000;
  };
}

function pointToLineDistance(p: Vec3, a: Vec3, b: Vec3): number {
  const ab = vec3Sub(b, a);
  const ap = vec3Sub(p, a);
  const abLen = vec3Norm(ab);
  if (abLen < 1e-9) return vec3Dist(p, a);
  return vec3Norm(vec3Cross(ap, ab)) / abLen;
}

describe('Forward Kinematics & Tool Offsets', () => {
  it('matches exact analytical link positions at zero pose', () => {
    const fk = computeForwardKinematics(ZERO_JOINTS_RAD);
    expect(vec3Dist(fk.origins[0], [0, 0, 0])).toBeLessThan(1e-6);
    expect(vec3Dist(fk.origins[1], [50, 0, 290])).toBeLessThan(1e-6);
    expect(vec3Dist(fk.origins[2], [50, 0, 580])).toBeLessThan(1e-6);
    expect(vec3Dist(fk.origins[4], [330, 0, 625])).toBeLessThan(1e-6);
    expect(vec3Dist(fk.tcpPosition, [495, 0, 625])).toBeLessThan(1e-6);
  });

  it('updates TCP position accurately for all 4 interchangeable tool offsets', () => {
    for (const tool of TOOL_LIST) {
      const fk = computeForwardKinematics(ZERO_JOINTS_RAD, tool.tcpOffsetZ);
      expect(fk.tcpPosition[0]).toBeCloseTo(400 + tool.tcpOffsetZ, 4);
      const ik = solveInverseKinematics(fk.tcpPosition, fk.tcpQuaternion, HOME_JOINTS_RAD, {
        allowRestarts: true,
        toolOffsetZ: tool.tcpOffsetZ,
      });
      expect(ik.status, tool.id).toBe('reached');
      expect(ik.posErrorMm, tool.id).toBeLessThan(0.5);
    }
  });

  it('matches finite-difference linear Jacobian and detects wrist singularity', () => {
    const q: Vec6 = [0.3, 0.25, 0.4, -0.5, 0.9, 0.2];
    const fk = computeForwardKinematics(q);
    const J = computeGeometricJacobian(fk);
    const eps = 1e-5;
    for (let i = 0; i < 6; i++) {
      const qP = [...q] as Vec6;
      const qM = [...q] as Vec6;
      qP[i] = qP[i]! + eps;
      qM[i] = qM[i]! - eps;
      const pP = computeForwardKinematics(qP).tcpPosition;
      const pM = computeForwardKinematics(qM).tcpPosition;
      expect(J[0]![i]).toBeCloseTo((pP[0] - pM[0]) / (2 * eps), 2);
      expect(J[1]![i]).toBeCloseTo((pP[1] - pM[1]) / (2 * eps), 2);
      expect(J[2]![i]).toBeCloseTo((pP[2] - pM[2]) / (2 * eps), 2);
    }
    const mSing = computeManipulability(computeGeometricJacobian(computeForwardKinematics([0, degToRad(20), degToRad(25), 0, 0, 0])));
    expect(mSing.isSingular).toBe(true);
  });
});

describe('Inverse Kinematics & Posture Bias', () => {
  it('satisfies FK -> IK -> FK round-trip (< 1 mm, < 1 deg) across 40 random configurations', () => {
    const rng = makeRng(42069);
    for (let i = 0; i < 40; i++) {
      const qTarget: Vec6 = [
        degToRad(-120 + rng() * 240),
        degToRad(-25 + rng() * 95),
        degToRad(-40 + rng() * 110),
        degToRad(-120 + rng() * 240),
        degToRad(20 + rng() * 80) * (rng() > 0.5 ? 1 : -1),
        degToRad(-180 + rng() * 360),
      ];
      const fkT = computeForwardKinematics(qTarget);
      const seed: Vec6 = qTarget.map((v, idx) =>
        Math.max(JOINTS[idx]!.minRad, Math.min(JOINTS[idx]!.maxRad, v + (rng() - 0.5) * 0.35)),
      ) as Vec6;
      const ik = solveInverseKinematics(fkT.tcpPosition, fkT.tcpQuaternion, seed, { allowRestarts: true, maxIterations: 150 });
      const fkS = computeForwardKinematics(ik.joints);
      expect(ik.status).toBe('reached');
      expect(vec3Dist(fkT.tcpPosition, fkS.tcpPosition)).toBeLessThan(1.0);
      expect(radToDeg(quatAngleBetween(fkT.tcpQuaternion, fkS.tcpQuaternion))).toBeLessThan(1.0);
    }
  });
});

describe('CIRC Interpolation, LIN & Zone Blending', () => {
  it('computes exact 3D circular arc passing through Start, Via, and End', () => {
    const pStart: Vec3 = [385, -175, 255];
    const pVia: Vec3 = [465, 0, 335];
    const pEnd: Vec3 = [385, 175, 255];
    const arc = computeCircArc(pStart, pVia, pEnd);
    expect(arc.isCollinear).toBe(false);
    expect(arc.radiusMm).toBeGreaterThan(150);

    // Every point on the sampled arc must lie at constant radius from circumcenter
    for (let k = 0; k <= 20; k++) {
      const pt = evaluateCircPoint(arc, pStart, pEnd, k / 20);
      expect(vec3Dist(pt, arc.center)).toBeCloseTo(arc.radiusMm, 3);
    }

    const downQuat = rpyToQuat({ roll: Math.PI, pitch: 0, yaw: 0 });
    const startIk = solveInverseKinematics(pStart, downQuat, HOME_JOINTS_RAD, { allowRestarts: true });
    const circ = generateCIRCWaypoints(startIk.joints, pVia, pEnd, downQuat, 28);
    expect(circ.status).toBe('reached');
    expect(circ.maxPosErrorMm).toBeLessThan(1.0);
  });

  it('rounds corners smoothly when Zone Blending radius > 0', () => {
    const raw: Array<{ pos: Vec3; zoneMm: number }> = [
      { pos: [300, -100, 100], zoneMm: 0 },
      { pos: [400, -100, 100], zoneMm: 30 },
      { pos: [400, 100, 100], zoneMm: 0 },
    ];
    const blended = buildBlendedPath(raw, 8);
    expect(blended.length).toBeGreaterThan(5);
    // Corner vertex (400, -100, 100) must be trimmed inside the corner
    const minDistToCorner = Math.min(...blended.map((p) => vec3Dist(p, [400, -100, 100])));
    expect(minDistToCorner).toBeGreaterThan(5);
    expect(minDistToCorner).toBeLessThan(28);
  });

  it('keeps LIN waypoints on a straight line and synchronizes PTP', () => {
    const downQuat = rpyToQuat({ roll: Math.PI, pitch: 0, yaw: 0 });
    const pStart: Vec3 = [345, -125, 22];
    const pEnd: Vec3 = [475, 125, 22];
    const startIk = solveInverseKinematics(pStart, downQuat, HOME_JOINTS_RAD, { allowRestarts: true, toolOffsetZ: TOOLS.welder.tcpOffsetZ });
    const lin = generateLINWaypoints(startIk.joints, pEnd, downQuat, 24, TOOLS.welder.tcpOffsetZ);
    expect(lin.status).toBe('reached');
    for (const pt of lin.tcpPoints) expect(pointToLineDistance(pt, pStart, pEnd)).toBeLessThan(1.0);
    const qHalf = samplePTPSegment([0, 0.2, 0.3, 0, 1.0, 0], [0.6, 0.5, -0.1, 0.4, 0.7, -0.5], 0.5);
    expect(qHalf[0]).toBeCloseTo(0.3, 5);
  });
});

describe('RRT-Connect Collision-Free Planner', () => {
  it('finds a collision-free path around a tall dividing wall with shortcutting', () => {
    const tallWall: ObstacleBox = {
      id: 'obs-wall',
      name: 'Wysoka ściana',
      min: [350, -35, 0],
      max: [418, 35, 225],
      enabled: true,
    };
    const downQuat = rpyToQuat({ roll: Math.PI, pitch: 0, yaw: 0 });
    const qStart = solveInverseKinematics([385, -175, 120], downQuat, HOME_JOINTS_RAD, { allowRestarts: true }).joints;
    const qGoal = solveInverseKinematics([385, 175, 120], downQuat, HOME_JOINTS_RAD, { allowRestarts: true }).joints;

    const plan = planRRTConnect(qStart, qGoal, [tallWall], { maxIterations: 1200, seed: 2025 });
    expect(plan.success).toBe(true);
    expect(plan.path.length).toBeGreaterThanOrEqual(3);

    // Every interpolated sample along every planned edge must be strictly collision-free
    for (let i = 0; i < plan.path.length - 1; i++) {
      const a = plan.path[i]!;
      const b = plan.path[i + 1]!;
      for (let k = 0; k <= 10; k++) {
        const t = k / 10;
        const q = a.map((v, idx) => v + (b[idx]! - v) * t) as Vec6;
        const col = checkCollisions(computeForwardKinematics(q), [tallWall]);
        expect(col.hasCollision).toBe(false);
      }
    }
  });
});

describe('Dynamics Torque Estimator & Postprocessor', () => {
  it('increases shoulder J2 gravitational torque when payload mass increases', () => {
    const fk = computeForwardKinematics(HOME_JOINTS_RAD);
    const tEmpty = estimateJointTorques(fk, [0, 0, 0, 0, 0, 0], [0, 0, 0, 0, 0, 0], 0);
    const tHeavy = estimateJointTorques(fk, [0, 0, 0, 0, 0, 0], [0, 0, 0, 0, 0, 0], 8.0);
    expect(tHeavy.torquesNm[1]).toBeGreaterThan(tEmpty.torquesNm[1]);
    expect(tHeavy.powerWatts).toBeGreaterThanOrEqual(140);
  });

  it('exports syntactically valid KRL, RAPID, URScript, and G-code', () => {
    const sample = PRESET_PROGRAMS[6]!.steps; // Includes PTP, LIN, and CIRC
    const krl = exportProgramCode('krl', 'demo', sample);
    expect(krl).toContain('DEF demo');
    expect(krl).toContain('CIRC');
    expect(krl).toContain('END');

    const rapid = exportProgramCode('rapid', 'demo', sample);
    expect(rapid).toContain('MODULE demo');
    expect(rapid).toContain('MoveC');
    expect(rapid).toContain('ENDMODULE');

    const ur = exportProgramCode('urscript', 'demo', sample);
    expect(ur).toContain('def demo():');
    expect(ur).toContain('movec(');

    const gcode = exportProgramCode('gcode', 'demo', sample);
    expect(gcode).toContain('G21');
    expect(gcode).toContain('G2');
    expect(gcode).toContain('M30');
  });
});

describe('Palletizer, SVG Sampler, Text Code & All 7 Presets', () => {
  it('generates multi-layer palletizing steps and parses SVG Bezier curves', () => {
    const steps = generatePalletizingSteps({
      pickPosition: [330, -170, 46], palletOrigin: [340, 140, 39],
      cols: 2, rows: 2, layers: 2, spacingX: 90, spacingY: 90, layerHeight: 50,
      approachHeight: 120, waitSensor: true, speedPtp: 100, speedLin: 55,
    });
    expect(steps.filter((s) => s.type === 'WAIT_SENSOR').length).toBe(8);
    expect(parseSvgPathD('M 0 0 L 100 0 C 100 50 50 100 0 100 Z')[0]!.length).toBeGreaterThan(8);
    expect(parseSvgContent('<svg><rect x="0" y="0" width="80" height="40"/><circle cx="20" cy="20" r="10"/></svg>').length).toBe(2);
    expect(polylinesToRobotSteps(getContourTemplate('bracket'), { centerX: 410, centerY: 0, workZ: 8.5, safeZ: 90, sizeX: 165, sizeY: 220, speedLin: 48, speedPtp: 95 }).filter((s) => s.type === 'TOOL').length).toBe(4);
  });

  it('verifies all 7 preset programs have reachable poses (accounting for E1 rail)', () => {
    expect(PRESET_PROGRAMS.length).toBe(7);
    for (const preset of PRESET_PROGRAMS) {
      const tool = TOOLS[preset.defaultTool];
      let prev = HOME_JOINTS_RAD;
      for (const step of preset.steps) {
        if (!step.pose) continue;
        const railY = preset.showLinearRail && step.e1Mm !== undefined ? step.e1Mm : 0;
        const q = rpyToQuat({ roll: degToRad(step.pose.roll), pitch: degToRad(step.pose.pitch), yaw: degToRad(step.pose.yaw) });
        const ik = solveInverseKinematics([step.pose.x, step.pose.y - railY, step.pose.z], q, prev, {
          allowRestarts: true, maxIterations: 150, toolOffsetZ: tool.tcpOffsetZ,
        });
        expect(ik.status, `${preset.id} / ${step.id}`).toBe('reached');
        expect(ik.posErrorMm, `${preset.id} / ${step.id}`).toBeLessThan(1.0);
        prev = ik.joints;
      }
    }
  });

  it('round-trips MOVC, WAIT_DI, SET_DO, LOOP/ENDLOOP through text editor', () => {
    const src = [
      'SET_DO DO0=1',
      'WAIT_DI DI0=1',
      'LOOP 2',
      'MOVC VX=465 VY=0 VZ=335 X=385 Y=175 Z=255 R=180 P=0 YAW=0 V=60 ZN=15',
      'ENDLOOP',
    ].join('\n');
    const parsed = parseProgramText(src);
    expect(parsed.errors).toEqual([]);
    expect(parsed.steps.length).toBe(5);
    expect(parsed.steps[3]!.type).toBe('CIRC');
    const serialized = stepsToText(parsed.steps);
    expect(serialized).toContain('MOVC');
    expect(serialized).toContain('WAIT_DI DI0=1');
    expect(serialized).toContain('SET_DO DO0=1');
  });
});
