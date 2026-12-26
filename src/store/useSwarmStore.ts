import { create } from 'zustand';
import type {
  CellStatusCode,
  CodeExportFormat,
  SimulatorMode,
  SwarmCameraPreset,
  SwarmPanelTab,
  SwarmRobotId,
  SwarmScenarioId,
  SwarmTelemetrySample,
} from '../types/robotics';

export const swarmTelemetryBuffer: SwarmTelemetrySample[] = [];
let swarmClockSec = 0;

export function pushSwarmTelemetry(sample: Omit<SwarmTelemetrySample, 'timeSec'>, dtSec: number): void {
  swarmClockSec += Math.max(0.016, Math.min(dtSec, 0.1));
  swarmTelemetryBuffer.push({ ...sample, timeSec: swarmClockSec });
  if (swarmTelemetryBuffer.length > 180) swarmTelemetryBuffer.shift();
}

export function clearSwarmTelemetry(): void {
  swarmTelemetryBuffer.length = 0;
}

export interface SwarmStoreState {
  mode: SimulatorMode;
  scenarioId: SwarmScenarioId;
  activeRobotId: SwarmRobotId;
  panelTab: SwarmPanelTab;
  panelCollapsed: boolean;
  cameraPreset: SwarmCameraPreset;
  cameraSeq: number;

  playing: boolean;
  eStopActive: boolean;
  speedPercent: number;
  cellStatus: CellStatusCode;
  cycleTimeSec: number;
  fps: number;

  showCollisionZones: boolean;
  showTrajectoryPaths: boolean;
  showSafetyFence: boolean;

  codeFormat: CodeExportFormat;

  setMode: (mode: SimulatorMode) => void;
  setScenarioId: (id: SwarmScenarioId) => void;
  setActiveRobotId: (id: SwarmRobotId) => void;
  setPanelTab: (tab: SwarmPanelTab) => void;
  togglePanelCollapsed: () => void;
  requestSwarmCamera: (preset: SwarmCameraPreset) => void;

  setPlaying: (playing: boolean) => void;
  togglePlaying: () => void;
  triggerEStop: () => void;
  resetEStop: () => void;
  setSpeedPercent: (pct: number) => void;
  setRuntimeStats: (cellStatus: CellStatusCode, cycleTimeSec: number, fps: number) => void;

  toggleCollisionZones: () => void;
  toggleTrajectoryPaths: () => void;
  toggleSafetyFence: () => void;
  setCodeFormat: (fmt: CodeExportFormat) => void;
}

export const useSwarmStore = create<SwarmStoreState>((set) => ({
  mode: 'swarm',
  scenarioId: 'pick-place-line',
  activeRobotId: 'R1',
  panelTab: 'swarm',
  panelCollapsed: false,
  cameraPreset: 'overview',
  cameraSeq: 1,

  playing: true,
  eStopActive: false,
  speedPercent: 100,
  cellStatus: 'RUNNING',
  cycleTimeSec: 0,
  fps: 60,

  showCollisionZones: true,
  showTrajectoryPaths: true,
  showSafetyFence: true,

  codeFormat: 'krl',

  setMode: (mode) => set({ mode }),
  setScenarioId: (scenarioId) => {
    clearSwarmTelemetry();
    set({ scenarioId, eStopActive: false, playing: true, cellStatus: 'RUNNING' });
  },
  setActiveRobotId: (activeRobotId) => set({ activeRobotId }),
  setPanelTab: (panelTab) => set({ panelTab }),
  togglePanelCollapsed: () => set((s) => ({ panelCollapsed: !s.panelCollapsed })),
  requestSwarmCamera: (cameraPreset) =>
    set((s) => ({ cameraPreset, cameraSeq: s.cameraSeq + 1 })),

  setPlaying: (playing) =>
    set((s) => ({
      playing: s.eStopActive ? false : playing,
      cellStatus: s.eStopActive ? 'E-STOP' : playing ? 'RUNNING' : 'PAUSED',
    })),
  togglePlaying: () =>
    set((s) => {
      if (s.eStopActive) return s;
      const next = !s.playing;
      return { playing: next, cellStatus: next ? 'RUNNING' : 'PAUSED' };
    }),
  triggerEStop: () =>
    set({ eStopActive: true, playing: false, cellStatus: 'E-STOP' }),
  resetEStop: () =>
    set({ eStopActive: false, playing: true, cellStatus: 'RUNNING' }),
  setSpeedPercent: (speedPercent) => set({ speedPercent: Math.max(10, Math.min(200, speedPercent)) }),
  setRuntimeStats: (cellStatus, cycleTimeSec, fps) => set({ cellStatus, cycleTimeSec, fps }),

  toggleCollisionZones: () => set((s) => ({ showCollisionZones: !s.showCollisionZones })),
  toggleTrajectoryPaths: () => set((s) => ({ showTrajectoryPaths: !s.showTrajectoryPaths })),
  toggleSafetyFence: () => set((s) => ({ showSafetyFence: !s.showSafetyFence })),
  setCodeFormat: (codeFormat) => set({ codeFormat }),
}));
