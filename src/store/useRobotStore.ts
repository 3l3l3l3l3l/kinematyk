import { create } from 'zustand';
import {
  type CollisionReport,
  type FKResult,
  type IKStatus,
  type ManipulabilityInfo,
  type PostureBias,
  type ToolId,
  type TorqueEstimate,
  type Vec3,
  type Vec6,
  HOME_JOINTS_RAD,
  TOOLS,
  checkCollisions,
  clamp,
  clampJoints,
  computeForwardKinematics,
  computeGeometricJacobian,
  computeManipulability,
  degToRad,
  estimateJointTorques,
  getJointLimitFlags,
  jointsDegToRad,
  jointsRadToDeg,
  planRRTConnect,
  radToDeg,
  rpyToQuat,
  solveInverseKinematics,
  vec3Dist,
} from '../kinematics';
import { PRESET_PROGRAMS, getPresetById } from '../presets/programs';
import type {
  ConveyorState,
  CycleStats,
  JogMode,
  ObstacleKind,
  PendantTab,
  PlotterStroke,
  PoseDeg,
  ProgramState,
  ProgramStep,
  RobotStatusCode,
  RobotThemeId,
  SceneObstacle,
  SceneOverlaySettings,
  SelectedSceneObject,
  TrailSegment,
  ViewCameraPreset,
  WorkpieceShape,
  WorkpieceState,
} from '../types/program';

export interface TelemetrySample {
  timeSec: number;
  jointsDeg: Vec6;
  velDegPerSec: Vec6;
}

export const telemetryBuffer: TelemetrySample[] = [];
let telemetryClockSec = 0;

function pushTelemetry(jointsRad: Vec6, velDegPerSec: Vec6, dtSec: number): void {
  telemetryClockSec += Math.max(0.008, Math.min(dtSec, 0.1));
  telemetryBuffer.push({
    timeSec: telemetryClockSec,
    jointsDeg: jointsRadToDeg(jointsRad),
    velDegPerSec: [...velDegPerSec] as Vec6,
  });
  if (telemetryBuffer.length > 260) telemetryBuffer.shift();
}

export interface RobotStoreState {
  robotTheme: RobotThemeId;
  lightingMode: 'hall' | 'studio' | 'dark';
  graphicsQuality: 'high' | 'performance';
  activeToolId: ToolId;
  toolOn: boolean;
  plotterColor: string;
  payloadKg: number;
  posture: PostureBias;

  // External axes: E1 Linear Rail (0..1500 mm), E2 Rotary Positioner (deg)
  railE1Mm: number;
  positionerE2Deg: number;

  // Industrial Digital I/O & E-STOP
  di: [boolean, boolean, boolean, boolean, boolean, boolean, boolean, boolean];
  doOutputs: [boolean, boolean, boolean, boolean, boolean, boolean, boolean, boolean];
  eStopActive: boolean;
  eStopReason: string | null;

  // Kinematics, dynamics & live pose (fk.tcpPosition is WORLD coordinate including E1 rail!)
  jointsRad: Vec6;
  jointVelDegPerSec: Vec6;
  fk: FKResult;
  manipulability: ManipulabilityInfo;
  torque: TorqueEstimate;
  jointLimitsHit: [boolean, boolean, boolean, boolean, boolean, boolean];
  lastIKStatus: IKStatus;
  lastIKPosErrorMm: number;
  lastIKRotErrorDeg: number;

  // Target & interactive state
  targetPose: PoseDeg;
  gizmoDragging: boolean;
  hoveredStepIndex: number | null;
  selectedObject: SelectedSceneObject | null;
  rrtExploredPoints: Vec3[];
  rrtStatus: string | null;

  // Gripper / Vacuum
  gripperTarget: 'open' | 'close';
  gripperOpenFactor: number;

  // Scene entities
  workpieces: WorkpieceState[];
  obstacles: SceneObstacle[];
  conveyor: ConveyorState;
  collision: CollisionReport;
  statusCode: RobotStatusCode;

  // Process artifacts & cycle analytics
  weldBeads: Vec3[];
  plotterStrokes: PlotterStroke[];
  cycleStats: CycleStats;

  // Program state
  activePresetId: string;
  programName: string;
  steps: ProgramStep[];
  activeStepIndex: number;
  programState: ProgramState;
  stepProgress: number;
  speedPercent: number;
  programError: string | null;
  stepForwardRequest: number;
  trailSegments: TrailSegment[];

  // Gamepad / Input
  gamepadConnected: boolean;
  gamepadName: string;

  // UI
  activeTab: PendantTab;
  jogMode: JogMode;
  overlays: SceneOverlaySettings;
  cameraRequest: { preset: ViewCameraPreset; seq: number } | null;

  // Actions
  setRobotTheme: (theme: RobotThemeId) => void;
  setLightingMode: (mode: 'hall' | 'studio' | 'dark') => void;
  setGraphicsQuality: (quality: 'high' | 'performance') => void;
  setActiveTool: (toolId: ToolId) => void;
  setToolOn: (on: boolean) => void;
  setPlotterColor: (color: string) => void;
  setPayloadKg: (kg: number) => void;
  setPosture: (patch: Partial<PostureBias>) => void;
  setRailE1Mm: (mm: number) => void;
  setPositionerE2Deg: (deg: number) => void;

  // I/O & Safety
  setDI: (index: number, value: boolean) => void;
  setDO: (index: number, value: boolean) => void;
  triggerEStop: (reason?: string) => void;
  resetSafety: () => void;

  // Motion
  setJointsRad: (joints: Vec6, options?: { syncTarget?: boolean; trailType?: 'PTP' | 'LIN' | 'CIRC'; dtSec?: number; e1Mm?: number; e2Deg?: number }) => void;
  setJointDeg: (index: number, deg: number) => void;
  nudgeJointDeg: (index: number, deltaDeg: number) => void;
  applyCartesianTarget: (pose: PoseDeg, options?: { allowRestarts?: boolean; fromGizmo?: boolean; trailType?: 'PTP' | 'LIN' | 'CIRC'; dtSec?: number }) => IKStatus;
  setGizmoDragging: (dragging: boolean) => void;
  setHoveredStepIndex: (index: number | null) => void;
  setSelectedObject: (obj: SelectedSceneObject | null) => void;
  setGripper: (state: 'open' | 'close', immediate?: boolean) => void;
  setGripperOpenFactor: (factor: number) => void;
  setGamepadStatus: (connected: boolean, name?: string) => void;
  recordCycleComplete: () => void;
  tickCycleTimer: (dtSec: number) => void;

  // RRT Planner
  planRRTInsert: (fromStepIdx: number, toStepIdx: number) => void;
  clearRRTPreview: () => void;

  // Scene & Conveyor
  setConveyorRunning: (running: boolean) => void;
  setConveyorSpeed: (speedMmPerSec: number) => void;
  stepConveyor: (dtSec: number) => void;
  addWorkpiece: (shape: WorkpieceShape) => void;
  addObstacle: (kind: ObstacleKind) => void;
  addCustomImportedObject: (name: string, role: 'workpiece' | 'obstacle', size: Vec3, customMeshId: string) => void;
  updateWorkpieceTransform: (id: string, position: Vec3, rotationZ?: number) => void;
  updateObstaclePosition: (id: string, center: Vec3) => void;
  removeSelectedObject: () => void;
  resetSceneObjects: () => void;
  appendWeldBead: (pos: Vec3) => void;
  appendPlotterPoint: (pos: Vec3, startNew?: boolean) => void;
  clearProcessMarks: () => void;

