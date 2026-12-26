import {
  type Vec3,
  type Vec6,
  JOINTS,
  TOOLS,
  clampJoints,
  computeForwardKinematics,
  computeGeometricJacobian,
  computeManipulability,
  degToRad,
  estimateJointTorques,
  jointsRadToDeg,
  vec3Dist,
} from '../kinematics';
import type {
  CellStatusCode,
  InterRobotDistance,
  RobotSwarmStatus,
  SharedZoneRuntime,
  SwarmRobotId,
  SwarmRobotRuntime,
  SwarmScenarioDefinition,
  SwarmWaypoint,
  SwarmWorkpieceItem,
} from '../types/robotics';
import {
  type RobotPoseLinks,
  computeInterRobotDistances,
  evaluateSharedZones,
} from './collisionAvoidance';
import { localToWorldMm } from './swarmScenarios';

function smoothstep(t: number): number {
  const c = Math.max(0, Math.min(1, t));
  return c * c * (3 - 2 * c);
}

function interpolateTrack(
  track: readonly SwarmWaypoint[],
  phase: number,
): {
  jointsDeg: Vec6;
  gripperOpenTarget: number;
  toolOn: boolean;
  zoneId: string | null;
} {
  const p = ((phase % 1) + 1) % 1;
  let a = track[0]!;
  let b = track[track.length - 1]!;
  for (let i = 0; i < track.length - 1; i++) {
    const w0 = track[i]!;
    const w1 = track[i + 1]!;
    if (p >= w0.phase && p <= w1.phase) {
      a = w0;
      b = w1;
      break;
    }
  }
  const span = Math.max(1e-5, b.phase - a.phase);
  const u = smoothstep((p - a.phase) / span);
  const qa = a.jointsDeg ?? ([0, 15, 15, 0, 60, 0] as Vec6);
  const qb = b.jointsDeg ?? qa;
  const jointsDeg: Vec6 = [
    qa[0] + (qb[0] - qa[0]) * u,
    qa[1] + (qb[1] - qa[1]) * u,
    qa[2] + (qb[2] - qa[2]) * u,
    qa[3] + (qb[3] - qa[3]) * u,
    qa[4] + (qb[4] - qa[4]) * u,
    qa[5] + (qb[5] - qa[5]) * u,
  ];
  const gripState = u < 0.5 ? a.gripper : b.gripper ?? a.gripper;
  const gripperOpenTarget = gripState === 'close' ? 0 : 1;
  const toolOn = Boolean(u < 0.72 ? a.toolOn : b.toolOn ?? a.toolOn);
  const zoneId = b.zoneId ?? a.zoneId ?? null;
  return { jointsDeg, gripperOpenTarget, toolOn, zoneId };
}

export interface SwarmEngineSnapshot {
  cycleTimeSec: number;
  masterPhase: number;
  cellStatus: CellStatusCode;
  robots: Record<SwarmRobotId, SwarmRobotRuntime>;
  sharedZones: SharedZoneRuntime[];
  distances: InterRobotDistance[];
  conveyorOffset: number;
  sensorTriggered: boolean;
  rotaryAngleRad: number;
  workpieces: SwarmWorkpieceItem[];
}

export class SwarmEngine {
  private scenario: SwarmScenarioDefinition;
  private cycleTimeSec = 0;
  private masterPhase = 0;
  private robotPhases: Record<SwarmRobotId, number> = { R1: 0, R2: 0, R3: 0, R4: 0 };
  private prevJointsDeg: Record<SwarmRobotId, Vec6>;
  private prevTcpMm: Record<SwarmRobotId, Vec3>;
  private gripSmooth: Record<SwarmRobotId, number> = { R1: 1, R2: 1, R3: 1, R4: 1 };
  private zoneOwners: Record<string, SwarmRobotId | null> = {};
  private conveyorOffset = 0;
  private rotaryAngleRad = 0;
  private manualOverride: Partial<Record<SwarmRobotId, Vec6>> = {};
  private snapshot: SwarmEngineSnapshot;

