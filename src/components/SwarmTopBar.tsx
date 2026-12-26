import {
  OctagonAlert,
  PanelRightClose,
  PanelRightOpen,
  Pause,
  Play,
  RotateCcw,
} from 'lucide-react';
import { useSwarmStore } from '../store/useSwarmStore';

interface SwarmTopBarProps {
  onResetCycle: () => void;
}

export function SwarmTopBar({ onResetCycle }: SwarmTopBarProps) {
  const mode = useSwarmStore((s) => s.mode);
  const playing = useSwarmStore((s) => s.playing);
  const eStopActive = useSwarmStore((s) => s.eStopActive);
  const cellStatus = useSwarmStore((s) => s.cellStatus);
  const speedPercent = useSwarmStore((s) => s.speedPercent);
  const cycleTimeSec = useSwarmStore((s) => s.cycleTimeSec);
  const fps = useSwarmStore((s) => s.fps);
  const panelCollapsed = useSwarmStore((s) => s.panelCollapsed);

  const setMode = useSwarmStore((s) => s.setMode);
  const togglePlaying = useSwarmStore((s) => s.togglePlaying);
  const triggerEStop = useSwarmStore((s) => s.triggerEStop);
  const resetEStop = useSwarmStore((s) => s.resetEStop);
  const setSpeedPercent = useSwarmStore((s) => s.setSpeedPercent);
  const togglePanelCollapsed = useSwarmStore((s) => s.togglePanelCollapsed);

  const statusStyles =
    cellStatus === 'E-STOP'
      ? 'bg-[#3B1215] border-[#DC2626] text-[#F87171]'
      : cellStatus === 'INTERLOCK'
        ? 'bg-[#3A280A] border-[#D97706] text-[#FBBF24]'
        : cellStatus === 'PAUSED'
          ? 'bg-[#1D2127] border-[#475569] text-[#CBD5E1]'
          : 'bg-[#0F2A1A] border-[#16A34A] text-[#4ADE80]';

  return (
    <header className="h-[46px] shrink-0 bg-[#12151A] border-b border-[#262C36] px-2.5 flex items-center justify-between gap-2">
      {/* Left: Brand + Mode Toggle + Cell Status */}
      <div className="flex items-center gap-2 min-w-0">
        <div className="flex items-center gap-1.5 shrink-0">
          <img src="/favicon.svg" alt="" className="w-[22px] h-[22px] block" />
          <span className="font-mono font-bold text-[12.5px] tracking-wider text-[#F1F5F9]">
            KINEMATYK
          </span>
        </div>

        <div className="h-4 w-px bg-[#262C36] shrink-0" />

        {/* SINGLE / SWARM switch */}
        <div className="flex border border-[#262C36] bg-[#0D1014] shrink-0">
          <button
            type="button"
            onClick={() => setMode('single')}
            className={`h-[26px] px-2 text-[10.5px] font-mono font-semibold border-r border-[#262C36] cursor-pointer transition-colors ${
              mode === 'single'
                ? 'bg-[#38BDF8] text-[#0B1117]'
                : 'text-[#8B95A5] hover:text-[#E6EBF2]'
            }`}
          >
            SINGLE
          </button>
          <button
            type="button"
            onClick={() => setMode('swarm')}
            className={`h-[26px] px-2 text-[10.5px] font-mono font-semibold cursor-pointer transition-colors ${
              mode === 'swarm'
                ? 'bg-[#E85D04] text-white'
                : 'text-[#8B95A5] hover:text-[#E6EBF2]'
            }`}
          >
            SWARM
          </button>
        </div>

        <div
          className={`hidden sm:flex h-[26px] px-2 border font-mono text-[10.5px] font-bold tracking-wider items-center gap-1.5 shrink-0 ${statusStyles}`}
        >
          <span className="w-1.5 h-1.5 rounded-full bg-current inline-block" />
          {cellStatus}
        </div>
      </div>

      {/* Center: Playback + Speed Slider */}
      <div className="flex items-center gap-2 shrink-0">
        <div className="flex border border-[#262C36] bg-[#191D24]">
          <button
            type="button"
            disabled={eStopActive}
            onClick={togglePlaying}
            title={playing ? 'Pauza cyklu' : 'Start cyklu'}
            className={`h-[28px] px-2.5 flex items-center gap-1 text-[11px] font-mono font-medium border-r border-[#262C36] cursor-pointer disabled:opacity-40 ${
              playing && !eStopActive ? 'bg-[#E85D04] text-white' : 'text-[#E6EBF2] hover:bg-[#232933]'
            }`}
          >
            {playing && !eStopActive ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
            <span className="hidden lg:inline">{playing && !eStopActive ? 'Pauza' : 'Start'}</span>
          </button>
          <button
            type="button"
            onClick={onResetCycle}
            title="Resetuj cykl do fazy 0"
            className="h-[28px] px-2 flex items-center text-[#CBD5E1] hover:bg-[#232933] cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
          </button>
        </div>

        <div className="flex items-center gap-1.5">
          <span className="hidden md:inline font-mono text-[10px] text-[#8B95A5]">V</span>
          <input
            type="range"
            aria-label="Prędkość cyklu Swarm"
            min={10}
            max={200}
            step={5}
            value={speedPercent}
            onChange={(e) => setSpeedPercent(Number(e.target.value))}
            className="eng-slider accent w-[70px]"
          />
          <span className="font-mono tabular-nums text-[11px] text-[#38BDF8] w-[36px] text-right">
            {speedPercent}%
          </span>
        </div>
      </div>

      {/* Right: Cycle Time, FPS, Panel Toggle, E-STOP */}
      <div className="flex items-center gap-2 shrink-0">
        <div className="hidden xl:flex items-center gap-2 px-2 h-[26px] border border-[#262C36] bg-[#0D1014] font-mono tabular-nums text-[10.5px]">
          <span className="text-[#8B95A5]">
            CYKL <span className="text-[#E6EBF2]">{cycleTimeSec.toFixed(1)}s</span>
          </span>
          <span className="text-[#262C36]">|</span>
          <span className="text-[#8B95A5]">
            FPS <span className={fps >= 45 ? 'text-[#4ADE80]' : 'text-[#FBBF24]'}>{fps}</span>
          </span>
        </div>

        <button
          type="button"
          onClick={togglePanelCollapsed}
          title={panelCollapsed ? 'Rozwiń panel HMI' : 'Zwiń panel HMI'}
          className="h-[28px] px-2 border border-[#262C36] bg-[#191D24] text-[#CBD5E1] hover:bg-[#232933] flex items-center gap-1 text-[11px] font-mono cursor-pointer"
        >
          {panelCollapsed ? <PanelRightOpen className="w-3.5 h-3.5" /> : <PanelRightClose className="w-3.5 h-3.5" />}
          <span className="hidden md:inline">Panel</span>
        </button>

        {eStopActive ? (
          <button
            type="button"
            onClick={resetEStop}
            className="h-[28px] px-2.5 bg-[#E6EBF2] text-[#12151A] text-[11px] font-mono font-bold hover:bg-white cursor-pointer"
          >
            RESET
          </button>
        ) : (
          <button
            type="button"
            onClick={triggerEStop}
            title="Zatrzymanie awaryjne E-STOP (2x Esc)"
            className="h-[28px] px-2.5 bg-[#DC2626] text-white text-[11px] font-mono font-bold hover:bg-[#EF4444] flex items-center gap-1 cursor-pointer"
          >
            <OctagonAlert className="w-3.5 h-3.5" />
            E-STOP
          </button>
        )}
      </div>
    </header>
  );
}
