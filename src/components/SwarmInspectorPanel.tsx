import { useMemo, useState } from 'react';
import { Copy, Download, RotateCcw } from 'lucide-react';
import { JOINTS } from '../kinematics';
import {
  exportSwarmRobotCode,
  getExportExtension,
  getExportLabel,
} from '../engine/codeExporter';
import type { SwarmEngineSnapshot } from '../engine/swarmEngine';
import { getSwarmScenario, SWARM_SCENARIOS } from '../engine/swarmScenarios';
import { useSwarmStore } from '../store/useSwarmStore';
import type { CodeExportFormat, SwarmPanelTab, SwarmRobotId } from '../types/robotics';
import { CodeSyntaxView } from './CodeSyntaxView';
import { SwarmTelemetryChart } from './SwarmTelemetryChart';

interface SwarmInspectorPanelProps {
  snapshot: SwarmEngineSnapshot | null;
  onManualJointDeg: (id: SwarmRobotId, idx: number, deg: number) => void;
  onResetCycle: () => void;
}

export function SwarmInspectorPanel({
  snapshot,
  onManualJointDeg,
  onResetCycle,
}: SwarmInspectorPanelProps) {
  const [copied, setCopied] = useState(false);

  const scenarioId = useSwarmStore((s) => s.scenarioId);
  const activeRobotId = useSwarmStore((s) => s.activeRobotId);
  const panelTab = useSwarmStore((s) => s.panelTab);
  const showCollisionZones = useSwarmStore((s) => s.showCollisionZones);
  const showTrajectoryPaths = useSwarmStore((s) => s.showTrajectoryPaths);
  const showSafetyFence = useSwarmStore((s) => s.showSafetyFence);
  const codeFormat = useSwarmStore((s) => s.codeFormat);

  const setScenarioId = useSwarmStore((s) => s.setScenarioId);
  const setActiveRobotId = useSwarmStore((s) => s.setActiveRobotId);
  const setPanelTab = useSwarmStore((s) => s.setPanelTab);
  const toggleCollisionZones = useSwarmStore((s) => s.toggleCollisionZones);
  const toggleTrajectoryPaths = useSwarmStore((s) => s.toggleTrajectoryPaths);
  const toggleSafetyFence = useSwarmStore((s) => s.toggleSafetyFence);
  const setCodeFormat = useSwarmStore((s) => s.setCodeFormat);

  const scenario = getSwarmScenario(scenarioId);
  const activeRobot = snapshot?.robots[activeRobotId] ?? null;

  const generatedCode = useMemo(
    () => exportSwarmRobotCode(codeFormat, scenario, activeRobotId),
    [codeFormat, scenario, activeRobotId],
  );

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(generatedCode);
      setCopied(true);
      setTimeout(() => setCopied(false), 1400);
    } catch {
      // Clipboard fallback not needed
    }
  };

  const handleDownload = () => {
    const ext = getExportExtension(codeFormat);
    const blob = new Blob([generatedCode], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `kinematyk-${activeRobotId.toLowerCase()}-${scenarioId}.${ext}`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const ledColor = (status?: string) =>
    status === 'E-STOP' || status === 'COLLISION'
      ? '#EF4444'
      : status === 'INTERLOCK' || status === 'PAUSED'
        ? '#F59E0B'
        : '#22C55E';

  const tabs: Array<{ id: SwarmPanelTab; label: string }> = [
    { id: 'axes', label: 'Osie & TCP' },
    { id: 'swarm', label: 'Swarm' },
    { id: 'code', label: 'Kod' },
  ];

  return (
    <aside className="w-[324px] shrink-0 bg-[#12151A] border-l border-[#262C36] flex flex-col min-h-0">
      {/* Robot selector strip R1..R4 */}
      <div className="p-2 border-b border-[#262C36] bg-[#0D1014] shrink-0">
        <div className="grid grid-cols-4 gap-1">
          {(['R1', 'R2', 'R3', 'R4'] as SwarmRobotId[]).map((id) => {
            const rt = snapshot?.robots[id];
            const isSel = activeRobotId === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => setActiveRobotId(id)}
                className={`h-[30px] border flex items-center justify-center gap-1.5 font-mono text-[11.5px] font-bold cursor-pointer transition-colors ${
                  isSel
                    ? 'border-[#E85D04] bg-[#E85D04]/20 text-[#F1F5F9]'
                    : 'border-[#262C36] bg-[#191D24] text-[#94A0B2] hover:text-[#E6EBF2]'
                }`}
              >
                <span
                  className="w-2 h-2 rounded-full inline-block"
                  style={{ backgroundColor: ledColor(rt?.status) }}
                />
                {id}
              </button>
            );
          })}
        </div>
        {activeRobot && (
          <div className="mt-1.5 flex items-center justify-between text-[10px] font-mono text-[#8B95A5]">
            <span className="truncate">{activeRobot.role}</span>
            <span
              className="shrink-0 ml-1 font-semibold"
              style={{ color: ledColor(activeRobot.status) }}
            >
              {activeRobot.status}
            </span>
          </div>
        )}
      </div>

      {/* Tabs */}
      <nav className="grid grid-cols-3 border-b border-[#262C36] bg-[#191D24] shrink-0">
        {tabs.map((tab, idx) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setPanelTab(tab.id)}
            className={`h-[34px] text-[11px] font-mono uppercase tracking-wider font-semibold cursor-pointer border-b-2 ${
              idx < 2 ? 'border-r border-r-[#262C36]' : ''
            } ${
              panelTab === tab.id
                ? 'border-b-[#E85D04] text-[#F1F5F9] bg-[#12151A]'
                : 'border-b-transparent text-[#8B95A5] hover:text-[#E6EBF2]'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </nav>

      {/* Body */}
      <div className="flex-1 min-h-0 overflow-y-auto eng-scroll p-2.5 flex flex-col gap-2.5">
        {panelTab === 'swarm' && (
          <>
            {/* Scenario presets */}
            <div className="flex flex-col gap-1.5">
              <span className="text-[10px] font-mono uppercase tracking-wider text-[#8B95A5]">
                Scenariusze Swarm
              </span>
              {SWARM_SCENARIOS.map((sc) => {
                const active = sc.id === scenarioId;
                return (
                  <button
                    key={sc.id}
                    type="button"
                    onClick={() => setScenarioId(sc.id)}
                    className={`text-left p-2 border cursor-pointer transition-colors ${
                      active
                        ? 'border-[#E85D04] bg-[#E85D04]/12'
                        : 'border-[#262C36] bg-[#191D24] hover:border-[#3B4554]'
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-mono font-bold text-[11.5px] text-[#F1F5F9]">
                        {sc.shortName}
                      </span>
                      <span className="font-mono text-[9.5px] text-[#38BDF8]">
                        {sc.cycleDurationSec.toFixed(1)}s
                      </span>
                    </div>
                    <p className="mt-1 text-[10.5px] text-[#8B95A5] leading-[1.35]">
                      {sc.description}
                    </p>
                  </button>
                );
              })}
            </div>

            {/* 3D Overlays */}
            <div className="border border-[#262C36] bg-[#191D24] p-2 flex flex-col gap-1.5 text-[11px]">
              <span className="text-[10px] font-mono uppercase tracking-wider text-[#8B95A5] mb-0.5">
                Warstwy 3D
              </span>
              <label className="flex items-center justify-between cursor-pointer text-[#E6EBF2]">
                <span>Strefy kolizji (Interlock)</span>
                <input
                  type="checkbox"
                  checked={showCollisionZones}
                  onChange={toggleCollisionZones}
                  className="accent-[#E85D04]"
                />
              </label>
              <label className="flex items-center justify-between cursor-pointer text-[#E6EBF2]">
                <span>Ścieżki trajektorii 3D</span>
                <input
                  type="checkbox"
                  checked={showTrajectoryPaths}
                  onChange={toggleTrajectoryPaths}
                  className="accent-[#E85D04]"
                />
              </label>
              <label className="flex items-center justify-between cursor-pointer text-[#E6EBF2]">
                <span>Wygrodzenie BHP (Safety Fence)</span>
                <input
                  type="checkbox"
                  checked={showSafetyFence}
                  onChange={toggleSafetyFence}
                  className="accent-[#E85D04]"
                />
              </label>
            </div>

            {/* Shared Zones live interlock table */}
            <div className="border border-[#262C36] bg-[#191D24]">
              <div className="px-2 py-1 border-b border-[#262C36] bg-[#0D1014] text-[10px] font-mono uppercase tracking-wider text-[#8B95A5]">
                Blokady stref współdzielonych
              </div>
              <div className="divide-y divide-[#262C36] text-[10.5px] font-mono">
                {(snapshot?.sharedZones ?? []).map((z) => {
                  const col =
                    z.state === 'interlock'
                      ? 'text-[#F87171]'
                      : z.state === 'occupied'
                        ? 'text-[#FBBF24]'
                        : 'text-[#4ADE80]';
                  return (
                    <div key={z.id} className="px-2 py-1.5 flex items-center justify-between gap-2">
                      <div>
                        <div className="text-[#E6EBF2] font-semibold">{z.label}</div>
                        <div className="text-[9.5px] text-[#8B95A5]">
                          {z.owner ? `W strefie: ${z.owner}` : 'Wolna'}
                          {z.waiting.length > 0 ? ` • Czeka: ${z.waiting.join(', ')}` : ''}
                        </div>
                      </div>
                      <span className={`font-bold uppercase ${col}`}>
                        {z.state === 'interlock'
                          ? 'LOCK'
                          : z.state === 'occupied'
                            ? 'BUSY'
                            : 'FREE'}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Pairwise min inter-robot distances */}
            <div className="border border-[#262C36] bg-[#191D24]">
              <div className="px-2 py-1 border-b border-[#262C36] bg-[#0D1014] text-[10px] font-mono uppercase tracking-wider text-[#8B95A5]">
                Dystanse TCP / Ramion
              </div>
              <div className="p-2 grid grid-cols-2 gap-1 font-mono tabular-nums text-[10px]">
                {(snapshot?.distances ?? []).map((d) => {
                  const cls =
                    d.state === 'interlock'
                      ? 'border-[#DC2626] text-[#F87171] bg-[#3B1215]/40'
                      : d.state === 'caution'
                        ? 'border-[#D97706] text-[#FBBF24] bg-[#3A280A]/40'
                        : 'border-[#262C36] text-[#CBD5E1] bg-[#0D1014]';
                  return (
                    <div key={d.pair.join('-')} className={`px-1.5 py-1 border flex justify-between ${cls}`}>
                      <span>{d.pair.join('↔')}</span>
                      <span>{Math.round(d.minArmDistMm)}mm</span>
                    </div>
                  );
                })}
              </div>
            </div>
          </>
        )}

        {panelTab === 'axes' && activeRobot && (
          <>
            {/* TCP readout matrix */}
            <div className="border border-[#262C36] bg-[#0D1014] p-2">
              <div className="flex items-center justify-between text-[9.5px] font-mono uppercase tracking-wider text-[#8B95A5] mb-1">
                <span>TCP World ({activeRobot.id})</span>
                <span className="text-[#38BDF8]">
                  {Math.round(activeRobot.tcpSpeedMmPerSec)} mm/s
                </span>
              </div>
              <div className="grid grid-cols-3 gap-1 font-mono tabular-nums text-[11px]">
                {[
                  ['X', activeRobot.worldTcpPosMm[0], 'text-[#F87171]'],
                  ['Y', activeRobot.worldTcpPosMm[1], 'text-[#4ADE80]'],
                  ['Z', activeRobot.worldTcpPosMm[2], 'text-[#38BDF8]'],
                  ['R', activeRobot.worldTcpRpyDeg.roll, 'text-[#8B95A5]'],
                  ['P', activeRobot.worldTcpRpyDeg.pitch, 'text-[#8B95A5]'],
                  ['Y', activeRobot.worldTcpRpyDeg.yaw, 'text-[#8B95A5]'],
                ].map(([lbl, val, col], i) => (
                  <div
                    key={`${lbl}-${i}`}
                    className="bg-[#191D24] border border-[#262C36] px-1.5 py-0.5 flex justify-between"
                  >
                    <span className={col as string}>{lbl as string}</span>
                    <span className="text-[#E6EBF2]">
                      {(val as number).toFixed(1)}
                      {i >= 3 ? '°' : ''}
                    </span>
                  </div>
                ))}
              </div>
              {activeRobot.nearSingularity && (
                <div className="mt-1.5 px-2 py-1 border border-[#D97706] bg-[#3A280A]/60 text-[10px] font-mono text-[#FBBF24]">
                  OSTRZEŻENIE: bliskość osobliwości Jakobianu
                </div>
              )}
              {activeRobot.interlockReason && (
                <div className="mt-1.5 px-2 py-1 border border-[#DC2626] bg-[#3B1215]/60 text-[10px] font-mono text-[#FCA5A5]">
                  INTERLOCK: {activeRobot.interlockReason}
                </div>
              )}
            </div>

            {/* Joint sliders J1–J6 with range bars */}
            <div className="flex flex-col divide-y divide-[#262C36] border border-[#262C36] bg-[#191D24]">
              {JOINTS.map((joint, idx) => {
                const deg = activeRobot.jointsDeg[idx] ?? 0;
                const nearLim = activeRobot.nearLimitFlags[idx] ?? false;
                const span = Math.max(1, joint.maxDeg - joint.minDeg);
                const pct = Math.max(0, Math.min(100, ((deg - joint.minDeg) / span) * 100));
                const zeroPct = Math.max(0, Math.min(100, ((0 - joint.minDeg) / span) * 100));
                const barStart = Math.min(pct, zeroPct);
                const barWidth = Math.max(1.5, Math.abs(pct - zeroPct));
                const barCol = nearLim ? '#F59E0B' : '#E85D04';

                return (
                  <div key={joint.name} className="p-2 flex flex-col gap-1">
                    <div className="flex items-center justify-between text-[11px] font-mono">
                      <span className="font-bold text-[#F1F5F9]">
                        {joint.name}{' '}
                        <span className="text-[#8B95A5] font-sans font-normal text-[10px]">
                          {joint.label}
                        </span>
                      </span>
                      <span className={`tabular-nums font-semibold ${nearLim ? 'text-[#FBBF24]' : 'text-[#38BDF8]'}`}>
                        {deg.toFixed(1)}°
                      </span>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <span className="font-mono text-[9.5px] text-[#687487] w-[30px]">
                        {joint.minDeg}°
                      </span>
                      <div className="flex-1 flex flex-col gap-0.5">
                        <input
                          type="range"
                          aria-label={`${activeRobot.id} ${joint.name}`}
                          min={joint.minDeg}
                          max={joint.maxDeg}
                          step={0.5}
                          value={deg}
                          onChange={(e) => onManualJointDeg(activeRobot.id, idx, Number(e.target.value))}
                          className="eng-slider accent h-[14px]"
                        />
                        <div className="relative h-[4px] bg-[#0D1014] border border-[#262C36]">
                          <div
                            className="absolute top-0 bottom-0"
                            style={{ left: `${barStart}%`, width: `${barWidth}%`, backgroundColor: barCol }}
                          />
                          <div
                            className="absolute top-[-1px] bottom-[-1px] w-[1px] bg-[#64748B]"
                            style={{ left: `${zeroPct}%` }}
                          />
                        </div>
                      </div>
                      <span className="font-mono text-[9.5px] text-[#687487] w-[30px] text-right">
                        {joint.maxDeg}°
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>

            <button
              type="button"
              onClick={onResetCycle}
              className="h-[28px] border border-[#262C36] bg-[#191D24] hover:bg-[#232933] text-[11px] font-mono text-[#E6EBF2] flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <RotateCcw className="w-3 h-3" />
              Przywróć synchronizację cyklu
            </button>
          </>
        )}

        {panelTab === 'code' && (
          <div className="flex flex-col gap-2 h-full min-h-[300px]">
            <div className="grid grid-cols-3 border border-[#262C36] shrink-0">
              {(['krl', 'rapid', 'urscript'] as CodeExportFormat[]).map((fmt, i) => (
                <button
                  key={fmt}
                  type="button"
                  onClick={() => setCodeFormat(fmt)}
                  className={`h-[26px] text-[10.5px] font-mono font-semibold cursor-pointer ${
                    i < 2 ? 'border-r border-[#262C36]' : ''
                  } ${
                    codeFormat === fmt
                      ? 'bg-[#E85D04] text-white'
                      : 'bg-[#191D24] text-[#94A0B2] hover:text-[#E6EBF2]'
                  }`}
                >
                  {getExportLabel(fmt)}
                </button>
              ))}
            </div>

            <div className="flex-1 min-h-[200px]">
              <CodeSyntaxView code={generatedCode} />
            </div>

            <div className="grid grid-cols-2 gap-1.5 shrink-0">
              <button
                type="button"
                onClick={handleCopy}
                className="h-[28px] border border-[#262C36] bg-[#191D24] hover:bg-[#232933] text-[11px] font-mono text-[#E6EBF2] flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Copy className="w-3.5 h-3.5" />
                {copied ? 'Skopiowano' : 'Kopiuj'}
              </button>
              <button
                type="button"
                onClick={handleDownload}
                className="h-[28px] bg-[#E85D04] hover:bg-[#F97316] text-white text-[11px] font-mono font-semibold flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                Pobierz .{getExportExtension(codeFormat)}
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Live multi-robot telemetry canvas */}
      <SwarmTelemetryChart />
    </aside>
  );
}
