import { useEffect, useRef, useState } from 'react';
import {
  ChevronDown,
  Code2,
  Download,
  OctagonAlert,
  Pause,
  Play,
  RotateCcw,
  Square,
  StepForward,
  Upload,
  Video,
} from 'lucide-react';
import { TOOL_LIST, type ToolId } from '../kinematics';
import { PRESET_PROGRAMS } from '../presets/programs';
import { useRobotStore } from '../store/useRobotStore';
import type { ExportedProgramFile, SceneOverlaySettings } from '../types/program';

interface TopBarProps {
  onOpenPostProcessor: () => void;
  isRecording: boolean;
  onToggleRecord: () => void;
}

export function TopBar({ onOpenPostProcessor, isRecording, onToggleRecord }: TopBarProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [viewMenuOpen, setViewMenuOpen] = useState(false);
  const viewMenuRef = useRef<HTMLDivElement | null>(null);

  const activePresetId = useRobotStore((s) => s.activePresetId);
  const activeToolId = useRobotStore((s) => s.activeToolId);
  const programName = useRobotStore((s) => s.programName);
  const programState = useRobotStore((s) => s.programState);
  const speedPercent = useRobotStore((s) => s.speedPercent);
  const overlays = useRobotStore((s) => s.overlays);
  const lightingMode = useRobotStore((s) => s.lightingMode);
  const graphicsQuality = useRobotStore((s) => s.graphicsQuality);
  const steps = useRobotStore((s) => s.steps);
  const eStopActive = useRobotStore((s) => s.eStopActive);

  const loadPreset = useRobotStore((s) => s.loadPreset);
  const setActiveTool = useRobotStore((s) => s.setActiveTool);
  const setProgramState = useRobotStore((s) => s.setProgramState);
  const requestStepForward = useRobotStore((s) => s.requestStepForward);
  const stopAndResetHome = useRobotStore((s) => s.stopAndResetHome);
  const setSpeedPercent = useRobotStore((s) => s.setSpeedPercent);
  const toggleOverlay = useRobotStore((s) => s.toggleOverlay);
  const setLightingMode = useRobotStore((s) => s.setLightingMode);
  const setGraphicsQuality = useRobotStore((s) => s.setGraphicsQuality);
  const replaceSteps = useRobotStore((s) => s.replaceSteps);
  const setProgramError = useRobotStore((s) => s.setProgramError);
  const triggerEStop = useRobotStore((s) => s.triggerEStop);
  const resetSafety = useRobotStore((s) => s.resetSafety);

  useEffect(() => {
    const close = (e: MouseEvent) => {
      if (viewMenuRef.current && !viewMenuRef.current.contains(e.target as Node)) {
        setViewMenuOpen(false);
      }
    };
    window.addEventListener('mousedown', close);
    return () => window.removeEventListener('mousedown', close);
  }, []);

  const handleExportJson = () => {
    const payload: ExportedProgramFile = { format: 'kr600-program-v3', name: programName, toolId: activeToolId, steps };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${activePresetId || 'program'}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const parsed = JSON.parse(await file.text()) as Partial<ExportedProgramFile>;
      if (!Array.isArray(parsed.steps)) {
        setProgramError('Niepoprawny plik JSON: brak tablicy "steps".');
        return;
      }
      if (parsed.toolId) setActiveTool(parsed.toolId);
      replaceSteps(parsed.steps, parsed.name ?? file.name.replace(/\.json$/i, ''));
    } catch {
      setProgramError('Nie udało się odczytać pliku JSON.');
    }
  };

  const viewOptions: Array<{ key: keyof SceneOverlaySettings; label: string }> = [
    { key: 'showAxes', label: 'Osie układu (RGB)' },
    { key: 'showProgramPath', label: 'Ścieżka programu (P1..Pn)' },
    { key: 'showTrail', label: 'Ślad ruchu TCP' },
    { key: 'showWorkspace', label: 'Sfera zasięgu' },
    { key: 'showHeatmap', label: 'Mapa manipulowalności' },
    { key: 'showSafetyCage', label: 'Klatka bezpieczeństwa' },
    { key: 'showPiP', label: 'Podgląd PiP (TCP Cam)' },
    { key: 'showTelemetry', label: 'Wykres telemetrii J1–J6' },
  ];

  const isPlaying = programState === 'playing';

  return (
    <header className="h-[44px] shrink-0 bg-white border-b border-[#E2E8F0] px-2.5 flex items-center justify-between gap-2">
      {/* Left: Brand + Preset + Tool */}
      <div className="flex items-center gap-2 min-w-0">
        <span className="font-mono font-semibold text-[13px] tracking-tight text-[#0F172A] shrink-0">
          KR-600
        </span>
        <div className="h-4 w-px bg-[#E2E8F0] shrink-0" />
        <select
          aria-label="Preset programu"
          value={activePresetId}
          onChange={(e) => loadPreset(e.target.value)}
          className="h-[28px] bg-[#F8F9FA] border border-[#E2E8F0] px-1.5 text-[11.5px] text-[#0F172A] focus:outline-none focus:border-[#2563EB] max-w-[238px] truncate cursor-pointer"
        >
          {PRESET_PROGRAMS.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </select>

        <select
          aria-label="Aktywne narzędzie końcowe"
          value={activeToolId}
          onChange={(e) => setActiveTool(e.target.value as ToolId)}
          className="h-[28px] bg-[#F8F9FA] border border-[#E2E8F0] px-1.5 text-[11.5px] text-[#0F172A] focus:outline-none focus:border-[#2563EB] max-w-[106px] truncate cursor-pointer"
        >
          {TOOL_LIST.map((t) => (
            <option key={t.id} value={t.id}>
              {t.shortName}
            </option>
          ))}
        </select>
      </div>

      {/* Center: Playback + Speed */}
      <div className="flex items-center gap-2 shrink-0">
        <div className="flex items-center border border-[#E2E8F0] bg-[#F8F9FA]">
          <button
            type="button"
            disabled={eStopActive}
            title={isPlaying ? 'Pauza' : 'Uruchom program'}
            onClick={() => setProgramState(isPlaying ? 'paused' : 'playing')}
            className={`h-[28px] px-2 flex items-center gap-1 text-[11.5px] font-medium border-r border-[#E2E8F0] cursor-pointer disabled:opacity-40 ${
              isPlaying ? 'bg-[#2563EB] text-white' : 'bg-white text-[#0F172A] hover:bg-[#F1F5F9]'
            }`}
          >
            {isPlaying ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
            <span className="hidden lg:inline">{isPlaying ? 'Pauza' : 'Start'}</span>
          </button>
          <button type="button" disabled={eStopActive} title="Pojedynczy krok" onClick={requestStepForward} className="h-[28px] px-1.5 flex items-center text-[#0F172A] hover:bg-[#F1F5F9] border-r border-[#E2E8F0] cursor-pointer disabled:opacity-40">
            <StepForward className="w-3.5 h-3.5" />
          </button>
          <button type="button" title="Stop" onClick={() => setProgramState('idle')} className="h-[28px] px-1.5 flex items-center text-[#0F172A] hover:bg-[#F1F5F9] border-r border-[#E2E8F0] cursor-pointer">
            <Square className="w-3 h-3" />
          </button>
          <button type="button" title="Reset Home" onClick={stopAndResetHome} className="h-[28px] px-1.5 flex items-center text-[#0F172A] hover:bg-[#F1F5F9] cursor-pointer">
            <RotateCcw className="w-3.5 h-3.5" />
          </button>
        </div>

        <div className="flex items-center gap-1">
          <input type="range" aria-label="Prędkość programu" min={10} max={200} step={5} value={speedPercent} onChange={(e) => setSpeedPercent(Number(e.target.value))} className="eng-slider accent w-[60px]" />
          <span className="font-mono tabular-nums text-[11px] text-[#0F172A] w-[32px] text-right">{speedPercent}%</span>
        </div>
      </div>

      {/* Right: View dropdown, Code Export, Record, JSON, E-STOP */}
      <div className="flex items-center gap-1.5 shrink-0">
        {/* Compact View Options Dropdown */}
        <div className="relative" ref={viewMenuRef}>
          <button
            type="button"
            onClick={() => setViewMenuOpen((o) => !o)}
            className={`h-[28px] px-2 border text-[11px] font-medium flex items-center gap-1 cursor-pointer ${
              viewMenuOpen ? 'border-[#2563EB] text-[#2563EB] bg-white' : 'border-[#E2E8F0] text-[#0F172A] bg-white hover:bg-[#F8F9FA]'
            }`}
          >
            Widok
            <ChevronDown className="w-3 h-3" />
          </button>
          {viewMenuOpen && (
            <div className="absolute right-0 top-[32px] z-40 w-[232px] bg-white border border-[#E2E8F0] py-1">
              {viewOptions.map((opt) => (
                <label key={opt.key} className="px-2.5 py-1.5 flex items-center gap-2 text-[11.5px] text-[#0F172A] hover:bg-[#F8F9FA] cursor-pointer">
                  <input type="checkbox" checked={overlays[opt.key]} onChange={() => toggleOverlay(opt.key)} className="accent-[#2563EB]" />
                  {opt.label}
                </label>
              ))}
              <div className="mt-1 pt-1.5 px-2.5 pb-1 border-t border-[#E2E8F0] flex flex-col gap-1.5">
                <span className="text-[10px] font-mono uppercase tracking-wider text-[#64748B]">Oświetlenie</span>
                <div className="grid grid-cols-3 border border-[#E2E8F0]">
                  {([{ id: 'hall', label: 'Hala' }, { id: 'studio', label: 'Studio' }, { id: 'dark', label: 'Ciemna' }] as const).map((m, i) => (
                    <button key={m.id} type="button" onClick={() => setLightingMode(m.id)} className={`h-[22px] text-[10.5px] cursor-pointer transition-colors ${i < 2 ? 'border-r border-[#E2E8F0]' : ''} ${lightingMode === m.id ? 'bg-[#2563EB] text-white' : 'bg-[#F8F9FA] text-[#64748B]'}`}>
                      {m.label}
                    </button>
                  ))}
                </div>
                <span className="text-[10px] font-mono uppercase tracking-wider text-[#64748B]">Jakość grafiki</span>
                <div className="grid grid-cols-2 border border-[#E2E8F0]">
                  {([{ id: 'high', label: 'Wysoka (Bloom)' }, { id: 'performance', label: 'Wydajność' }] as const).map((q, i) => (
                    <button key={q.id} type="button" onClick={() => setGraphicsQuality(q.id)} className={`h-[22px] text-[10.5px] cursor-pointer transition-colors ${i < 1 ? 'border-r border-[#E2E8F0]' : ''} ${graphicsQuality === q.id ? 'bg-[#2563EB] text-white' : 'bg-[#F8F9FA] text-[#64748B]'}`}>
                      {q.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}
        </div>

        <button
          type="button"
          title="Eksportuj kod robota (KRL / RAPID / URScript / G-code)"
          onClick={onOpenPostProcessor}
          className="h-[28px] px-2 border border-[#E2E8F0] bg-white text-[11px] font-medium text-[#0F172A] hover:bg-[#F1F5F9] flex items-center gap-1 cursor-pointer"
        >
          <Code2 className="w-3.5 h-3.5" />
          <span className="hidden xl:inline">Eksport Kodu</span>
        </button>

        <button
          type="button"
          title={isRecording ? 'Zatrzymaj nagrywanie i pobierz .webm' : 'Nagraj klip wideo (.webm)'}
          onClick={onToggleRecord}
          className={`h-[28px] px-2 border text-[11px] font-medium flex items-center gap-1 cursor-pointer ${
            isRecording
              ? 'border-[#DC2626] bg-[#DC2626] text-white'
              : 'border-[#E2E8F0] bg-white text-[#0F172A] hover:bg-[#F1F5F9]'
          }`}
        >
          <Video className="w-3.5 h-3.5" />
          <span className="hidden xl:inline">{isRecording ? 'Stop REC' : 'Nagraj'}</span>
        </button>

        <div className="flex items-center border border-[#E2E8F0] bg-white">
          <button type="button" title="Eksport JSON" onClick={handleExportJson} className="h-[28px] px-1.5 flex items-center border-r border-[#E2E8F0] hover:bg-[#F1F5F9] cursor-pointer">
            <Download className="w-3.5 h-3.5" />
          </button>
          <button type="button" title="Import JSON" onClick={() => fileInputRef.current?.click()} className="h-[28px] px-1.5 flex items-center hover:bg-[#F1F5F9] cursor-pointer">
            <Upload className="w-3.5 h-3.5" />
          </button>
        </div>

        {eStopActive ? (
          <button
            type="button"
            onClick={resetSafety}
            className="h-[28px] px-2.5 bg-[#0F172A] text-white text-[11px] font-mono font-semibold hover:bg-[#1E293B] cursor-pointer"
          >
            Reset Safety
          </button>
        ) : (
          <button
            type="button"
            title="Zatrzymanie awaryjne E-STOP (2x Esc)"
            onClick={() => triggerEStop()}
            className="h-[28px] px-2.5 bg-[#DC2626] text-white text-[11px] font-mono font-semibold hover:bg-[#B91C1C] flex items-center gap-1 cursor-pointer"
          >
            <OctagonAlert className="w-3.5 h-3.5" />
            E-STOP
          </button>
        )}

        <input ref={fileInputRef} type="file" accept="application/json,.json" className="hidden" onChange={handleImportFile} />
      </div>
    </header>
  );
}
