import type { PoseDeg, RobotStatusCode } from './program';
import type { ToolId, Vec3, Vec6 } from '../kinematics';

export type SimulatorMode = 'swarm' | 'single';

export type SwarmRobotId = 'R1' | 'R2' | 'R3' | 'R4';

export type SwarmScenarioId =
  | 'pick-place-line'
  | 'dual-arm-welding'
  | 'swarm-choreo';

export type SwarmCameraPreset = 'orbit' | 'overview' | 'tcp' | 'follow-r1';

export type CellStatusCode = 'RUNNING' | 'INTERLOCK' | 'PAUSED' | 'E-STOP';

export type RobotSwarmStatus = 'RUNNING' | 'INTERLOCK' | 'WAITING' | 'COLLISION' | 'PAUSED' | 'E-STOP';

export type ZoneState = 'free' | 'occupied' | 'interlock';

export type CodeExportFormat = 'krl' | 'rapid' | 'urscript';

export type SwarmPanelTab = 'axes' | 'swarm' | 'code';

export interface RobotBasePlacement {
  id: SwarmRobotId;
  label: string;
  role: string;
  /** Base position in cell world space (meters? NO — millimeters to stay exact with DH kinematics!) */
  basePositionMm: Vec3;
  /** Base yaw rotation around world +Z (radians). */
  baseYawRad: number;
  toolId: ToolId;
  accentHex: string;
  priority: number;
  /** Optional home joint angles (deg) for this station. */
  homeJointsDeg: Vec6;
}

export interface SwarmWaypoint {
  /** Phase in normalized cycle [0, 1). */
  phase: number;
  label: string;
  /** Desired joint target (deg) OR Cartesian world target (mm/deg). */
  jointsDeg?: Vec6;
  worldPose?: PoseDeg;
  motion: 'PTP' | 'LIN';
  gripper?: 'open' | 'close';
  toolOn?: boolean;
  /** Shared zone id this waypoint enters/requires. */
  zoneId?: string;
}

export interface SharedZoneConfig {
  id: string;
  label: string;
  centerMm: Vec3;
  radiusMm: number;
  participants: readonly SwarmRobotId[];
}

export interface SharedZoneRuntime {
  id: string;
  label: string;
  centerMm: Vec3;
  radiusMm: number;
  state: ZoneState;
  owner: SwarmRobotId | null;
  waiting: SwarmRobotId[];
}

export interface InterRobotDistance {
  pair: [SwarmRobotId, SwarmRobotId];
  tcpDistMm: number;
  minArmDistMm: number;
  state: 'safe' | 'caution' | 'interlock';
}

export interface SwarmWorkpieceItem {
  id: string;
  /** Progress along conveyor or fixture slot. */
  positionMm: Vec3;
  rotationZ: number;
  /** 'conveyor' | 'rotary' | 'pallet' | 'held:R1' | 'held:R4' | 'fixture' */
  location: string;
  color: string;
  weldedProgress: number;
  sizeMm: Vec3;
}

export interface SwarmRobotRuntime {
  id: SwarmRobotId;
  label: string;
  role: string;
  basePositionMm: Vec3;
  baseYawRad: number;
  toolId: ToolId;
  accentHex: string;
  status: RobotSwarmStatus;
  /** Current robot-local joint angles (rad). */
  jointsRad: Vec6;
  /** Current robot-local joint angles (deg). */
  jointsDeg: Vec6;
  /** Previous frame joint velocity estimate (deg/s). */
  jointVelDegPerSec: Vec6;
  /** Current TCP position in cell world coords (mm). */
  worldTcpPosMm: Vec3;
  /** Current TCP RPY in deg (world approx). */
  worldTcpRpyDeg: { roll: number; pitch: number; yaw: number };
  /** Current TCP scalar speed (mm/s). */
  tcpSpeedMmPerSec: number;
  /** Peak joint load estimate (% of rated torque). */
  peakLoadPercent: number;
  /** Individual joint load percentages (0..125). */
  jointLoadPercent: Vec6;
  /** Flags for joints within 8% of limit. */
  nearLimitFlags: [boolean, boolean, boolean, boolean, boolean, boolean];
  /** True when Jacobian approaches wrist/arm singularity. */
  nearSingularity: boolean;
  /** Gripper openness 0 = closed, 1 = open. */
  gripperOpenFactor: number;
  /** Welding / process tool active flag. */
  toolOn: boolean;
  /** Active shared zone lock held by this robot, if any. */
  activeZoneId: string | null;
  /** Currently waiting on shared zone held by another robot. */
  interlockReason: string | null;
  /** Per-robot local cycle phase [0, 1). */
  localPhase: number;
  /** Single-arm status code equivalent for LED ring colors. */
  statusCode: RobotStatusCode;
}

export interface SwarmScenarioDefinition {
  id: SwarmScenarioId;
  name: string;
  shortName: string;
  description: string;
  cycleDurationSec: number;
  showConveyor: boolean;
  showRotaryTable: boolean;
  showWeldFixture: boolean;
  showPalletOut: boolean;
  robots: readonly RobotBasePlacement[];
  sharedZones: readonly SharedZoneConfig[];
  tracks: Record<SwarmRobotId, readonly SwarmWaypoint[]>;
}

export interface SwarmTelemetrySample {
  timeSec: number;
  tcpSpeeds: Record<SwarmRobotId, number>;
  peakLoads: Record<SwarmRobotId, number>;
}
