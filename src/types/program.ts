import type { ObstacleBox, ToolId, Vec3, Vec6 } from '../kinematics';

export type StepType =
  | 'PTP'
  | 'LIN'
  | 'CIRC'
  | 'WAIT'
  | 'GRIPPER'
  | 'TOOL'
  | 'WAIT_SENSOR'
  | 'WAIT_DI'
  | 'SET_DO'
  | 'IF_GOTO'
  | 'LOOP'
  | 'ENDLOOP'
  | 'CALL';

export interface PoseDeg {
  x: number;
  y: number;
  z: number;
  roll: number;
  pitch: number;
  yaw: number;
}

export interface ProgramStep {
  id: string;
  type: StepType;
  label?: string;
  /** Target Cartesian TCP pose in world coordinates (mm / deg). */
  pose?: PoseDeg;
  /** Via-point for CIRC (MOVC) circular arc motion. */
  viaPose?: PoseDeg;
  /** Optional stored joint angles in degrees (for exact PTP repeatability / RRT / singularity demos). */
  jointsDeg?: Vec6;
  /** Optional external linear rail E1 target (mm, 0–1500). */
  e1Mm?: number;
  /** Optional external rotary positioner E2 target (deg). */
  e2Deg?: number;
  /** Corner blending zone radius (mm): 0 = FINE exact stop, 5–50 = smooth CNT corner. */
  zoneMm?: number;
  /** Step speed override (10–200 %). */
  speed?: number;
  /** Pause duration in ms (for WAIT). */
  waitMs?: number;
  /** Gripper / Vacuum command. */
  gripper?: 'open' | 'close';
  /** Welder / Laser / Plotter activation. */
  toolOn?: boolean;
  /** Digital I/O channel index (0..7). */
  ioIndex?: number;
  /** Digital I/O target value (0 or 1). */
  ioValue?: 0 | 1;
  /** 1-indexed destination step for IF_GOTO. */
  gotoStep?: number;
  /** Repetition count for LOOP. */
  loopCount?: number;
  /** Subroutine name for CALL. */
  subName?: string;
}

export type WorkpieceShape = 'cube' | 'cylinder' | 'plate' | 'custom';

export interface WorkpieceState {
  id: string;
  name: string;
  shape: WorkpieceShape;
  size: Vec3;
  position: Vec3;
  initialPosition: Vec3;
  rotationZ: number;
  initialRotationZ: number;
  color: string;
  attached: boolean;
  onConveyor?: boolean;
  onPositioner?: boolean;
  massKg?: number;
  customMeshId?: string;
}

export type ObstacleKind = 'wall' | 'post' | 'gate' | 'custom';

export interface SceneObstacle extends ObstacleBox {
  kind: ObstacleKind;
  initialMin: Vec3;
  initialMax: Vec3;
  customMeshId?: string;
}

export type RobotThemeId = 'orange' | 'white' | 'graphite';

export interface ConveyorState {
  enabled: boolean;
  running: boolean;
  speedMmPerSec: number;
  sensorTriggered: boolean;
  centerX: number;
  startY: number;
  sensorY: number;
  topZ: number;
  widthMm: number;
  spawnRemaining: number;
}

export interface PresetProgram {
  id: string;
  name: string;
  description: string;
  defaultTool: ToolId;
  showConveyor: boolean;
  showPallet: boolean;
  showWeldingPlate: boolean;
  showPlotterSheet: boolean;
  showObstacles: boolean;
  showLinearRail?: boolean;
  showPositioner?: boolean;
  conveyorSpawnRemaining?: number;
  steps: ProgramStep[];
  workpieces: Array<{
    id: string;
    name: string;
    shape: WorkpieceShape;
    size: Vec3;
    position: Vec3;
    color: string;
    onConveyor?: boolean;
    onPositioner?: boolean;
    massKg?: number;
  }>;
  obstacles: Array<{
    id: string;
    name: string;
    kind: ObstacleKind;
    min: Vec3;
    max: Vec3;
    enabled: boolean;
  }>;
}

export interface ExportedProgramFile {
  format: 'kinematyk-program-v1' | 'kr600-program-v3';
  name: string;
  toolId?: ToolId;
  steps: ProgramStep[];
}

