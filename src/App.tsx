import { useEffect, useRef, useState } from 'react';
import { RobotSceneController, type GizmoMode } from './scene/RobotScene';
import { SwarmCellSceneController } from './scene/SwarmCellScene';
import type { SwarmEngineSnapshot } from './engine/swarmEngine';
import { TopBar } from './components/TopBar';
import { SwarmTopBar } from './components/SwarmTopBar';
import { SwarmInspectorPanel } from './components/SwarmInspectorPanel';
import { TeachPendant } from './components/TeachPendant';
import { StatusBar } from './components/StatusBar';
import { TelemetryPanel } from './components/TelemetryPanel';
import { PostProcessorModal } from './components/PostProcessorModal';
import { useRobotStore } from './store/useRobotStore';
import { useSwarmStore } from './store/useSwarmStore';
import type { ViewCameraPreset } from './types/program';
import type { SwarmCameraPreset, SwarmRobotId } from './types/robotics';

const SINGLE_CAM_BUTTONS: Array<{ id: ViewCameraPreset; label: string }> = [
  { id: 'iso', label: 'Izometria' },
  { id: 'front', label: 'Przód' },
  { id: 'top', label: 'Góra' },
  { id: 'tcp', label: 'TCP Cam' },
  { id: 'turntable', label: 'Turntable' },
];

const SWARM_CAM_BUTTONS: Array<{ id: SwarmCameraPreset; label: string }> = [
  { id: 'orbit', label: 'Orbit (Free)' },
  { id: 'overview', label: 'Overview Cell' },
  { id: 'tcp', label: 'Close-up TCP' },
  { id: 'follow-r1', label: 'Follow R1' },
];