  // Program
  loadPreset: (presetId: string) => void;
  setProgramState: (state: ProgramState) => void;
  setActiveStepIndex: (index: number) => void;
  setStepProgress: (progress: number) => void;
  setSpeedPercent: (speed: number) => void;
  setProgramError: (err: string | null) => void;
  requestStepForward: () => void;
  stopAndResetHome: () => void;
  clearTrail: () => void;
  appendTrailPoint: (type: 'PTP' | 'LIN' | 'CIRC', point: Vec3) => void;

  // Step CRUD
  addCurrentPointStep: (type?: 'PTP' | 'LIN' | 'CIRC') => void;
  addSpecialStep: (type: ProgramStep['type'], arg?: 'open' | 'close' | boolean) => void;
  updateStep: (id: string, patch: Partial<ProgramStep>) => void;
  removeStep: (id: string) => void;
  moveStep: (id: string, direction: 'up' | 'down') => void;
  replaceSteps: (steps: ProgramStep[], name?: string) => void;

  // UI
  setActiveTab: (tab: PendantTab) => void;
  setJogMode: (mode: JogMode) => void;
  toggleOverlay: (key: keyof SceneOverlaySettings) => void;
  setObstacleEnabled: (enabled: boolean) => void;
  requestCamera: (preset: ViewCameraPreset) => void;
}

function addRailOffsetToFK(fkLocal: FKResult, railOffsetY: number): FKResult {
  if (Math.abs(railOffsetY) < 1e-6) return fkLocal;
  const shiftFrame = (m: FKResult['tcpMatrix']): FKResult['tcpMatrix'] => [
    m[0], m[1], m[2], m[3],
    m[4], m[5], m[6], m[7] + railOffsetY,
    m[8], m[9], m[10], m[11],
    m[12], m[13], m[14], m[15],
  ];
  const shiftPt = (p: Vec3): Vec3 => [p[0], p[1] + railOffsetY, p[2]];
  return {
    ...fkLocal,
    frames: [
      shiftFrame(fkLocal.frames[0]),
      shiftFrame(fkLocal.frames[1]),
      shiftFrame(fkLocal.frames[2]),
      shiftFrame(fkLocal.frames[3]),
      shiftFrame(fkLocal.frames[4]),
      shiftFrame(fkLocal.frames[5]),
      shiftFrame(fkLocal.frames[6]),
      shiftFrame(fkLocal.frames[7]),
    ],
    origins: [
      shiftPt(fkLocal.origins[0]),
      shiftPt(fkLocal.origins[1]),
      shiftPt(fkLocal.origins[2]),
      shiftPt(fkLocal.origins[3]),
      shiftPt(fkLocal.origins[4]),
      shiftPt(fkLocal.origins[5]),
      shiftPt(fkLocal.origins[6]),
      shiftPt(fkLocal.origins[7]),
    ],
    tcpMatrix: shiftFrame(fkLocal.tcpMatrix),
    tcpPosition: shiftPt(fkLocal.tcpPosition),
  };
}

function fkToPoseDeg(fk: FKResult): PoseDeg {
  return {
    x: fk.tcpPosition[0],
    y: fk.tcpPosition[1],
    z: fk.tcpPosition[2],
    roll: fk.tcpRpyDeg.roll,
    pitch: fk.tcpRpyDeg.pitch,
    yaw: fk.tcpRpyDeg.yaw,
  };
}

function getSupportSurfaceZ(x: number, y: number, overlays: SceneOverlaySettings, conveyor: ConveyorState): number {
  if (overlays.showPositioner && Math.hypot(x - 380, y - 580) <= 105) return 38;
  if (
    overlays.showConveyor &&
    x >= conveyor.centerX - conveyor.widthMm / 2 - 15 &&
    x <= conveyor.centerX + conveyor.widthMm / 2 + 15 &&
    y >= conveyor.startY - 30 &&
    y <= conveyor.sensorY + 40
  ) {
    return conveyor.topZ;
  }
  if (overlays.showPallet && x >= 275 && x <= 505 && y >= 75 && y <= 305) return 12;
  if (overlays.showWeldingPlate && x >= 300 && x <= 520 && y >= -170 && y <= 170) return 20;
  if (overlays.showPlotterSheet && x >= 290 && x <= 530 && y >= -170 && y <= 170) return 8;
  return 0;
}

function evaluateState(
  jointsRad: Vec6,
  toolId: ToolId,
  obstacles: readonly SceneObstacle[],
  showObstacles: boolean,
  railOffsetY: number,
  payloadKg: number,
  velDegPerSec: Vec6,
  accDegPerSec2: Vec6,
  eStopActive: boolean,
) {
  const tool = TOOLS[toolId];
  const clamped = clampJoints(jointsRad);
  const fkLocal = computeForwardKinematics(clamped, tool.tcpOffsetZ);
  const manip = computeManipulability(computeGeometricJacobian(fkLocal));
  const hitFlags = getJointLimitFlags(clamped, 0.5);
  const torque = estimateJointTorques(fkLocal, velDegPerSec, accDegPerSec2, payloadKg);

  // Transform world obstacles into robot-local frame for rail-exact collision check
  const localObstacles = showObstacles
    ? obstacles.map((o) => ({
        ...o,
        min: [o.min[0], o.min[1] - railOffsetY, o.min[2]] as Vec3,
        max: [o.max[0], o.max[1] - railOffsetY, o.max[2]] as Vec3,
      }))
    : [];
  const collision = checkCollisions(fkLocal, localObstacles, -1.0, tool.tipExtraZ, tool.collisionRadiusMm);

  let statusCode: RobotStatusCode = 'OK';
  if (eStopActive) statusCode = 'E-STOP';
  else if (collision.hasCollision) statusCode = 'KOLIZJA';
  else if (manip.nearSingularity || manip.isSingular) statusCode = 'OSOBLIWOŚĆ';
  else if (hitFlags.some(Boolean)) statusCode = 'LIMIT OSI';

  return {
    jointsRad: clamped,
    fk: addRailOffsetToFK(fkLocal, railOffsetY),
    manipulability: manip,
    torque,
    jointLimitsHit: hitFlags,
    collision,
    statusCode,
  };
}

function appendPointToSegments(segments: TrailSegment[], type: 'PTP' | 'LIN' | 'CIRC', point: Vec3): TrailSegment[] {
  const last = segments[segments.length - 1];
  if (last && last.type === type) {
    const lastPt = last.points[last.points.length - 1];
    if (lastPt && vec3Dist(lastPt, point) < 2.0) return segments;
    const pts = last.points.length >= 260 ? [...last.points.slice(1), [...point] as Vec3] : [...last.points, [...point] as Vec3];
    return [...segments.slice(0, -1), { type, points: pts }];
  }
  const startPoints: Vec3[] = last && last.points.length > 0 ? [last.points[last.points.length - 1]!, [...point] as Vec3] : [[...point] as Vec3];
  const next = [...segments, { type, points: startPoints }];
  return next.length > 140 ? next.slice(next.length - 140) : next;
}