export type ViewCameraPreset = 'orbit' | 'iso' | 'front' | 'side' | 'top' | 'tcp' | 'turntable';
export type PendantTab = 'jog' | 'program' | 'scene' | 'diagnostics';
export type JogMode = 'joints' | 'cartesian';
export type ProgramState = 'idle' | 'playing' | 'paused';
export type RobotStatusCode = 'OK' | 'LIMIT OSI' | 'OSOBLIWOŚĆ' | 'KOLIZJA' | 'E-STOP';

export interface SceneOverlaySettings {
  showAxes: boolean;
  showTrail: boolean;
  showProgramPath: boolean;
  showWorkspace: boolean;
  showGrid: boolean;
  showSafetyCage: boolean;
  showObstacles: boolean;
  showConveyor: boolean;
  showPallet: boolean;
  showWeldingPlate: boolean;
  showPlotterSheet: boolean;
  showLinearRail: boolean;
  showPositioner: boolean;
  showHeatmap: boolean;
  showPiP: boolean;
  showTelemetry: boolean;
}

export interface TrailSegment {
  type: 'PTP' | 'LIN' | 'CIRC';
  points: Vec3[];
}

export interface PlotterStroke {
  color: string;
  points: Vec3[];
}

export interface SelectedSceneObject {
  kind: 'workpiece' | 'obstacle';
  id: string;
}

export interface CycleStats {
  cycleCount: number;
  currentCycleElapsedSec: number;
  lastCycleTimeSec: number;
  totalTcpDistanceM: number;
  totalEnergyWh: number;
}

function fmt(n: number, decimals = 1): string {
  const v = Math.abs(n) < 0.005 ? 0 : n;
  return Number.isInteger(Number(v.toFixed(decimals)))
    ? String(Math.round(v))
    : v.toFixed(decimals).replace(/\.?0+$/, '');
}

export function stepsToText(steps: readonly ProgramStep[]): string {
  return steps
    .map((s) => {
      const zPart = s.zoneMm && s.zoneMm > 0 ? ` ZN=${Math.round(s.zoneMm)}` : '';
      const e1Part = s.e1Mm !== undefined ? ` E1=${fmt(s.e1Mm)}` : '';
      const e2Part = s.e2Deg !== undefined ? ` E2=${fmt(s.e2Deg)}` : '';
      if (s.type === 'GRIPPER') return s.gripper === 'close' ? 'GRIP CLOSE' : 'GRIP OPEN';
      if (s.type === 'TOOL') return s.toolOn ? 'TOOL ON' : 'TOOL OFF';
      if (s.type === 'WAIT_SENSOR') return 'WAIT_SENSOR';
      if (s.type === 'WAIT_DI') return `WAIT_DI DI${s.ioIndex ?? 0}=${s.ioValue ?? 1}`;
      if (s.type === 'SET_DO') return `SET_DO DO${s.ioIndex ?? 0}=${s.ioValue ?? 0}`;
      if (s.type === 'IF_GOTO') return `IF DI${s.ioIndex ?? 0}==${s.ioValue ?? 1} GOTO ${s.gotoStep ?? 1}`;
      if (s.type === 'LOOP') return `LOOP ${s.loopCount ?? 2}`;
      if (s.type === 'ENDLOOP') return 'ENDLOOP';
      if (s.type === 'CALL') return `CALL ${s.subName ?? 'SUB1'}`;
      if (s.type === 'WAIT') return `WAIT ${Math.round(s.waitMs ?? 300)}`;
      if (s.type === 'CIRC' && s.viaPose && s.pose) {
        return `MOVC VX=${fmt(s.viaPose.x)} VY=${fmt(s.viaPose.y)} VZ=${fmt(s.viaPose.z)} X=${fmt(s.pose.x)} Y=${fmt(s.pose.y)} Z=${fmt(s.pose.z)} R=${fmt(s.pose.roll)} P=${fmt(s.pose.pitch)} YAW=${fmt(s.pose.yaw)} V=${Math.round(s.speed ?? 50)}${zPart}${e1Part}${e2Part}`;
      }
      const cmd = s.type === 'LIN' ? 'MOVL' : 'MOVJ';
      const v = Math.round(s.speed ?? 60);
      if (s.jointsDeg && (!s.pose || s.type === 'PTP')) {
        return `${cmd} J1=${fmt(s.jointsDeg[0])} J2=${fmt(s.jointsDeg[1])} J3=${fmt(s.jointsDeg[2])} J4=${fmt(s.jointsDeg[3])} J5=${fmt(s.jointsDeg[4])} J6=${fmt(s.jointsDeg[5])} V=${v}${zPart}${e1Part}${e2Part}`;
      }
      if (s.pose) {
        return `${cmd} X=${fmt(s.pose.x)} Y=${fmt(s.pose.y)} Z=${fmt(s.pose.z)} R=${fmt(s.pose.roll)} P=${fmt(s.pose.pitch)} YAW=${fmt(s.pose.yaw)} V=${v}${zPart}${e1Part}${e2Part}`;
      }
      return `${cmd} V=${v}`;
    })
    .join('\n');
}

