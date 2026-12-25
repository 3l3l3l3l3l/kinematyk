import { useEffect, useRef, useState } from 'react';
import { RobotSceneController, type GizmoMode } from './scene/RobotScene';
import { TopBar } from './components/TopBar';
import { TeachPendant } from './components/TeachPendant';
import { StatusBar } from './components/StatusBar';
import { TelemetryPanel } from './components/TelemetryPanel';
import { PostProcessorModal } from './components/PostProcessorModal';
import { useRobotStore } from './store/useRobotStore';
import type { ViewCameraPreset } from './types/program';

const CAMERA_BUTTONS: Array<{ id: ViewCameraPreset; label: string }> = [
  { id: 'iso', label: 'Izometria' },
  { id: 'front', label: 'Przód' },
  { id: 'top', label: 'Góra' },
  { id: 'tcp', label: 'TCP Cam' },
  { id: 'turntable', label: 'Turntable' },
];

export function App() {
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

  // Global double-Esc E-STOP safety shortcut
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
    <div className="w-screen h-screen flex flex-col bg-[#F8F9FA] overflow-hidden">
      <TopBar
        onOpenPostProcessor={() => setPostProcessorOpen(true)}
        isRecording={isRecording}
        onToggleRecord={handleToggleRecord}
      />

      <main className="flex-1 flex min-h-0 overflow-hidden">
        <div className="flex-1 flex flex-col min-w-0 min-h-0 overflow-hidden">
          <section className="flex-1 relative min-w-0 min-h-0 bg-[#EEF2F6] overflow-hidden">
            <div ref={viewportRef} className="w-full h-full" />

            {/* Camera preset bar */}
            <div className="absolute top-2.5 left-2.5 flex items-center gap-2 pointer-events-auto flex-wrap">
              <div className="flex border border-[#E2E8F0] bg-white/90 backdrop-blur-[2px]">
                {CAMERA_BUTTONS.map((cam, idx) => (
                  <button
                    key={cam.id}
                    type="button"
                    onClick={() => requestCamera(cam.id)}
                    className={`h-[26px] px-2 text-[11px] cursor-pointer transition-colors ${idx < CAMERA_BUTTONS.length - 1 ? 'border-r border-[#E2E8F0]' : ''} ${cameraMode === cam.id ? 'bg-[#2563EB] text-white font-medium' : 'text-[#0F172A] hover:bg-[#F1F5F9]'}`}
                  >
                    {cam.label}
                  </button>
                ))}
              </div>

              {showGizmoToggle && (
                <div className="flex border border-[#E2E8F0] bg-white">
                  <button type="button" onClick={() => controllerRef.current?.setGizmoMode('translate')} className={`h-[26px] px-2 text-[11px] border-r border-[#E2E8F0] cursor-pointer ${gizmoMode === 'translate' ? 'bg-[#2563EB] text-white' : 'text-[#64748B]'}`}>Przesuwanie</button>
                  <button type="button" onClick={() => controllerRef.current?.setGizmoMode('rotate')} className={`h-[26px] px-2 text-[11px] cursor-pointer ${gizmoMode === 'rotate' ? 'bg-[#2563EB] text-white' : 'text-[#64748B]'}`}>Obrót</button>
                </div>
              )}
            </div>

            {/* PiP Wrist Camera frame overlay (matches WebGL scissor rect: left 12, bottom 44, 212x136) */}
            {showPiP && (
              <div
                className="absolute pointer-events-none border border-[#0F172A] flex flex-col justify-between"
                style={{ left: 12, bottom: 44, width: 212, height: 136 }}
              >
                <div className="px-1.5 py-0.5 bg-[#0F172A]/80 text-white font-mono text-[9.5px] flex justify-between">
                  <span>TCP CAM</span>
                  <span>{pipDistMm.toFixed(0)} mm</span>
                </div>
                <div className="flex-1 relative">
                  <svg className="absolute inset-0 w-full h-full" viewBox="0 0 212 110">
                    <line x1="94" y1="55" x2="118" y2="55" stroke="#2563EB" strokeWidth="1.2" />
                    <line x1="106" y1="43" x2="106" y2="67" stroke="#2563EB" strokeWidth="1.2" />
                    <circle cx="106" cy="55" r="8" fill="none" stroke="#2563EB" strokeWidth="1" />
                  </svg>
                </div>
              </div>
            )}

            {/* Bottom-left minimal status strip */}
            <div className="absolute bottom-2.5 left-2.5 flex items-center gap-2 pointer-events-auto">
              {showTrail && (
                <div className="flex items-center gap-2.5 px-2 py-1 border border-[#E2E8F0] bg-white/95 text-[10.5px] font-mono text-[#64748B]">
                  <span className="flex items-center gap-1"><span className="inline-block w-3 h-[2px] bg-[#64748B]" />PTP</span>
                  <span className="flex items-center gap-1"><span className="inline-block w-3 h-[2px] bg-[#2563EB]" />LIN</span>
                  <span className="flex items-center gap-1"><span className="inline-block w-3 h-[2px] bg-[#0D9488]" />CIRC</span>
                </div>
              )}

              {showConveyor && (
                <div className="flex items-center gap-2 px-2 py-0.5 border border-[#E2E8F0] bg-white/95 text-[10.5px] font-mono">
                  <button type="button" onClick={() => setConveyorRunning(!conveyorRunning)} className="text-[#0F172A] hover:text-[#2563EB] cursor-pointer">
                    TAŚMA: {conveyorRunning ? 'ON' : 'OFF'}
                  </button>
                  <span className="text-[#CBD5E1]">|</span>
                  <span className={sensorTriggered ? 'text-[#16A34A] font-semibold' : 'text-[#DC2626]'}>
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