function instantiatePresetEntities(presetId: string) {
  const preset = getPresetById(presetId);
  const workpieces: WorkpieceState[] = preset.workpieces.map((w) => ({
    id: w.id,
    name: w.name,
    shape: w.shape,
    size: [...w.size] as Vec3,
    position: [...w.position] as Vec3,
    initialPosition: [...w.position] as Vec3,
    rotationZ: 0,
    initialRotationZ: 0,
    color: w.color,
    attached: false,
    onConveyor: w.onConveyor,
    onPositioner: w.onPositioner,
    massKg: w.massKg ?? 0.8,
  }));
  const obstacles: SceneObstacle[] = preset.obstacles.map((o) => ({
    ...o,
    min: [...o.min] as Vec3,
    max: [...o.max] as Vec3,
    initialMin: [...o.min] as Vec3,
    initialMax: [...o.max] as Vec3,
  }));
  const conveyor: ConveyorState = {
    enabled: preset.showConveyor,
    running: preset.showConveyor,
    speedMmPerSec: 115,
    sensorTriggered: false,
    centerX: 330,
    startY: -520,
    sensorY: -170,
    topZ: 18,
    widthMm: 120,
    spawnRemaining: preset.conveyorSpawnRemaining ?? 0,
  };
  return { preset, workpieces, obstacles, conveyor };
}

const initBundle = instantiatePresetEntities(PRESET_PROGRAMS[0]!.id);
const initEval = evaluateState(
  HOME_JOINTS_RAD,
  initBundle.preset.defaultTool,
  initBundle.obstacles,
  initBundle.preset.showObstacles,
  0,
  1.0,
  [0, 0, 0, 0, 0, 0],
  [0, 0, 0, 0, 0, 0],
  false,
);
let addedObjCounter = 1;