  constructor(scenario: SwarmScenarioDefinition) {
    this.scenario = scenario;
    this.prevJointsDeg = {
      R1: [...scenario.robots[0]!.homeJointsDeg] as Vec6,
      R2: [...scenario.robots[1]!.homeJointsDeg] as Vec6,
      R3: [...scenario.robots[2]!.homeJointsDeg] as Vec6,
      R4: [...scenario.robots[3]!.homeJointsDeg] as Vec6,
    };
    this.prevTcpMm = { R1: [0, 0, 0], R2: [0, 0, 0], R3: [0, 0, 0], R4: [0, 0, 0] };
    // Start at a lively phase ~0.28 so the cell looks dynamically alive on first frame!
    this.masterPhase = 0.28;
    this.cycleTimeSec = scenario.cycleDurationSec * this.masterPhase;
    this.robotPhases = { R1: 0.28, R2: 0.28, R3: 0.28, R4: 0.28 };
    this.snapshot = this.evaluate(0.016, false, false);
  }

  public setScenario(scenario: SwarmScenarioDefinition): void {
    this.scenario = scenario;
    this.manualOverride = {};
    this.zoneOwners = {};
    this.masterPhase = 0.28;
    this.cycleTimeSec = scenario.cycleDurationSec * this.masterPhase;
    this.robotPhases = { R1: 0.28, R2: 0.28, R3: 0.28, R4: 0.28 };
    this.snapshot = this.evaluate(0.016, false, false);
  }

  public reset(): void {
    this.manualOverride = {};
    this.zoneOwners = {};
    this.masterPhase = 0;
    this.cycleTimeSec = 0;
    this.robotPhases = { R1: 0, R2: 0, R3: 0, R4: 0 };
    this.conveyorOffset = 0;
    this.rotaryAngleRad = 0;
    this.snapshot = this.evaluate(0.016, false, false);
  }

  public setManualJointDeg(id: SwarmRobotId, index: number, deg: number): void {
    const cur = this.manualOverride[id]
      ? ([...this.manualOverride[id]!] as Vec6)
      : ([...this.snapshot.robots[id].jointsDeg] as Vec6);
    const j = JOINTS[index]!;
    cur[index] = Math.max(j.minDeg, Math.min(j.maxDeg, deg));
    this.manualOverride[id] = cur;
    this.snapshot = this.evaluate(0.016, true, false);
  }

  public clearManualOverrides(): void {
    this.manualOverride = {};
  }

  public getSnapshot(): SwarmEngineSnapshot {
    return this.snapshot;
  }

  /** Pre-samples the 3D world TCP cycle trajectory for a robot (used for 3D path overlay). */
  public sampleWorldCyclePath(id: SwarmRobotId, samples = 48): Vec3[] {
    const base = this.scenario.robots.find((b) => b.id === id)!;
    const track = this.scenario.tracks[id];
    const pts: Vec3[] = [];
    for (let i = 0; i <= samples; i++) {
      const interp = interpolateTrack(track, i / samples);
      const qRad = interp.jointsDeg.map(degToRad) as Vec6;
      const fk = computeForwardKinematics(qRad, TOOLS[base.toolId].tcpOffsetZ);
      pts.push(localToWorldMm(fk.tcpPosition, base.basePositionMm, base.baseYawRad));
    }
    return pts;
  }

  public step(dtSec: number, speedPercent: number, paused: boolean, eStop: boolean): SwarmEngineSnapshot {
    const clampedDt = Math.min(0.05, Math.max(0.001, dtSec));
    if (!paused && !eStop) {
      const dTime = clampedDt * (speedPercent / 100);
      this.cycleTimeSec += dTime;
      const dPhase = dTime / Math.max(1, this.scenario.cycleDurationSec);
      this.masterPhase = (this.masterPhase + dPhase) % 1;
      if (this.scenario.showConveyor) {
        this.conveyorOffset = (this.conveyorOffset + dTime * 0.42) % 1;
      }
      if (this.scenario.showRotaryTable) {
        this.rotaryAngleRad += dTime * 0.45;
      }
      // Advance each robot unless held by an interlock in the previous evaluation
      for (const base of this.scenario.robots) {
        if (this.manualOverride[base.id]) continue;
        const prevStatus = this.snapshot.robots[base.id].status;
        const rate = prevStatus === 'INTERLOCK' ? 0 : 1;
        this.robotPhases[base.id] = (this.robotPhases[base.id] + dPhase * rate) % 1;
      }
    }

    this.snapshot = this.evaluate(clampedDt, paused, eStop);
    return this.snapshot;
  }