export interface ParseProgramResult {
  steps: ProgramStep[];
  errors: string[];
}

export function parseProgramText(text: string): ParseProgramResult {
  const lines = text.split(/\r?\n/);
  const steps: ProgramStep[] = [];
  const errors: string[] = [];
  const getParam = (tokens: Map<string, number>, key: string): number | undefined =>
    tokens.get(key.toUpperCase());

  lines.forEach((rawLine, idx) => {
    const lineNum = idx + 1;
    const stripped = rawLine.replace(/#.*$/, '').replace(/\/\/.*$/, '').trim();
    if (!stripped) return;
    const parts = stripped.split(/\s+/);
    const cmd = (parts[0] ?? '').toUpperCase();
    const id = `cmd-${lineNum}-${Date.now()}-${Math.floor(Math.random() * 999)}`;

    if (cmd === 'WAIT_SENSOR') {
      steps.push({ id, type: 'WAIT_SENSOR', label: 'Czekaj na czujnik' });
      return;
    }
    if (cmd === 'ENDLOOP') {
      steps.push({ id, type: 'ENDLOOP', label: 'Koniec pętli' });
      return;
    }
    if (cmd === 'LOOP') {
      const n = Math.max(1, Math.round(Number(parts[1]) || 2));
      steps.push({ id, type: 'LOOP', loopCount: n, label: `Pętla ×${n}` });
      return;
    }
    if (cmd === 'CALL') {
      const subName = parts[1] ?? 'SUB1';
      steps.push({ id, type: 'CALL', subName, label: `Wywołanie ${subName}` });
      return;
    }
    if (cmd === 'WAIT_DI' || cmd === 'SET_DO') {
      const m = /^D[IO](\d+)=([01])$/i.exec(parts[1] ?? '');
      if (!m) {
        errors.push(`Linia ${lineNum}: użyj np. ${cmd} ${cmd === 'WAIT_DI' ? 'DI0=1' : 'DO0=1'}.`);
        return;
      }
      const ioIndex = Math.min(7, Math.max(0, Number(m[1])));
      const ioValue = Number(m[2]) as 0 | 1;
      steps.push({ id, type: cmd, ioIndex, ioValue });
      return;
    }
    if (cmd === 'IF') {
      const m = /^DI(\d+)==([01])$/i.exec(parts[1] ?? '');
      if (!m || (parts[2] ?? '').toUpperCase() !== 'GOTO') {
        errors.push(`Linia ${lineNum}: użyj składni IF DIx==1 GOTO N.`);
        return;
      }
      const gotoStep = Math.max(1, Math.round(Number(parts[3]) || 1));
      steps.push({
        id,
        type: 'IF_GOTO',
        ioIndex: Math.min(7, Math.max(0, Number(m[1]))),
        ioValue: Number(m[2]) as 0 | 1,
        gotoStep,
      });
      return;
    }
    if (cmd === 'TOOL') {
      const arg = (parts[1] ?? '').toUpperCase();
      if (arg === 'ON' || arg === '1') steps.push({ id, type: 'TOOL', toolOn: true });
      else if (arg === 'OFF' || arg === '0') steps.push({ id, type: 'TOOL', toolOn: false });
      else errors.push(`Linia ${lineNum}: oczekiwano TOOL ON lub TOOL OFF.`);
      return;
    }
    if (cmd === 'GRIP' || cmd === 'GRIPPER') {
      const arg = (parts[1] ?? '').toUpperCase();
      if (arg === 'CLOSE' || arg === 'ZAMKNIJ') steps.push({ id, type: 'GRIPPER', gripper: 'close' });
      else if (arg === 'OPEN' || arg === 'OTWÓRZ' || arg === 'OTWORZ') steps.push({ id, type: 'GRIPPER', gripper: 'open' });
      else errors.push(`Linia ${lineNum}: nieznany stan chwytaka "${arg}".`);
      return;
    }
    if (cmd === 'WAIT') {
      const ms = Number(parts[1]);
      if (!Number.isFinite(ms) || ms < 0) {
        errors.push(`Linia ${lineNum}: niepoprawny czas WAIT.`);
        return;
      }
      steps.push({ id, type: 'WAIT', waitMs: Math.round(ms) });
      return;
    }
    if (cmd === 'MOVL' || cmd === 'MOVJ' || cmd === 'LIN' || cmd === 'PTP' || cmd === 'MOVC' || cmd === 'CIRC') {
      const kv = new Map<string, number>();
      let bad = false;
      for (let i = 1; i < parts.length; i++) {
        const tok = parts[i] ?? '';
        const eq = tok.indexOf('=');
        if (eq <= 0) {
          errors.push(`Linia ${lineNum}: oczekiwano PARAM=WARTOŚĆ zamiast "${tok}".`);
          bad = true;
          break;
        }
        const key = tok.slice(0, eq).toUpperCase();
        const val = Number(tok.slice(eq + 1).replace(',', '.'));
        if (!Number.isFinite(val)) {
          errors.push(`Linia ${lineNum}: nieprawidłowa liczba dla "${key}".`);
          bad = true;
          break;
        }
        kv.set(key, val);
      }
      if (bad) return;

      const speed = Math.min(200, Math.max(10, getParam(kv, 'V') ?? 60));
      const zoneMm = getParam(kv, 'ZN') ?? getParam(kv, 'ZONE');
      const e1Mm = getParam(kv, 'E1');
      const e2Deg = getParam(kv, 'E2');

      if (cmd === 'MOVC' || cmd === 'CIRC') {
        const vx = getParam(kv, 'VX'), vy = getParam(kv, 'VY'), vz = getParam(kv, 'VZ');
        const x = getParam(kv, 'X'), y = getParam(kv, 'Y'), z = getParam(kv, 'Z');
        if (vx === undefined || vy === undefined || vz === undefined || x === undefined || y === undefined || z === undefined) {
          errors.push(`Linia ${lineNum}: MOVC wymaga VX, VY, VZ, X, Y, Z.`);
          return;
        }
        const r = getParam(kv, 'R') ?? 180;
        const p = getParam(kv, 'P') ?? 0;
        const yaw = getParam(kv, 'YAW') ?? 0;
        steps.push({
          id,
          type: 'CIRC',
          viaPose: { x: vx, y: vy, z: vz, roll: r, pitch: p, yaw },
          pose: { x, y, z, roll: r, pitch: p, yaw },
          speed,
          zoneMm,
          e1Mm,
          e2Deg,
        });
        return;
      }

      const stepType: StepType = cmd === 'MOVL' || cmd === 'LIN' ? 'LIN' : 'PTP';
      if (kv.has('J1') || kv.has('J2') || kv.has('J3')) {
        steps.push({
          id,
          type: stepType,
          jointsDeg: [
            getParam(kv, 'J1') ?? 0,
            getParam(kv, 'J2') ?? 0,
            getParam(kv, 'J3') ?? 0,
            getParam(kv, 'J4') ?? 0,
            getParam(kv, 'J5') ?? 0,
            getParam(kv, 'J6') ?? 0,
          ],
          speed,
          zoneMm,
          e1Mm,
          e2Deg,
        });
        return;
      }
      const x = getParam(kv, 'X'), y = getParam(kv, 'Y'), z = getParam(kv, 'Z');
      if (x === undefined || y === undefined || z === undefined) {
        errors.push(`Linia ${lineNum}: brakuje X, Y lub Z.`);
        return;
      }
      steps.push({
        id,
        type: stepType,
        pose: {
          x, y, z,
          roll: getParam(kv, 'R') ?? getParam(kv, 'ROLL') ?? 180,
          pitch: getParam(kv, 'P') ?? getParam(kv, 'PITCH') ?? 0,
          yaw: getParam(kv, 'YAW') ?? getParam(kv, 'RZ') ?? 0,
        },
        speed,
        zoneMm,
        e1Mm,
        e2Deg,
      });
      return;
    }

    errors.push(`Linia ${lineNum}: nieznane polecenie "${cmd}".`);
  });

  return { steps, errors };
}
