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
import { useSwarmStore } from '../store/useSwarmStore';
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
  const simMode = useSwarmStore((s) => s.mode);
  const setSimMode = useSwarmStore((s) => s.setMode);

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
    const payload: ExportedProgramFile = { format: 'kinematyk-program-v1', name: programName, toolId: activeToolId, steps };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${activePresetId || 'kinematyk-program'}.json`;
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
    <header className="h-[44px] shrink-0 bg-[#171B21] border-b border-[#2B323D] px-2.5 flex items-center justify-between gap-2">
      {/* Left: Brand + Mode Toggle + Preset + Tool */}
      <div className="flex items-center gap-2 min-w-0">
        <div className="flex items-center gap-1.5 shrink-0 pr-0.5">
          <img src="/favicon.svg" alt="" className="w-[22px] h-[22px] block" />
          <span className="font-mono font-bold text-[12.5px] tracking-wider text-[#F1F5F9]">
            KINEMATYK
          </span>
        </div>
        <div className="h-4 w-px bg-[#2B323D] shrink-0" />
        <div className="flex border border-[#262C36] bg-[#0D1014] shrink-0">
          <button
            type="button"
            onClick={() => setSimMode('single')}
            className={`h-[26px] px-2 text-[10.5px] font-mono font-semibold border-r border-[#262C36] cursor-pointer ${
              simMode === 'single' ? 'bg-[#38BDF8] text-[#0B1117]' : 'text-[#8B95A5] hover:text-[#E6EBF2]'
            }`}
          >
            SINGLE
          </button>
          <button
            type="button"
            onClick={() => setSimMode('swarm')}
            className={`h-[26px] px-2 text-[10.5px] font-mono font-semibold cursor-pointer ${
              simMode === 'swarm' ? 'bg-[#E85D04] text-white' : 'text-[#8B95A5] hover:text-[#E6EBF2]'
            }`}
          >
            SWARM
          </button>
        </div>
        <div className="h-4 w-px bg-[#2B323D] shrink-0" />
        <select
          aria-label="Preset programu"
          value={activePresetId}
          onChange={(e) => loadPreset(e.target.value)}
          className="h-[28px] bg-[#13171C] border border-[#2B323D] px-1.5 text-[11.5px] text-[#E6EBF2] focus:outline-none focus:border-[#EA580C] max-w-[232px] truncate cursor-pointer"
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
          className="h-[28px] bg-[#13171C] border border-[#2B323D] px-1.5 text-[11.5px] text-[#E6EBF2] focus:outline-none focus:border-[#EA580C] max-w-[106px] truncate cursor-pointer"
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
        <div className="flex items-center border border-[#2B323D] bg-[#13171C]">
          <button
            type="button"
            disabled={eStopActive}
            title={isPlaying ? 'Pauza' : 'Uruchom program'}
            onClick={() => setProgramState(isPlaying ? 'paused' : 'playing')}
            className={`h-[28px] px-2 flex items-center gap-1 text-[11.5px] font-medium border-r border-[#2B323D] cursor-pointer disabled:opacity-40 ${
              isPlaying ? 'bg-[#EA580C] text-white' : 'bg-[#1E232B] text-[#E6EBF2] hover:bg-[#262D38]'
            }`}
          >
            {isPlaying ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
            <span className="hidden lg:inline">{isPlaying ? 'Pauza' : 'Start'}</span>
          </button>
          <button type="button" disabled={eStopActive} title="Pojedynczy krok" onClick={requestStepForward} className="h-[28px] px-1.5 flex items-center text-[#CBD5E1] hover:bg-[#262D38] border-r border-[#2B323D] cursor-pointer disabled:opacity-40">
            <StepForward className="w-3.5 h-3.5" />
          </button>
          <button type="button" title="Stop" onClick={() => setProgramState('idle')} className="h-[28px] px-1.5 flex items-center text-[#CBD5E1] hover:bg-[#262D38] border-r border-[#2B323D] cursor-pointer">
            <Square className="w-3 h-3" />
          </button>
          <button type="button" title="Reset Home" onClick={stopAndResetHome} className="h-[28px] px-1.5 flex items-center text-[#CBD5E1] hover:bg-[#262D38] cursor-pointer">
            <RotateCcw className="w-3.5 h-3.5" />
          </button>
        </div>

        <div className="flex items-center gap-1">
          <input type="range" aria-label="Prędkość programu" min={10} max={200} step={5} value={speedPercent} onChange={(e) => setSpeedPercent(Number(e.target.value))} className="eng-slider accent w-[60px]" />
          <span className="font-mono tabular-nums text-[11px] text-[#E6EBF2] w-[34px] text-right">{speedPercent}%</span>
        </div>
      </div>

      {/* Right: View dropdown, Code Export, Record, JSON, E-STOP */}
      <div className="flex items-center gap-1.5 shrink-0">
        <div className="relative" ref={viewMenuRef}>
          <button
            type="button"
            onClick={() => setViewMenuOpen((o) => !o)}
            className={`h-[28px] px-2 border text-[11px] font-medium flex items-center gap-1 cursor-pointer ${
              viewMenuOpen ? 'border-[#EA580C] text-[#F97316] bg-[#1E232B]' : 'border-[#2B323D] text-[#E6EBF2] bg-[#1E232B] hover:bg-[#262D38]'
            }`}
          >
            Widok
            <ChevronDown className="w-3 h-3" />
          </button>
          {viewMenuOpen && (
            <div className="absolute right-0 top-[32px] z-40 w-[236px] bg-[#171B21] border border-[#2B323D] py-1">
              {viewOptions.map((opt) => (
                <label key={opt.key} className="px-2.5 py-1.5 flex items-center gap-2 text-[11.5px] text-[#E6EBF2] hover:bg-[#232933] cursor-pointer">
                  <input type="checkbox" checked={overlays[opt.key]} onChange={() => toggleOverlay(opt.key)} className="accent-[#EA580C]" />
                  {opt.label}
                </label>
              ))}
              <div className="mt-1 pt-1.5 px-2.5 pb-1 border-t border-[#2B323D] flex flex-col gap-1.5">
                <span className="text-[10px] font-mono uppercase tracking-wider text-[#8B95A5]">Oświetlenie</span>
                <div className="grid grid-cols-3 border border-[#2B323D]">
                  {([{ id: 'hall', label: 'Hala' }, { id: 'studio', label: 'Studio' }, { id: 'dark', label: 'Ciemna' }] as const).map((m, i) => (
                    <button key={m.id} type="button" onClick={() => setLightingMode(m.id)} className={`h-[22px] text-[10.5px] cursor-pointer transition-colors ${i < 2 ? 'border-r border-[#2B323D]' : ''} ${lightingMode === m.id ? 'bg-[#EA580C] text-white font-medium' : 'bg-[#13171C] text-[#94A0B2] hover:text-[#E6EBF2]'}`}>
                      {m.label}
                    </button>
                  ))}
                </div>
                <span className="text-[10px] font-mono uppercase tracking-wider text-[#8B95A5]">Jakość grafiki</span>
                <div className="grid grid-cols-2 border border-[#2B323D]">
                  {([{ id: 'high', label: 'Wysoka (Bloom)' }, { id: 'performance', label: 'Wydajność' }] as const).map((q, i) => (
                    <button key={q.id} type="button" onClick={() => setGraphicsQuality(q.id)} className={`h-[22px] text-[10.5px] cursor-pointer transition-colors ${i < 1 ? 'border-r border-[#2B323D]' : ''} ${graphicsQuality === q.id ? 'bg-[#EA580C] text-white font-medium' : 'bg-[#13171C] text-[#94A0B2] hover:text-[#E6EBF2]'}`}>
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
          className="h-[28px] px-2 border border-[#2B323D] bg-[#1E232B] text-[11px] font-medium text-[#E6EBF2] hover:bg-[#262D38] flex items-center gap-1 cursor-pointer"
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
              : 'border-[#2B323D] bg-[#1E232B] text-[#E6EBF2] hover:bg-[#262D38]'
          }`}
        >
          <Video className="w-3.5 h-3.5" />
          <span className="hidden xl:inline">{isRecording ? 'Stop REC' : 'Nagraj'}</span>
        </button>

        <div className="flex items-center border border-[#2B323D] bg-[#1E232B]">
          <button type="button" title="Eksport JSON" onClick={handleExportJson} className="h-[28px] px-1.5 flex items-center text-[#CBD5E1] border-r border-[#2B323D] hover:bg-[#262D38] cursor-pointer">
            <Download className="w-3.5 h-3.5" />
          </button>
          <button type="button" title="Import JSON" onClick={() => fileInputRef.current?.click()} className="h-[28px] px-1.5 flex items-center text-[#CBD5E1] hover:bg-[#262D38] cursor-pointer">
            <Upload className="w-3.5 h-3.5" />
          </button>
        </div>

        {eStopActive ? (
          <button
            type="button"
            onClick={resetSafety}
            className="h-[28px] px-2.5 bg-[#E6EBF2] text-[#111418] text-[11px] font-mono font-bold hover:bg-white cursor-pointer"
          >
            Reset Safety
          </button>
        ) : (
          <button
            type="button"
            title="Zatrzymanie awaryjne E-STOP (2x Esc)"
            onClick={() => triggerEStop()}
            className="h-[28px] px-2.5 bg-[#DC2626] text-white text-[11px] font-mono font-bold hover:bg-[#EF4444] flex items-center gap-1 cursor-pointer"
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