  private evaluate(dtSec: number, paused: boolean, eStop: boolean): SwarmEngineSnapshot {
    const requestedZones: Record<SwarmRobotId, string | null> = { R1: null, R2: null, R3: null, R4: null };
    const linkBundle: RobotPoseLinks[] = [];
    const evalMap = {} as Record<SwarmRobotId, ReturnType<typeof computeForwardKinematics>>;
    const targetDegMap = {} as Record<SwarmRobotId, Vec6>;
    const toolOnMap = {} as Record<SwarmRobotId, boolean>;

    for (const base of this.scenario.robots) {
      const interp = interpolateTrack(this.scenario.tracks[base.id], this.robotPhases[base.id]);
      const rawDeg = this.manualOverride[base.id] ?? interp.jointsDeg;
      const clampedRad = clampJoints(rawDeg.map(degToRad) as Vec6);
      const deg = jointsRadToDeg(clampedRad);
      const fk = computeForwardKinematics(clampedRad, TOOLS[base.toolId].tcpOffsetZ);

      evalMap[base.id] = fk;
      targetDegMap[base.id] = deg;
      toolOnMap[base.id] = !eStop && !paused && !this.manualOverride[base.id] && interp.toolOn;
      requestedZones[base.id] = this.manualOverride[base.id] ? null : interp.zoneId;

      // Smooth gripper openness
      const curG = this.gripSmooth[base.id];
      const nextG = curG + (interp.gripperOpenTarget - curG) * Math.min(1, dtSec * 8);
      this.gripSmooth[base.id] = nextG;

      const worldTcp = localToWorldMm(fk.tcpPosition, base.basePositionMm, base.baseYawRad);
      linkBundle.push({
        id: base.id,
        priority: base.priority,
        worldTcpMm: worldTcp,
        worldLinkPointsMm: [
          localToWorldMm(fk.origins[2], base.basePositionMm, base.baseYawRad),
          localToWorldMm(fk.origins[4], base.basePositionMm, base.baseYawRad),
          worldTcp,
        ],
      });
    }

    const distances = computeInterRobotDistances(linkBundle);
    const { zoneStates, nextOwners, yieldRobots } = evaluateSharedZones(
      this.scenario.sharedZones,
      linkBundle,
      requestedZones,
      this.zoneOwners,
    );
    this.zoneOwners = nextOwners;

    const robots = {} as Record<SwarmRobotId, SwarmRobotRuntime>;
    let anyInterlock = false;

    for (let idx = 0; idx < this.scenario.robots.length; idx++) {
      const base = this.scenario.robots[idx]!;
      const fk = evalMap[base.id];
      const deg = targetDegMap[base.id];
      const prevDeg = this.prevJointsDeg[base.id];
      const velDeg: Vec6 = [
        (deg[0] - prevDeg[0]) / dtSec,
        (deg[1] - prevDeg[1]) / dtSec,
        (deg[2] - prevDeg[2]) / dtSec,
        (deg[3] - prevDeg[3]) / dtSec,
        (deg[4] - prevDeg[4]) / dtSec,
        (deg[5] - prevDeg[5]) / dtSec,
      ];
      const rad = deg.map(degToRad) as Vec6;
      const worldTcp = linkBundle[idx]!.worldTcpMm;
      const tcpSpeed = eStop || paused ? 0 : Math.min(2500, vec3Dist(worldTcp, this.prevTcpMm[base.id]) / dtSec);

      const manip = computeManipulability(computeGeometricJacobian(fk));
      const torque = estimateJointTorques(fk, velDeg, [0, 0, 0, 0, 0, 0], 1.2);
      const nearLimitFlags: [boolean, boolean, boolean, boolean, boolean, boolean] = [
        false, false, false, false, false, false,
      ];
      for (let j = 0; j < 6; j++) {
        const cfg = JOINTS[j]!;
        const span = cfg.maxDeg - cfg.minDeg;
        const edgeDist = Math.min(Math.abs(deg[j]! - cfg.minDeg), Math.abs(cfg.maxDeg - deg[j]!));
        nearLimitFlags[j] = edgeDist < span * 0.08;
      }

      const yieldReason = yieldRobots.get(base.id) ?? null;
      let status: RobotSwarmStatus = 'RUNNING';
      if (eStop) status = 'E-STOP';
      else if (paused) status = 'PAUSED';
      else if (yieldReason) {
        status = 'INTERLOCK';
        anyInterlock = true;
      }

      const ownerZone = zoneStates.find((z) => z.owner === base.id)?.id ?? null;

      robots[base.id] = {
        id: base.id,
        label: base.label,
        role: base.role,
        basePositionMm: base.basePositionMm,
        baseYawRad: base.baseYawRad,
        toolId: base.toolId,
        accentHex: base.accentHex,
        status,
        jointsRad: rad,
        jointsDeg: deg,
        jointVelDegPerSec: eStop || paused ? [0, 0, 0, 0, 0, 0] : velDeg,
        worldTcpPosMm: worldTcp,
        worldTcpRpyDeg: {
          roll: fk.tcpRpyDeg.roll,
          pitch: fk.tcpRpyDeg.pitch,
          yaw: fk.tcpRpyDeg.yaw + (base.baseYawRad * 180) / Math.PI,
        },
        tcpSpeedMmPerSec: tcpSpeed,
        peakLoadPercent: Math.max(...torque.loadPercent),
        jointLoadPercent: torque.loadPercent,
        nearLimitFlags,
        nearSingularity: manip.nearSingularity || manip.isSingular,
        gripperOpenFactor: this.gripSmooth[base.id],
        toolOn: status === 'RUNNING' && toolOnMap[base.id],
        activeZoneId: ownerZone,
        interlockReason: yieldReason,
        localPhase: this.robotPhases[base.id],
        statusCode:
          eStop
            ? 'E-STOP'
            : status === 'INTERLOCK'
              ? 'LIMIT OSI'
              : manip.isSingular
                ? 'OSOBLIWOŚĆ'
                : 'OK',
      };

      this.prevJointsDeg[base.id] = deg;
      this.prevTcpMm[base.id] = worldTcp;
    }

    // Build dynamic workpieces for conveyor, rotary station, fixture, and pallet
    const workpieces: SwarmWorkpieceItem[] = [];
    let sensorTriggered = false;
    if (this.scenario.showConveyor) {
      for (let k = 0; k < 5; k++) {
        const u = (this.conveyorOffset + k / 5) % 1;
        const xMm = -1080 + u * 2160;
        if (Math.abs(xMm + 480) < 95) sensorTriggered = true;
        // Skip central cutout when rotary table occupies center
        if (this.scenario.showRotaryTable && Math.abs(xMm) < 165) continue;
        workpieces.push({
          id: `conv-${k}`,
          positionMm: [xMm, 0, 44],
          rotationZ: 0,
          location: 'conveyor',
          color: k % 2 === 0 ? '#94A3B8' : '#C27834',
          weldedProgress: u > 0.5 ? 1 : 0,
          sizeMm: [68, 56, 48],
        });
      }
    }
    if (this.scenario.showRotaryTable) {
      for (let k = 0; k < 2; k++) {
        const a = this.rotaryAngleRad + k * Math.PI;
        workpieces.push({
          id: `rot-${k}`,
          positionMm: [Math.cos(a) * 84, Math.sin(a) * 84, 58],
          rotationZ: a,
          location: 'rotary',
          color: '#CBD5E1',
          weldedProgress: 0.5,
          sizeMm: [66, 54, 46],
        });
      }
    }
    if (this.scenario.showPalletOut) {
      for (let ix = 0; ix < 2; ix++) {
        for (let iy = 0; iy < 2; iy++) {
          workpieces.push({
            id: `pal-${ix}-${iy}`,
            positionMm: [805 + ix * 96, -385 + iy * 88, 28],
            rotationZ: 0,
            location: 'pallet',
            color: '#9CA3AF',
            weldedProgress: 1,
            sizeMm: [66, 56, 48],
          });
        }
      }
    }

    const cellStatus: CellStatusCode = eStop
      ? 'E-STOP'
      : paused
        ? 'PAUSED'
        : anyInterlock
          ? 'INTERLOCK'
          : 'RUNNING';

    return {
      cycleTimeSec: this.cycleTimeSec,
      masterPhase: this.masterPhase,
      cellStatus,
      robots,
      sharedZones: zoneStates,
      distances,
      conveyorOffset: this.conveyorOffset,
      sensorTriggered,
      rotaryAngleRad: this.rotaryAngleRad,
      workpieces,
    };
  }
}