function SwarmCellView() {
  const viewportRef = useRef<HTMLDivElement | null>(null);
  const controllerRef = useRef<SwarmCellSceneController | null>(null);
  const lastEscTimeRef = useRef(0);
  const [snapshot, setSnapshot] = useState<SwarmEngineSnapshot | null>(null);

  const cameraPreset = useSwarmStore((s) => s.cameraPreset);
  const panelCollapsed = useSwarmStore((s) => s.panelCollapsed);
  const fps = useSwarmStore((s) => s.fps);
  const cycleTimeSec = useSwarmStore((s) => s.cycleTimeSec);
  const activeRobotId = useSwarmStore((s) => s.activeRobotId);
  const requestSwarmCamera = useSwarmStore((s) => s.requestSwarmCamera);
  const triggerEStop = useSwarmStore((s) => s.triggerEStop);

  useEffect(() => {
    const el = viewportRef.current;
    if (!el) return;
    const ctrl = new SwarmCellSceneController(el, setSnapshot);
    controllerRef.current = ctrl;
    return () => {
      ctrl.dispose();
      controllerRef.current = null;
    };
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        const now = performance.now();
        if (now - lastEscTimeRef.current < 450) {
          triggerEStop();
          lastEscTimeRef.current = 0;
        } else {
          lastEscTimeRef.current = now;
        }
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [triggerEStop]);

  const handleManualJoint = (id: SwarmRobotId, idx: number, deg: number) => {
    controllerRef.current?.setManualJointDeg(id, idx, deg);
  };

  const handleReset = () => {
    useSwarmStore.getState().resetEStop();
    controllerRef.current?.resetCycle();
  };

  const activeRobot = snapshot?.robots[activeRobotId];

  return (
    <div className="w-screen h-screen flex flex-col bg-[#12151A] text-[#E6EBF2] overflow-hidden">
      <SwarmTopBar onResetCycle={handleReset} />

      <main className="flex-1 flex min-h-0 overflow-hidden">
        <section className="flex-1 relative min-w-0 min-h-0 bg-[#1F242C] overflow-hidden">
          <div ref={viewportRef} className="w-full h-full" />

          {/* Cinematic camera presets */}
          <div className="absolute top-2.5 left-2.5 flex items-center gap-2 pointer-events-auto">
            <div className="flex border border-[#262C36] bg-[#12151A]/90 backdrop-blur-[2px]">
              {SWARM_CAM_BUTTONS.map((cam, idx) => (
                <button
                  key={cam.id}
                  type="button"
                  onClick={() => requestSwarmCamera(cam.id)}
                  className={`h-[26px] px-2.5 text-[10.5px] font-mono cursor-pointer transition-colors ${
                    idx < SWARM_CAM_BUTTONS.length - 1 ? 'border-r border-[#262C36]' : ''
                  } ${
                    cameraPreset === cam.id
                      ? 'bg-[#E85D04] text-white font-semibold'
                      : 'text-[#94A0B2] hover:text-[#E6EBF2] hover:bg-[#1E232B]'
                  }`}
                >
                  {cam.label}
                </button>
              ))}
            </div>
          </div>

          {/* Bottom-left live Swarm Cell telemetry & interlock pills */}
          <div className="absolute bottom-2.5 left-2.5 flex items-center gap-2 pointer-events-none flex-wrap">
            {snapshot?.sharedZones.map((z) => {
              const col =
                z.state === 'interlock'
                  ? 'border-[#DC2626] text-[#F87171]'
                  : z.state === 'occupied'
                    ? 'border-[#D97706] text-[#FBBF24]'
                    : 'border-[#262C36] text-[#4ADE80]';
              return (
                <div
                  key={z.id}
                  className={`px-2 py-0.5 border bg-[#12151A]/90 font-mono text-[10px] ${col}`}
                >
                  {z.id}: {z.state === 'interlock' ? `LOCK (${z.owner})` : z.state === 'occupied' ? z.owner : 'FREE'}
                </div>
              );
            })}
            {snapshot?.sensorTriggered !== undefined && (
              <div className="px-2 py-0.5 border border-[#262C36] bg-[#12151A]/90 font-mono text-[10px]">
                DI0:{' '}
                <span className={snapshot.sensorTriggered ? 'text-[#4ADE80] font-semibold' : 'text-[#8B95A5]'}>
                  {snapshot.sensorTriggered ? 'DETAL' : 'BRAK'}
                </span>
              </div>
            )}
          </div>
        </section>

        {!panelCollapsed && (
          <SwarmInspectorPanel
            snapshot={snapshot}
            onManualJointDeg={handleManualJoint}
            onResetCycle={handleReset}
          />
        )}
      </main>

      <footer className="h-[28px] shrink-0 bg-[#12151A] border-t border-[#262C36] px-3 flex items-center justify-between gap-3 font-mono text-[10.5px]">
        <span className="text-[#8B95A5] truncate">
          SWARM CELL 4×KR-6 • LPM/PPM: obrót kamery • Scroll: zoom • 2×Esc: E-STOP
        </span>
        <div className="flex items-center gap-3 tabular-nums shrink-0 text-[#E6EBF2]">
          {activeRobot && (
            <span>
              <span className="text-[#8B95A5]">{activeRobot.id} TCP:</span>{' '}
              {activeRobot.worldTcpPosMm[0].toFixed(0)} / {activeRobot.worldTcpPosMm[1].toFixed(0)} /{' '}
              {activeRobot.worldTcpPosMm[2].toFixed(0)} mm
            </span>
          )}
          <span className="text-[#262C36]">|</span>
          <span>
            <span className="text-[#8B95A5]">CYKL:</span> {cycleTimeSec.toFixed(1)}s
          </span>
          <span className="text-[#262C36]">|</span>
          <span className={fps >= 45 ? 'text-[#4ADE80]' : 'text-[#FBBF24]'}>
            {fps} FPS
          </span>
        </div>
      </footer>
    </div>
  );
}

function SingleArmView() {
  const viewportRef = useRef<HTMLDivElement | null>(null);
  const controllerRef = useRef<RobotSceneController | null>(null);
  const lastEscTimeRef = useRef(0);

  const [gizmoMode, setGizmoMode] = useState<GizmoMode>('translate');
  const [cameraMode, setCameraMode] = useState<ViewCameraPreset>('iso');
  const [postProcessorOpen, setPostProcessorOpen] = useState(false);
  const [isRecording, setIsRecording] = useState(false);
  const [pipDistMm, setPipDistMm] = useState(0);

  const requestCamera = useRobotStore((s) => s.requestCamera);
  const activeTab = useRobotStore((s) => s.activeTab);
  const jogMode = useRobotStore((s) => s.jogMode);
  const showTrail = useRobotStore((s) => s.overlays.showTrail);
  const showTelemetry = useRobotStore((s) => s.overlays.showTelemetry);
  const showConveyor = useRobotStore((s) => s.overlays.showConveyor);
  const showPiP = useRobotStore((s) => s.overlays.showPiP);
  const conveyorRunning = useRobotStore((s) => s.conveyor.running);
  const sensorTriggered = useRobotStore((s) => s.conveyor.sensorTriggered);
  const setConveyorRunning = useRobotStore((s) => s.setConveyorRunning);
  const triggerEStop = useRobotStore((s) => s.triggerEStop);

  useEffect(() => {
    const el = viewportRef.current;
    if (!el) return;
    const ctrl = new RobotSceneController(el);
    controllerRef.current = ctrl;
    const unsubG = ctrl.subscribeGizmoMode(setGizmoMode);
    const unsubC = ctrl.subscribeCameraMode(setCameraMode);
    const unsubR = ctrl.subscribeRecording(setIsRecording);
    const unsubP = ctrl.subscribePipDistance(setPipDistMm);
    return () => {
      unsubG();
      unsubC();
      unsubR();
      unsubP();
      ctrl.dispose();
      controllerRef.current = null;
    };
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (postProcessorOpen) {
          setPostProcessorOpen(false);
          return;
        }
        const now = performance.now();
        if (now - lastEscTimeRef.current < 450) {
          triggerEStop('E-STOP (podwójny klawisz Esc)');
          lastEscTimeRef.current = 0;
        } else {
          lastEscTimeRef.current = now;
        }
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [postProcessorOpen, triggerEStop]);

  const handleToggleRecord = () => {
    const ctrl = controllerRef.current;
    if (!ctrl) return;
    if (isRecording) ctrl.stopRecording();
    else ctrl.startRecording();
  };

  const showGizmoToggle = (activeTab === 'jog' && jogMode === 'cartesian') || activeTab === 'scene';

  return (
    <div className="w-screen h-screen flex flex-col bg-[#111418] text-[#E6EBF2] overflow-hidden">
      <TopBar
        onOpenPostProcessor={() => setPostProcessorOpen(true)}
        isRecording={isRecording}
        onToggleRecord={handleToggleRecord}
      />

      <main className="flex-1 flex min-h-0 overflow-hidden">
        <div className="flex-1 flex flex-col min-w-0 min-h-0 overflow-hidden">
          <section className="flex-1 relative min-w-0 min-h-0 bg-[#262C34] overflow-hidden">
            <div ref={viewportRef} className="w-full h-full" />

            <div className="absolute top-2.5 left-2.5 flex items-center gap-2 pointer-events-auto flex-wrap">
              <div className="flex border border-[#2B323D] bg-[#171B21]/92 backdrop-blur-[2px]">
                {SINGLE_CAM_BUTTONS.map((cam, idx) => (
                  <button
                    key={cam.id}
                    type="button"
                    onClick={() => requestCamera(cam.id)}
                    className={`h-[26px] px-2.5 text-[11px] font-mono cursor-pointer transition-colors ${idx < SINGLE_CAM_BUTTONS.length - 1 ? 'border-r border-[#2B323D]' : ''} ${cameraMode === cam.id ? 'bg-[#EA580C] text-white font-semibold' : 'text-[#94A0B2] hover:bg-[#232933] hover:text-[#E6EBF2]'}`}
                  >
                    {cam.label}
                  </button>
                ))}
              </div>

              {showGizmoToggle && (
                <div className="flex border border-[#2B323D] bg-[#171B21]/92">
                  <button type="button" onClick={() => controllerRef.current?.setGizmoMode('translate')} className={`h-[26px] px-2.5 text-[11px] font-mono border-r border-[#2B323D] cursor-pointer ${gizmoMode === 'translate' ? 'bg-[#EA580C] text-white font-semibold' : 'text-[#94A0B2] hover:text-[#E6EBF2]'}`}>Przesuwanie</button>
                  <button type="button" onClick={() => controllerRef.current?.setGizmoMode('rotate')} className={`h-[26px] px-2.5 text-[11px] font-mono cursor-pointer ${gizmoMode === 'rotate' ? 'bg-[#EA580C] text-white font-semibold' : 'text-[#94A0B2] hover:text-[#E6EBF2]'}`}>Obrót</button>
                </div>
              )}
            </div>

            {showPiP && (
              <div
                className="absolute pointer-events-none border border-[#EA580C] flex flex-col justify-between"
                style={{ left: 12, bottom: 44, width: 212, height: 136 }}
              >
                <div className="px-1.5 py-0.5 bg-[#111418]/90 text-[#E6EBF2] font-mono text-[9.5px] flex justify-between border-b border-[#2B323D]">
                  <span>TCP CAM</span>
                  <span className="text-[#F97316]">{pipDistMm.toFixed(0)} mm</span>
                </div>
                <div className="flex-1 relative">
                  <svg className="absolute inset-0 w-full h-full" viewBox="0 0 212 110">
                    <line x1="94" y1="55" x2="118" y2="55" stroke="#EA580C" strokeWidth="1.2" />
                    <line x1="106" y1="43" x2="106" y2="67" stroke="#EA580C" strokeWidth="1.2" />
                    <circle cx="106" cy="55" r="8" fill="none" stroke="#EA580C" strokeWidth="1" />
                  </svg>
                </div>
              </div>
            )}

            <div className="absolute bottom-2.5 left-2.5 flex items-center gap-2 pointer-events-auto">
              {showTrail && (
                <div className="flex items-center gap-2.5 px-2.5 py-1 border border-[#2B323D] bg-[#171B21]/92 text-[10.5px] font-mono text-[#94A0B2]">
                  <span className="flex items-center gap-1.5"><span className="inline-block w-3 h-[2px] bg-[#94A3B8]" />PTP</span>
                  <span className="flex items-center gap-1.5"><span className="inline-block w-3 h-[2px] bg-[#3B82F6]" />LIN</span>
                  <span className="flex items-center gap-1.5"><span className="inline-block w-3 h-[2px] bg-[#14B8A6]" />CIRC</span>
                </div>
              )}

              {showConveyor && (
                <div className="flex items-center gap-2 px-2.5 py-1 border border-[#2B323D] bg-[#171B21]/92 text-[10.5px] font-mono">
                  <button type="button" onClick={() => setConveyorRunning(!conveyorRunning)} className="text-[#E6EBF2] hover:text-[#F97316] cursor-pointer">
                    TAŚMA: <span className={conveyorRunning ? 'text-[#4ADE80]' : 'text-[#94A0B2]'}>{conveyorRunning ? 'ON' : 'OFF'}</span>
                  </button>
                  <span className="text-[#2B323D]">|</span>
                  <span className={sensorTriggered ? 'text-[#4ADE80] font-semibold' : 'text-[#F87171]'}>
                    DI0: {sensorTriggered ? 'DETAL' : 'BRAK'}
                  </span>
                </div>
              )}
            </div>
          </section>

          {showTelemetry && <TelemetryPanel />}
        </div>

        <TeachPendant gizmoMode={gizmoMode} onChangeGizmoMode={(m) => controllerRef.current?.setGizmoMode(m)} />
      </main>

      <StatusBar />

      {postProcessorOpen && <PostProcessorModal onClose={() => setPostProcessorOpen(false)} />}
    </div>
  );
}

export function App() {
  const mode = useSwarmStore((s) => s.mode);
  return mode === 'swarm' ? <SwarmCellView /> : <SingleArmView />;
}