export const useRobotStore = create<RobotStoreState>((set, get) => ({
  robotTheme: 'orange',
  lightingMode: 'hall',
  graphicsQuality: 'high',
  activeToolId: initBundle.preset.defaultTool,
  toolOn: false,
  plotterColor: '#2563EB',
  payloadKg: 1.0,
  posture: { elbow: 'auto', wrist: 'auto' },

  railE1Mm: 0,
  positionerE2Deg: 0,

  di: [false, false, false, false, false, false, false, false],
  doOutputs: [initBundle.preset.showConveyor, false, true, false, false, false, false, false],
  eStopActive: false,
  eStopReason: null,

  jointsRad: initEval.jointsRad,
  jointVelDegPerSec: [0, 0, 0, 0, 0, 0],
  fk: initEval.fk,
  manipulability: initEval.manipulability,
  torque: initEval.torque,
  jointLimitsHit: initEval.jointLimitsHit,
  lastIKStatus: 'reached',
  lastIKPosErrorMm: 0,
  lastIKRotErrorDeg: 0,

  targetPose: fkToPoseDeg(initEval.fk),
  gizmoDragging: false,
  hoveredStepIndex: null,
  selectedObject: null,
  rrtExploredPoints: [],
  rrtStatus: null,

  gripperTarget: 'open',
  gripperOpenFactor: 1,

  workpieces: initBundle.workpieces,
  obstacles: initBundle.obstacles,
  conveyor: initBundle.conveyor,
  collision: initEval.collision,
  statusCode: initEval.statusCode,

  weldBeads: [],
  plotterStrokes: [],
  cycleStats: {
    cycleCount: 0,
    currentCycleElapsedSec: 0,
    lastCycleTimeSec: 0,
    totalTcpDistanceM: 0,
    totalEnergyWh: 0,
  },

  activePresetId: initBundle.preset.id,
  programName: initBundle.preset.name,
  steps: initBundle.preset.steps.map((s) => ({
    ...s,
    pose: s.pose ? { ...s.pose } : undefined,
    viaPose: s.viaPose ? { ...s.viaPose } : undefined,
    jointsDeg: s.jointsDeg ? ([...s.jointsDeg] as Vec6) : undefined,
  })),
  activeStepIndex: 0,
  programState: 'idle',
  stepProgress: 0,
  speedPercent: 100,
  programError: null,
  stepForwardRequest: 0,
  trailSegments: [],

  gamepadConnected: false,
  gamepadName: '',

  activeTab: 'jog',
  jogMode: 'joints',
  overlays: {
    showAxes: true,
    showTrail: true,
    showProgramPath: true,
    showWorkspace: false,
    showGrid: true,
    showSafetyCage: false,
    showObstacles: initBundle.preset.showObstacles,
    showConveyor: initBundle.preset.showConveyor,
    showPallet: initBundle.preset.showPallet,
    showWeldingPlate: initBundle.preset.showWeldingPlate,
    showPlotterSheet: initBundle.preset.showPlotterSheet,
    showLinearRail: Boolean(initBundle.preset.showLinearRail),
    showPositioner: Boolean(initBundle.preset.showPositioner),
    showHeatmap: false,
    showPiP: false,
    showTelemetry: false,
  },
  cameraRequest: null,

  setRobotTheme: (robotTheme) => set({ robotTheme }),
  setLightingMode: (lightingMode) => set({ lightingMode }),
  setGraphicsQuality: (graphicsQuality) => set({ graphicsQuality }),

  setActiveTool: (toolId) => {
    const s = get();
    const railY = s.overlays.showLinearRail ? s.railE1Mm : 0;
    const ev = evaluateState(s.jointsRad, toolId, s.obstacles, s.overlays.showObstacles, railY, s.payloadKg, s.jointVelDegPerSec, [0, 0, 0, 0, 0, 0], s.eStopActive);
    set({ ...ev, activeToolId: toolId, toolOn: false, targetPose: fkToPoseDeg(ev.fk) });
  },

  setToolOn: (toolOn) => {
    const s = get();
    const doOutputs = [...s.doOutputs] as RobotStoreState['doOutputs'];
    doOutputs[1] = toolOn;
    if (toolOn && !s.toolOn && s.activeToolId === 'plotter') {
      const [x, y, z] = s.fk.tcpPosition;
      set({
        toolOn: true,
        doOutputs,
        plotterStrokes: [...s.plotterStrokes, { color: s.plotterColor, points: [[x, y, Math.max(8.5, z)]] }],
      });
      return;
    }
    set({ toolOn, doOutputs });
  },

  setPlotterColor: (plotterColor) => set({ plotterColor }),

  setPayloadKg: (kg) => {
    const s = get();
    const payloadKg = clamp(kg, 0, 10);
    const railY = s.overlays.showLinearRail ? s.railE1Mm : 0;
    const ev = evaluateState(s.jointsRad, s.activeToolId, s.obstacles, s.overlays.showObstacles, railY, payloadKg, s.jointVelDegPerSec, [0, 0, 0, 0, 0, 0], s.eStopActive);
    set({ ...ev, payloadKg });
  },

  setPosture: (patch) => set((s) => ({ posture: { ...s.posture, ...patch } })),

  setRailE1Mm: (mm) => {
    const s = get();
    const railE1Mm = clamp(mm, 0, 1500);
    const railY = s.overlays.showLinearRail ? railE1Mm : 0;
    const ev = evaluateState(s.jointsRad, s.activeToolId, s.obstacles, s.overlays.showObstacles, railY, s.payloadKg, s.jointVelDegPerSec, [0, 0, 0, 0, 0, 0], s.eStopActive);
    set({ ...ev, railE1Mm, targetPose: fkToPoseDeg(ev.fk) });
  },

  setPositionerE2Deg: (deg) => {
    const s = get();
    const prevRad = degToRad(s.positionerE2Deg);
    const nextRad = degToRad(deg);
    const dRad = nextRad - prevRad;
    const cx = 380, cy = 580;

    // Rotate any workpiece seated on the rotary positioner platter synchronously
    const workpieces = s.workpieces.map((w) => {
      if (!w.attached && (w.onPositioner || Math.hypot(w.position[0] - cx, w.position[1] - cy) <= 105)) {
        const dx = w.position[0] - cx;
        const dy = w.position[1] - cy;
        const c = Math.cos(dRad), sn = Math.sin(dRad);
        return {
          ...w,
          position: [cx + dx * c - dy * sn, cy + dx * sn + dy * c, w.position[2]] as Vec3,
          rotationZ: w.rotationZ + dRad,
        };
      }
      return w;
    });
    set({ positionerE2Deg: deg, workpieces });
  },

  setDI: (index, value) => {
    const s = get();
    const di = [...s.di] as RobotStoreState['di'];
    di[index] = value;
    // DI1 = Safety light curtain breach -> latch E-STOP immediately
    if (index === 1 && value) {
      set({ di });
      s.triggerEStop('Naruszenie kurtyny bezpieczeństwa (DI1)');
      return;
    }
    set({ di });
  },

  setDO: (index, value) => {
    const s = get();
    const doOutputs = [...s.doOutputs] as RobotStoreState['doOutputs'];
    doOutputs[index] = value;
    if (index === 0) {
      set({ doOutputs, conveyor: { ...s.conveyor, running: value } });
    } else if (index === 1) {
      s.setToolOn(value);
      set({ doOutputs });
    } else {
      set({ doOutputs });
    }
  },

  triggerEStop: (reason = 'Przycisk E-STOP aktywowany przez operatora') => {
    const s = get();
    set({
      eStopActive: true,
      eStopReason: reason,
      programState: 'paused',
      toolOn: false,
      statusCode: 'E-STOP',
      conveyor: { ...s.conveyor, running: false },
      doOutputs: [false, false, false, false, s.doOutputs[4], s.doOutputs[5], s.doOutputs[6], s.doOutputs[7]],
    });
  },

  resetSafety: () => {
    const s = get();
    const di = [...s.di] as RobotStoreState['di'];
    di[1] = false;
    const railY = s.overlays.showLinearRail ? s.railE1Mm : 0;
    const ev = evaluateState(s.jointsRad, s.activeToolId, s.obstacles, s.overlays.showObstacles, railY, s.payloadKg, [0, 0, 0, 0, 0, 0], [0, 0, 0, 0, 0, 0], false);
    set({
      ...ev,
      di,
      eStopActive: false,
      eStopReason: null,
      programError: null,
    });
  },

  setJointsRad: (joints, options) => {
    const s = get();
    if (s.eStopActive) return;
    const dt = options?.dtSec ?? 1 / 60;
    const railE1Mm = options?.e1Mm !== undefined ? clamp(options.e1Mm, 0, 1500) : s.railE1Mm;
    const railY = s.overlays.showLinearRail ? railE1Mm : 0;
    const prevDeg = jointsRadToDeg(s.jointsRad);
    const nextClamped = clampJoints(joints);
    const nextDeg = jointsRadToDeg(nextClamped);
    const vel: Vec6 = nextDeg.map((d, i) => (d - prevDeg[i]!) / dt) as Vec6;
    const acc: Vec6 = vel.map((v, i) => (v - s.jointVelDegPerSec[i]!) / dt) as Vec6;

    const attachedMass = s.workpieces.reduce((sum, w) => sum + (w.attached ? (w.massKg ?? 0.8) : 0), 0);
    const ev = evaluateState(nextClamped, s.activeToolId, s.obstacles, s.overlays.showObstacles, railY, s.payloadKg + attachedMass, vel, acc, false);
    pushTelemetry(ev.jointsRad, vel, dt);

    const stepDistM = vec3Dist(s.fk.tcpPosition, ev.fk.tcpPosition) * 0.001;
    const energyStepWh = (ev.torque.powerWatts * dt) / 3600;

    // Move attached workpiece with TCP
    const workpieces = s.workpieces.some((w) => w.attached)
      ? s.workpieces.map((w) => {
          if (!w.attached) return w;
          const off = s.activeToolId === 'vacuum' ? w.size[2] / 2 : 0;
          const zAx = [ev.fk.tcpMatrix[2], ev.fk.tcpMatrix[6], ev.fk.tcpMatrix[10]] as Vec3;
          return {
            ...w,
            position: [
              ev.fk.tcpPosition[0] + zAx[0] * off,
              ev.fk.tcpPosition[1] + zAx[1] * off,
              ev.fk.tcpPosition[2] + zAx[2] * off,
            ] as Vec3,
          };
        })
      : s.workpieces;

    let trailSegments = s.trailSegments;
    if (options?.trailType) {
      trailSegments = appendPointToSegments(trailSegments, options.trailType, ev.fk.tcpPosition);
    }

    if (options?.e2Deg !== undefined && options.e2Deg !== s.positionerE2Deg) {
      s.setPositionerE2Deg(options.e2Deg);
    }

    set({
      ...ev,
      railE1Mm,
      jointVelDegPerSec: vel,
      workpieces,
      trailSegments,
      cycleStats: {
        ...s.cycleStats,
        totalTcpDistanceM: s.cycleStats.totalTcpDistanceM + stepDistM,
        totalEnergyWh: s.cycleStats.totalEnergyWh + energyStepWh,
      },
      targetPose: options?.syncTarget === false ? s.targetPose : fkToPoseDeg(ev.fk),
      lastIKStatus: 'reached',
      lastIKPosErrorMm: 0,
      lastIKRotErrorDeg: 0,
    });
  },

  setJointDeg: (index, deg) => {
    const s = get();
    const next: Vec6 = [...s.jointsRad] as Vec6;
    next[index] = degToRad(deg);
    s.setJointsRad(next, { syncTarget: true });
  },

  nudgeJointDeg: (index, deltaDeg) => {
    const s = get();
    s.setJointDeg(index, (jointsRadToDeg(s.jointsRad)[index] ?? 0) + deltaDeg);
  },

  applyCartesianTarget: (pose, options) => {
    const s = get();
    if (s.eStopActive) return 'out_of_reach';
    const tool = TOOLS[s.activeToolId];
    const dt = options?.dtSec ?? 1 / 60;
    const railY = s.overlays.showLinearRail ? s.railE1Mm : 0;
    const prevDeg = jointsRadToDeg(s.jointsRad);
    const targetQuat = rpyToQuat({ roll: degToRad(pose.roll), pitch: degToRad(pose.pitch), yaw: degToRad(pose.yaw) });

    const ik = solveInverseKinematics([pose.x, pose.y - railY, pose.z], targetQuat, s.jointsRad, {
      allowRestarts: options?.allowRestarts ?? false,
      maxIterations: options?.fromGizmo ? 65 : 150,
      damping: options?.fromGizmo ? 18 : 14,
      maxStepRad: options?.fromGizmo ? 0.22 : 0.3,
      toolOffsetZ: tool.tcpOffsetZ,
      posture: s.posture,
    });

    const nextDeg = jointsRadToDeg(ik.joints);
    const vel: Vec6 = nextDeg.map((d, i) => (d - prevDeg[i]!) / dt) as Vec6;
    const acc: Vec6 = vel.map((v, i) => (v - s.jointVelDegPerSec[i]!) / dt) as Vec6;
    const attachedMass = s.workpieces.reduce((sum, w) => sum + (w.attached ? (w.massKg ?? 0.8) : 0), 0);
    const ev = evaluateState(ik.joints, s.activeToolId, s.obstacles, s.overlays.showObstacles, railY, s.payloadKg + attachedMass, vel, acc, false);
    pushTelemetry(ev.jointsRad, vel, dt);

    const stepDistM = vec3Dist(s.fk.tcpPosition, ev.fk.tcpPosition) * 0.001;
    const energyStepWh = (ev.torque.powerWatts * dt) / 3600;

    const workpieces = s.workpieces.some((w) => w.attached)
      ? s.workpieces.map((w) => {
          if (!w.attached) return w;
          const off = s.activeToolId === 'vacuum' ? w.size[2] / 2 : 0;
          const zAx = [ev.fk.tcpMatrix[2], ev.fk.tcpMatrix[6], ev.fk.tcpMatrix[10]] as Vec3;
          return { ...w, position: [ev.fk.tcpPosition[0] + zAx[0] * off, ev.fk.tcpPosition[1] + zAx[1] * off, ev.fk.tcpPosition[2] + zAx[2] * off] as Vec3 };
        })
      : s.workpieces;

    let trailSegments = s.trailSegments;
    if (options?.trailType) trailSegments = appendPointToSegments(trailSegments, options.trailType, ev.fk.tcpPosition);

    let statusCode = ev.statusCode;
    if (statusCode === 'OK' && (ik.status === 'joint_limit' || ik.status === 'out_of_reach')) statusCode = 'LIMIT OSI';

    set({
      ...ev,
      jointVelDegPerSec: vel,
      statusCode,
      workpieces,
      trailSegments,
      cycleStats: {
        ...s.cycleStats,
        totalTcpDistanceM: s.cycleStats.totalTcpDistanceM + stepDistM,
        totalEnergyWh: s.cycleStats.totalEnergyWh + energyStepWh,
      },
      targetPose: options?.fromGizmo ? pose : ik.status === 'reached' ? pose : fkToPoseDeg(ev.fk),
      lastIKStatus: ik.status,
      lastIKPosErrorMm: ik.posErrorMm,
      lastIKRotErrorDeg: ik.rotErrorDeg,
    });
    return ik.status;
  },

  setGizmoDragging: (gizmoDragging) => set({ gizmoDragging }),
  setHoveredStepIndex: (hoveredStepIndex) => set({ hoveredStepIndex }),
  setSelectedObject: (selectedObject) => set({ selectedObject }),

  setGripper: (gripperState, immediate = false) => {
    const s = get();
    const openFactor = immediate ? (gripperState === 'open' ? 1 : 0) : s.gripperOpenFactor;
    const tcp = s.fk.tcpPosition;
    let workpieces = s.workpieces;
    let conveyor = s.conveyor;
    const di = [...s.di] as RobotStoreState['di'];

    if (gripperState === 'close') {
      let bestId: string | null = null;
      let bestDist = s.activeToolId === 'vacuum' ? 48 : 56;
      for (const w of workpieces) {
        if (w.attached) continue;
        const targetPt: Vec3 = s.activeToolId === 'vacuum' ? [w.position[0], w.position[1], w.position[2] + w.size[2] / 2] : w.position;
        const d = vec3Dist(targetPt, tcp);
        if (d < bestDist) { bestDist = d; bestId = w.id; }
      }
      if (bestId) {
        let liftedConv = false;
        workpieces = workpieces.map((w) => {
          if (w.id !== bestId) return w;
          if (w.onConveyor) liftedConv = true;
          return { ...w, attached: true, onConveyor: false, onPositioner: false };
        });
        if (liftedConv) {
          conveyor = { ...conveyor, sensorTriggered: false };
          di[0] = false;
        }
      }
    } else {
      workpieces = workpieces.map((w) => {
        if (!w.attached) return w;
        const surfaceZ = getSupportSurfaceZ(tcp[0], tcp[1], s.overlays, s.conveyor);
        const onPos = s.overlays.showPositioner && Math.hypot(tcp[0] - 380, tcp[1] - 580) <= 105;
        return { ...w, attached: false, onPositioner: onPos, position: [tcp[0], tcp[1], surfaceZ + w.size[2] / 2] as Vec3 };
      });
    }
    set({ gripperTarget: gripperState, gripperOpenFactor: openFactor, workpieces, conveyor, di });
  },

  setGripperOpenFactor: (factor) => set({ gripperOpenFactor: clamp(factor, 0, 1) }),

  setGamepadStatus: (connected, name = '') => {
    const s = get();
    if (s.gamepadConnected !== connected || s.gamepadName !== name) set({ gamepadConnected: connected, gamepadName: name });
  },

  recordCycleComplete: () =>
    set((s) => ({
      cycleStats: {
        ...s.cycleStats,
        cycleCount: s.cycleStats.cycleCount + 1,
        lastCycleTimeSec: s.cycleStats.currentCycleElapsedSec,
        currentCycleElapsedSec: 0,
      },
    })),

  tickCycleTimer: (dtSec) =>
    set((s) => ({
      cycleStats: {
        ...s.cycleStats,
        currentCycleElapsedSec: s.cycleStats.currentCycleElapsedSec + dtSec,
      },
    })),

  planRRTInsert: (fromIdx, toIdx) => {
    const s = get();
    const fromStep = s.steps[fromIdx];
    const toStep = s.steps[toIdx];
    if (!fromStep || !toStep) {
      set({ rrtStatus: 'Wybierz poprawne kroki programu (start i cel).' });
      return;
    }
    const tool = TOOLS[s.activeToolId];
    const railY = s.overlays.showLinearRail ? s.railE1Mm : 0;
    const startRes = resolveStepJoints(fromStep, s.jointsRad, s.activeToolId, railY, s.posture);
    const goalRes = resolveStepJoints(toStep, startRes.joints, s.activeToolId, railY, s.posture);

    const res = planRRTConnect(startRes.joints, goalRes.joints, s.overlays.showObstacles ? s.obstacles : [], {
      toolOffsetZ: tool.tcpOffsetZ,
      tipExtraZ: tool.tipExtraZ,
      toolRadiusMm: tool.collisionRadiusMm,
      railOffsetY: railY,
      maxIterations: 1100,
    });

    if (!res.success) {
      set({ rrtStatus: res.reason ?? 'RRT-Connect nie znalazł ścieżki.', rrtExploredPoints: res.exploredTcpPoints });
      return;
    }

    // Convert intermediate C-space waypoints into PTP steps inserted between fromIdx and toIdx
    const intermediate = res.path.slice(1, -1);
    const newSteps: ProgramStep[] = intermediate.map((q, k) => {
      const fk = addRailOffsetToFK(computeForwardKinematics(q, tool.tcpOffsetZ), railY);
      const degs = jointsRadToDeg(q);
      return {
        id: `rrt-${Date.now()}-${k}`,
        type: 'PTP',
        label: `RRT omijanie #${k + 1}`,
        pose: {
          x: Number(fk.tcpPosition[0].toFixed(1)),
          y: Number(fk.tcpPosition[1].toFixed(1)),
          z: Number(fk.tcpPosition[2].toFixed(1)),
          roll: Number(fk.tcpRpyDeg.roll.toFixed(1)),
          pitch: Number(fk.tcpRpyDeg.pitch.toFixed(1)),
          yaw: Number(fk.tcpRpyDeg.yaw.toFixed(1)),
        },
        jointsDeg: degs.map((d) => Number(d.toFixed(1))) as Vec6,
        zoneMm: 15,
        speed: 75,
        e1Mm: s.overlays.showLinearRail ? s.railE1Mm : undefined,
      };
    });

    const insertPos = Math.min(fromIdx, toIdx) + 1;
    const nextSteps = [...s.steps.slice(0, insertPos), ...newSteps, ...s.steps.slice(insertPos)];
    set({
      steps: nextSteps,
      rrtExploredPoints: res.exploredTcpPoints,
      rrtStatus: `OK: ${newSteps.length} pkt. pośrednich (${res.nodesExplored} węzłów, ${res.shortcutCount} skrótów).`,
      programError: null,
    });
  },

  clearRRTPreview: () => set({ rrtExploredPoints: [], rrtStatus: null }),

  setConveyorRunning: (running) =>
    set((s) => {
      const doOutputs = [...s.doOutputs] as RobotStoreState['doOutputs'];
      doOutputs[0] = running;
      return { doOutputs, conveyor: { ...s.conveyor, running } };
    }),

  setConveyorSpeed: (speedMmPerSec) =>
    set((s) => ({ conveyor: { ...s.conveyor, speedMmPerSec: clamp(speedMmPerSec, 20, 260) } })),

  stepConveyor: (dtSec) => {
    const s = get();
    const conv = s.conveyor;
    if (!s.overlays.showConveyor || !conv.enabled || !conv.running || s.eStopActive) return;

    const atSensor = s.workpieces.some(
      (w) => w.onConveyor && !w.attached && Math.abs(w.position[1] - conv.sensorY) < 8 && Math.abs(w.position[0] - conv.centerX) < conv.widthMm / 2,
    );
    if (atSensor) {
      if (!conv.sensorTriggered) {
        const di = [...s.di] as RobotStoreState['di'];
        di[0] = true;
        set({ conveyor: { ...conv, sensorTriggered: true }, di });
      }
      return;
    }

    let sensorTriggered = false;
    let changed = false;
    const updated = s.workpieces.map((w) => {
      if (!w.onConveyor || w.attached) return w;
      if (w.position[1] < conv.sensorY) {
        changed = true;
        const nextY = Math.min(conv.sensorY, w.position[1] + conv.speedMmPerSec * dtSec);
        if (nextY >= conv.sensorY - 0.5) sensorTriggered = true;
        return { ...w, position: [w.position[0], nextY, conv.topZ + w.size[2] / 2] as Vec3 };
      }
      return w;
    });

    let spawnRemaining = conv.spawnRemaining;
    const anyOnBelt = updated.some((w) => w.onConveyor && !w.attached);
    if (!anyOnBelt && spawnRemaining > 0) {
      const palette = ['#D97706', '#0F766E', '#475569', '#2563EB'];
      const idx = 5 - spawnRemaining;
      updated.push({
        id: `conv-wp-auto-${Date.now()}-${idx}`,
        name: `Kostka #${idx}`,
        shape: 'cube',
        size: [50, 50, 50],
        position: [conv.centerX, conv.startY + 35, conv.topZ + 25],
        initialPosition: [conv.centerX, conv.startY + 35, conv.topZ + 25],
        rotationZ: 0,
        initialRotationZ: 0,
        color: palette[(4 - spawnRemaining) % palette.length]!,
        attached: false,
        onConveyor: true,
        massKg: 0.8,
      });
      spawnRemaining -= 1;
      changed = true;
    }

    if (changed || sensorTriggered !== conv.sensorTriggered || spawnRemaining !== conv.spawnRemaining) {
      const di = [...s.di] as RobotStoreState['di'];
      di[0] = sensorTriggered;
      set({ workpieces: updated, conveyor: { ...conv, sensorTriggered, spawnRemaining }, di });
    }
  },

  addWorkpiece: (shape) => {
    const id = `wp-user-${addedObjCounter++}`;
    const size: Vec3 = shape === 'cube' ? [50, 50, 50] : shape === 'cylinder' ? [44, 44, 54] : [86, 86, 18];
    const color = shape === 'cube' ? '#D97706' : shape === 'cylinder' ? '#475569' : '#0F766E';
    const x = 250 + ((addedObjCounter * 37) % 180);
    const y = -80 + ((addedObjCounter * 53) % 160);
    set((s) => ({
      workpieces: [...s.workpieces, { id, name: `Detal ${addedObjCounter}`, shape, size, position: [x, y, size[2] / 2], initialPosition: [x, y, size[2] / 2], rotationZ: 0, initialRotationZ: 0, color, attached: false, massKg: 0.9 }],
      selectedObject: { kind: 'workpiece', id },
    }));
  },

  addObstacle: (kind) => {
    const id = `obs-user-${addedObjCounter++}`;
    const min: Vec3 = kind === 'post' ? [350, -20, 0] : kind === 'gate' ? [352, -85, 120] : [340, -45, 0];
    const max: Vec3 = kind === 'post' ? [390, 20, 210] : kind === 'gate' ? [388, 85, 155] : [400, 45, 165];
    const name = kind === 'post' ? `Słupek ${addedObjCounter}` : kind === 'gate' ? `Belka ${addedObjCounter}` : `Ściana ${addedObjCounter}`;
    set((s) => {
      const obstacles: SceneObstacle[] = [...s.obstacles, { id, name, kind, min, max, initialMin: [...min] as Vec3, initialMax: [...max] as Vec3, enabled: true }];
      const railY = s.overlays.showLinearRail ? s.railE1Mm : 0;
      const ev = evaluateState(s.jointsRad, s.activeToolId, obstacles, true, railY, s.payloadKg, s.jointVelDegPerSec, [0, 0, 0, 0, 0, 0], s.eStopActive);
      return { obstacles, selectedObject: { kind: 'obstacle', id }, overlays: { ...s.overlays, showObstacles: true }, collision: ev.collision, statusCode: ev.statusCode };
    });
  },

  addCustomImportedObject: (name, role, size, customMeshId) => {
    const id = `custom-${addedObjCounter++}`;
    const cx = 380, cy = 0;
    if (role === 'workpiece') {
      set((s) => ({
        workpieces: [
          ...s.workpieces,
          { id, name, shape: 'custom', size, position: [cx, cy, size[2] / 2], initialPosition: [cx, cy, size[2] / 2], rotationZ: 0, initialRotationZ: 0, color: '#64748B', attached: false, massKg: 1.5, customMeshId },
        ],
        selectedObject: { kind: 'workpiece', id },
      }));
    } else {
      const min: Vec3 = [cx - size[0] / 2, cy - size[1] / 2, 0];
      const max: Vec3 = [cx + size[0] / 2, cy + size[1] / 2, size[2]];
      set((s) => {
        const obstacles: SceneObstacle[] = [...s.obstacles, { id, name, kind: 'custom', min, max, initialMin: [...min] as Vec3, initialMax: [...max] as Vec3, enabled: true, customMeshId }];
        const railY = s.overlays.showLinearRail ? s.railE1Mm : 0;
        const ev = evaluateState(s.jointsRad, s.activeToolId, obstacles, true, railY, s.payloadKg, s.jointVelDegPerSec, [0, 0, 0, 0, 0, 0], s.eStopActive);
        return { obstacles, selectedObject: { kind: 'obstacle', id }, overlays: { ...s.overlays, showObstacles: true }, collision: ev.collision, statusCode: ev.statusCode };
      });
    }
  },

  updateWorkpieceTransform: (id, position, rotationZ) =>
    set((s) => ({
      workpieces: s.workpieces.map((w) =>
        w.id === id ? { ...w, position: [position[0], position[1], Math.max(w.size[2] / 2, position[2])], rotationZ: rotationZ ?? w.rotationZ, onConveyor: false } : w,
      ),
    })),

  updateObstaclePosition: (id, center) =>
    set((s) => {
      const obstacles = s.obstacles.map((o) => {
        if (o.id !== id) return o;
        const hx = (o.max[0] - o.min[0]) / 2, hy = (o.max[1] - o.min[1]) / 2, hz = (o.max[2] - o.min[2]) / 2;
        const cz = Math.max(hz, center[2]);
        return { ...o, min: [center[0] - hx, center[1] - hy, cz - hz] as Vec3, max: [center[0] + hx, center[1] + hy, cz + hz] as Vec3 };
      });
      const railY = s.overlays.showLinearRail ? s.railE1Mm : 0;
      const ev = evaluateState(s.jointsRad, s.activeToolId, obstacles, s.overlays.showObstacles, railY, s.payloadKg, s.jointVelDegPerSec, [0, 0, 0, 0, 0, 0], s.eStopActive);
      return { obstacles, collision: ev.collision, statusCode: ev.statusCode };
    }),

  removeSelectedObject: () => {
    const sel = get().selectedObject;
    if (!sel) return;
    set((s) => {
      if (sel.kind === 'workpiece') return { workpieces: s.workpieces.filter((w) => w.id !== sel.id), selectedObject: null };
      const obstacles = s.obstacles.filter((o) => o.id !== sel.id);
      const railY = s.overlays.showLinearRail ? s.railE1Mm : 0;
      const ev = evaluateState(s.jointsRad, s.activeToolId, obstacles, s.overlays.showObstacles, railY, s.payloadKg, s.jointVelDegPerSec, [0, 0, 0, 0, 0, 0], s.eStopActive);
      return { obstacles, selectedObject: null, collision: ev.collision, statusCode: ev.statusCode };
    });
  },

  resetSceneObjects: () => {
    const s = get();
    const fresh = instantiatePresetEntities(s.activePresetId);
    const railY = s.overlays.showLinearRail ? 0 : 0;
    const ev = evaluateState(s.jointsRad, s.activeToolId, fresh.obstacles, s.overlays.showObstacles, railY, s.payloadKg, [0, 0, 0, 0, 0, 0], [0, 0, 0, 0, 0, 0], false);
    set({ ...ev, railE1Mm: 0, positionerE2Deg: 0, workpieces: fresh.workpieces, obstacles: fresh.obstacles, conveyor: fresh.conveyor, selectedObject: null, weldBeads: [], plotterStrokes: [], rrtExploredPoints: [], rrtStatus: null, eStopActive: false, eStopReason: null });
  },

  appendWeldBead: (pos) => {
    const beads = get().weldBeads;
    const last = beads[beads.length - 1];
    if (last && vec3Dist(last, pos) < 4.5) return;
    set({ weldBeads: beads.length >= 900 ? [...beads.slice(1), [...pos] as Vec3] : [...beads, [...pos] as Vec3] });
  },

  appendPlotterPoint: (pos, startNew = false) => {
    const s = get();
    const pt: Vec3 = [pos[0], pos[1], Math.max(8.5, pos[2])];
    if (startNew || s.plotterStrokes.length === 0) {
      set({ plotterStrokes: [...s.plotterStrokes, { color: s.plotterColor, points: [pt] }] });
      return;
    }
    const lastStroke = s.plotterStrokes[s.plotterStrokes.length - 1]!;
    const lastPt = lastStroke.points[lastStroke.points.length - 1];
    if (lastPt && vec3Dist(lastPt, pt) < 2.5) return;
    const updatedStroke: PlotterStroke = { color: lastStroke.color, points: [...lastStroke.points, pt] };
    set({ plotterStrokes: [...s.plotterStrokes.slice(0, -1), updatedStroke] });
  },

  clearProcessMarks: () => set({ weldBeads: [], plotterStrokes: [] }),

  loadPreset: (presetId) => {
    const { preset, workpieces, obstacles, conveyor } = instantiatePresetEntities(presetId);
    const ev = evaluateState(HOME_JOINTS_RAD, preset.defaultTool, obstacles, preset.showObstacles, 0, 1.0, [0, 0, 0, 0, 0, 0], [0, 0, 0, 0, 0, 0], false);
    set((prev) => ({
      ...ev,
      activeToolId: preset.defaultTool,
      toolOn: false,
      railE1Mm: 0,
      positionerE2Deg: 0,
      eStopActive: false,
      eStopReason: null,
      di: [false, false, false, false, false, false, false, false],
      doOutputs: [preset.showConveyor, false, true, false, false, false, false, false],
      targetPose: fkToPoseDeg(ev.fk),
      activePresetId: preset.id,
      programName: preset.name,
      steps: preset.steps.map((s) => ({
        ...s,
        pose: s.pose ? { ...s.pose } : undefined,
        viaPose: s.viaPose ? { ...s.viaPose } : undefined,
        jointsDeg: s.jointsDeg ? ([...s.jointsDeg] as Vec6) : undefined,
      })),
      activeStepIndex: 0,
      programState: 'idle',
      stepProgress: 0,
      programError: null,
      gripperTarget: 'open',
      gripperOpenFactor: 1,
      selectedObject: null,
      hoveredStepIndex: null,
      rrtExploredPoints: [],
      rrtStatus: null,
      workpieces,
      obstacles,
      conveyor,
      weldBeads: [],
      plotterStrokes: [],
      trailSegments: [],
      cycleStats: { cycleCount: 0, currentCycleElapsedSec: 0, lastCycleTimeSec: 0, totalTcpDistanceM: 0, totalEnergyWh: 0 },
      overlays: {
        ...prev.overlays,
        showObstacles: preset.showObstacles,
        showConveyor: preset.showConveyor,
        showPallet: preset.showPallet,
        showWeldingPlate: preset.showWeldingPlate,
        showPlotterSheet: preset.showPlotterSheet,
        showLinearRail: Boolean(preset.showLinearRail),
        showPositioner: Boolean(preset.showPositioner),
      },
      lastIKStatus: 'reached',
      lastIKPosErrorMm: 0,
      lastIKRotErrorDeg: 0,
    }));
  },

  setProgramState: (programState) => {
    const s = get();
    if (s.eStopActive && programState === 'playing') return;
    set({ programState });
  },
  setActiveStepIndex: (activeStepIndex) => set({ activeStepIndex }),
  setStepProgress: (stepProgress) => set({ stepProgress }),
  setSpeedPercent: (speed) => set({ speedPercent: clamp(speed, 10, 200) }),
  setProgramError: (programError) => set({ programError }),
  requestStepForward: () => {
    if (get().eStopActive) return;
    set((s) => ({ stepForwardRequest: s.stepForwardRequest + 1 }));
  },

  stopAndResetHome: () => {
    const s = get();
    const fresh = instantiatePresetEntities(s.activePresetId);
    const ev = evaluateState(HOME_JOINTS_RAD, s.activeToolId, fresh.obstacles, s.overlays.showObstacles, 0, s.payloadKg, [0, 0, 0, 0, 0, 0], [0, 0, 0, 0, 0, 0], false);
    set({
      ...ev,
      toolOn: false,
      railE1Mm: 0,
      positionerE2Deg: 0,
      eStopActive: false,
      eStopReason: null,
      targetPose: fkToPoseDeg(ev.fk),
      programState: 'idle',
      activeStepIndex: 0,
      stepProgress: 0,
      programError: null,
      gripperTarget: 'open',
      gripperOpenFactor: 1,
      workpieces: fresh.workpieces,
      obstacles: fresh.obstacles,
      conveyor: fresh.conveyor,
      selectedObject: null,
      rrtExploredPoints: [],
      rrtStatus: null,
      trailSegments: [],
      weldBeads: [],
      plotterStrokes: [],
      lastIKStatus: 'reached',
      lastIKPosErrorMm: 0,
      lastIKRotErrorDeg: 0,
    });
  },

  clearTrail: () => set({ trailSegments: [] }),
  appendTrailPoint: (type, point) => set((s) => ({ trailSegments: appendPointToSegments(s.trailSegments, type, point) })),

  addCurrentPointStep: (type = 'LIN') => {
    const s = get();
    const pose = fkToPoseDeg(s.fk);
    const jDeg = jointsRadToDeg(s.jointsRad);
    const curPose = {
      x: Number(pose.x.toFixed(1)),
      y: Number(pose.y.toFixed(1)),
      z: Number(pose.z.toFixed(1)),
      roll: Number(pose.roll.toFixed(1)),
      pitch: Number(pose.pitch.toFixed(1)),
      yaw: Number(pose.yaw.toFixed(1)),
    };
    const step: ProgramStep = {
      id: `pt-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
      type,
      label: `Punkt ${s.steps.length + 1}`,
      pose: curPose,
      viaPose: type === 'CIRC' ? { ...curPose, x: curPose.x + 60, z: curPose.z + 60 } : undefined,
      jointsDeg: type === 'PTP' ? (jDeg.map((v) => Number(v.toFixed(1))) as Vec6) : undefined,
      e1Mm: s.overlays.showLinearRail ? Number(s.railE1Mm.toFixed(1)) : undefined,
      e2Deg: s.overlays.showPositioner ? Number(s.positionerE2Deg.toFixed(1)) : undefined,
      zoneMm: 0,
      speed: type === 'LIN' ? 50 : 85,
    };
    set({ steps: [...s.steps, step], programError: null });
  },

  addSpecialStep: (type, arg) => {
    const id = `sp-${Date.now()}-${Math.floor(Math.random() * 999)}`;
    let step: ProgramStep;
    if (type === 'WAIT') step = { id, type: 'WAIT', label: 'Pauza', waitMs: 400 };
    else if (type === 'WAIT_SENSOR') step = { id, type: 'WAIT_SENSOR', label: 'Czekaj na czujnik DI0' };
    else if (type === 'WAIT_DI') step = { id, type: 'WAIT_DI', label: 'Czekaj DI0=1', ioIndex: 0, ioValue: 1 };
    else if (type === 'SET_DO') step = { id, type: 'SET_DO', label: 'Ustaw DO0=1', ioIndex: 0, ioValue: 1 };
    else if (type === 'IF_GOTO') step = { id, type: 'IF_GOTO', label: 'Warunek DI0', ioIndex: 0, ioValue: 1, gotoStep: 1 };
    else if (type === 'LOOP') step = { id, type: 'LOOP', label: 'Pętla ×2', loopCount: 2 };
    else if (type === 'ENDLOOP') step = { id, type: 'ENDLOOP', label: 'Koniec pętli' };
    else if (type === 'CALL') step = { id, type: 'CALL', label: 'Podprogram', subName: 'SUB1' };
    else if (type === 'TOOL') {
      const on = arg === true;
      step = { id, type: 'TOOL', label: on ? 'TOOL ON' : 'TOOL OFF', toolOn: on };
    } else {
      const grip = arg === 'open' ? 'open' : 'close';
      step = { id, type: 'GRIPPER', label: grip === 'close' ? 'Zamknij' : 'Otwórz', gripper: grip };
    }
    set((s) => ({ steps: [...s.steps, step], programError: null }));
  },

  updateStep: (id, patch) =>
    set((s) => ({
      programError: null,
      steps: s.steps.map((step) => {
        if (step.id !== id) return step;
        const merged = { ...step, ...patch };
        if (patch.pose && step.type === 'PTP' && !patch.jointsDeg) merged.jointsDeg = undefined;
        if (patch.type === 'CIRC' && !merged.viaPose) {
          const base = merged.pose ?? fkToPoseDeg(s.fk);
          merged.viaPose = { x: base.x + 50, y: base.y, z: base.z + 60, roll: base.roll, pitch: base.pitch, yaw: base.yaw };
        }
        return merged;
      }),
    })),

  removeStep: (id) =>
    set((s) => {
      const next = s.steps.filter((st) => st.id !== id);
      return { steps: next, activeStepIndex: Math.min(s.activeStepIndex, Math.max(0, next.length - 1)), programState: next.length === 0 ? 'idle' : s.programState };
    }),

  moveStep: (id, direction) =>
    set((s) => {
      const idx = s.steps.findIndex((st) => st.id === id);
      if (idx < 0) return s;
      const targetIdx = direction === 'up' ? idx - 1 : idx + 1;
      if (targetIdx < 0 || targetIdx >= s.steps.length) return s;
      const copy = [...s.steps];
      const temp = copy[idx]!;
      copy[idx] = copy[targetIdx]!;
      copy[targetIdx] = temp;
      return { steps: copy };
    }),

  replaceSteps: (steps, name) =>
    set((s) => ({ steps, programName: name ?? s.programName, activeStepIndex: 0, programState: 'idle', stepProgress: 0, programError: null, trailSegments: [] })),

  setActiveTab: (activeTab) => set({ activeTab }),
  setJogMode: (jogMode) => set({ jogMode }),

  toggleOverlay: (key) =>
    set((s) => {
      const nextOverlays = { ...s.overlays, [key]: !s.overlays[key] };
      if (key === 'showObstacles' || key === 'showLinearRail') {
        const railY = nextOverlays.showLinearRail ? s.railE1Mm : 0;
        const ev = evaluateState(s.jointsRad, s.activeToolId, s.obstacles, nextOverlays.showObstacles, railY, s.payloadKg, s.jointVelDegPerSec, [0, 0, 0, 0, 0, 0], s.eStopActive);
        return { ...ev, overlays: nextOverlays, targetPose: fkToPoseDeg(ev.fk) };
      }
      return { overlays: nextOverlays };
    }),

  setObstacleEnabled: (enabled) =>
    set((s) => {
      const nextOverlays = { ...s.overlays, showObstacles: enabled };
      const railY = s.overlays.showLinearRail ? s.railE1Mm : 0;
      const ev = evaluateState(s.jointsRad, s.activeToolId, s.obstacles, enabled, railY, s.payloadKg, s.jointVelDegPerSec, [0, 0, 0, 0, 0, 0], s.eStopActive);
      return { ...ev, overlays: nextOverlays };
    }),

  requestCamera: (preset) => set((s) => ({ cameraRequest: { preset, seq: (s.cameraRequest?.seq ?? 0) + 1 } })),
}));

/** Resolves a program step into target robot-local joints using active tool offset, E1 rail & posture bias. */
export function resolveStepJoints(
  step: ProgramStep,
  seedJoints: Vec6,
  toolId: ToolId,
  railOffsetY = 0,
  posture?: PostureBias,
): { joints: Vec6; status: IKStatus } {
  const toolOffsetZ = TOOLS[toolId].tcpOffsetZ;
  if (step.type === 'PTP' && step.jointsDeg) {
    return { joints: clampJoints(jointsDegToRad(step.jointsDeg)), status: 'reached' };
  }
  if (step.pose) {
    const q = rpyToQuat({ roll: degToRad(step.pose.roll), pitch: degToRad(step.pose.pitch), yaw: degToRad(step.pose.yaw) });
    const targetE1 = step.e1Mm !== undefined ? step.e1Mm : railOffsetY;
    const ik = solveInverseKinematics([step.pose.x, step.pose.y - targetE1, step.pose.z], q, seedJoints, {
      allowRestarts: true,
      maxIterations: 150,
      toolOffsetZ,
      posture,
    });
    return { joints: ik.joints, status: ik.status };
  }
  return { joints: seedJoints, status: 'reached' };
}

export { radToDeg };
