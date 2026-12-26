import { useEffect, useState } from 'react';
import { Minus, Plus } from 'lucide-react';
import { JOINTS, TOOLS, jointsRadToDeg } from '../kinematics';
import { useRobotStore } from '../store/useRobotStore';
import type { GizmoMode } from '../scene/RobotScene';

interface NumericInputProps {
  value: number;
  decimals?: number;
  onCommit: (val: number) => void;
  ariaLabel: string;
  className?: string;
}

function formatClean(value: number, decimals: number): string {
  const threshold = 0.5 * Math.pow(10, -decimals);
  if (Math.abs(value) < threshold) return (0).toFixed(decimals);
  if (Math.abs(value + 180) < threshold) return (180).toFixed(decimals);
  return value.toFixed(decimals);
}

function NumericInput({ value, decimals = 1, onCommit, ariaLabel, className = '' }: NumericInputProps) {
  const [draft, setDraft] = useState(formatClean(value, decimals));
  const [focused, setFocused] = useState(false);

  useEffect(() => {
    if (!focused) {
      setDraft(formatClean(value, decimals));
    }
  }, [value, decimals, focused]);

  const commit = (raw: string) => {
    const parsed = Number(raw.replace(',', '.'));
    if (Number.isFinite(parsed)) {
      onCommit(parsed);
    } else {
      setDraft(formatClean(value, decimals));
    }
  };

  return (
    <input
      type="text"
      inputMode="decimal"
      aria-label={ariaLabel}
      value={draft}
      onFocus={() => setFocused(true)}
      onChange={(e) => {
        const next = e.target.value;
        setDraft(next);
        const parsed = Number(next.replace(',', '.'));
        if (next.trim() !== '' && next !== '-' && !next.endsWith('.') && Number.isFinite(parsed)) {
          onCommit(parsed);
        }
      }}
      onBlur={() => {
        setFocused(false);
        commit(draft);
      }}
      onKeyDown={(e) => {
        if (e.key === 'Enter') {
          commit(draft);
          (e.currentTarget as HTMLInputElement).blur();
        }
      }}
      className={`h-[24px] px-1.5 bg-[#13171C] border border-[#2B323D] font-mono tabular-nums text-[12px] text-right text-[#F1F5F9] focus:outline-none focus:border-[#EA580C] ${className}`}
    />
  );
}

interface JogTabProps {
  gizmoMode: GizmoMode;
  onChangeGizmoMode: (mode: GizmoMode) => void;
}

const INK_COLORS = ['#3B82F6', '#E6EBF2', '#EF4444', '#22C55E', '#F59E0B'];

export function JogTab({ gizmoMode, onChangeGizmoMode }: JogTabProps) {
  const jogMode = useRobotStore((s) => s.jogMode);
  const setJogMode = useRobotStore((s) => s.setJogMode);
  const activeToolId = useRobotStore((s) => s.activeToolId);
  const toolOn = useRobotStore((s) => s.toolOn);
  const plotterColor = useRobotStore((s) => s.plotterColor);
  const payloadKg = useRobotStore((s) => s.payloadKg);
  const posture = useRobotStore((s) => s.posture);
  const railE1Mm = useRobotStore((s) => s.railE1Mm);
  const positionerE2Deg = useRobotStore((s) => s.positionerE2Deg);
  const showLinearRail = useRobotStore((s) => s.overlays.showLinearRail);
  const showPositioner = useRobotStore((s) => s.overlays.showPositioner);
  const jointsRad = useRobotStore((s) => s.jointsRad);
  const jointLimitsHit = useRobotStore((s) => s.jointLimitsHit);
  const fk = useRobotStore((s) => s.fk);
  const targetPose = useRobotStore((s) => s.targetPose);
  const lastIKStatus = useRobotStore((s) => s.lastIKStatus);
  const lastIKPosErrorMm = useRobotStore((s) => s.lastIKPosErrorMm);
  const lastIKRotErrorDeg = useRobotStore((s) => s.lastIKRotErrorDeg);
  const gripperTarget = useRobotStore((s) => s.gripperTarget);
  const gamepadConnected = useRobotStore((s) => s.gamepadConnected);

  const setJointDeg = useRobotStore((s) => s.setJointDeg);
  const nudgeJointDeg = useRobotStore((s) => s.nudgeJointDeg);
  const applyCartesianTarget = useRobotStore((s) => s.applyCartesianTarget);
  const setGripper = useRobotStore((s) => s.setGripper);
  const setToolOn = useRobotStore((s) => s.setToolOn);
  const setPlotterColor = useRobotStore((s) => s.setPlotterColor);
  const setPayloadKg = useRobotStore((s) => s.setPayloadKg);
  const setPosture = useRobotStore((s) => s.setPosture);
  const setRailE1Mm = useRobotStore((s) => s.setRailE1Mm);
  const setPositionerE2Deg = useRobotStore((s) => s.setPositionerE2Deg);
  const setProgramState = useRobotStore((s) => s.setProgramState);

  const tool = TOOLS[activeToolId];
  const jointsDeg = jointsRadToDeg(jointsRad);

  const pauseIfPlaying = () => {
    const st = useRobotStore.getState();
    if (st.programState === 'playing') setProgramState('paused');
  };

  const handleCartesianChange = (key: keyof typeof targetPose, val: number) => {
    pauseIfPlaying();
    applyCartesianTarget({ ...targetPose, [key]: val }, { allowRestarts: true, fromGizmo: false });
  };

  const ikStatusText =
    lastIKStatus === 'reached'
      ? 'Osiągnięto'
      : lastIKStatus === 'joint_limit'
        ? 'Limit mechaniczny osi'
        : 'Poza zasięgiem roboczym';

  const [tx, ty, tz] = fk.tcpPosition;
  const { roll: tr, pitch: tp, yaw: tyaw } = fk.tcpRpyDeg;

  return (
    <div className="flex flex-col gap-2.5">
      {/* Compact live TCP Readout Matrix (always visible for HMI precision) */}
      <div className="border border-[#2B323D] bg-[#13171C] p-2">
        <div className="flex items-center justify-between text-[9.5px] font-mono uppercase tracking-wider text-[#8B95A5] mb-1">
          <span>Pozycja TCP</span>
          <span className="text-[#60A5FA]">{tool.shortName}</span>
        </div>
        <div className="grid grid-cols-3 gap-1 font-mono tabular-nums text-[11px]">
          <div className="bg-[#171B21] border border-[#232933] px-1.5 py-0.5 flex justify-between">
            <span className="text-[#F87171]">X</span>
            <span className="text-[#E6EBF2]">{tx.toFixed(1)}</span>
          </div>
          <div className="bg-[#171B21] border border-[#232933] px-1.5 py-0.5 flex justify-between">
            <span className="text-[#4ADE80]">Y</span>
            <span className="text-[#E6EBF2]">{ty.toFixed(1)}</span>
          </div>
          <div className="bg-[#171B21] border border-[#232933] px-1.5 py-0.5 flex justify-between">
            <span className="text-[#60A5FA]">Z</span>
            <span className="text-[#E6EBF2]">{tz.toFixed(1)}</span>
          </div>
          <div className="bg-[#171B21] border border-[#232933] px-1.5 py-0.5 flex justify-between">
            <span className="text-[#8B95A5]">R</span>
            <span className="text-[#CBD5E1]">{formatClean(tr, 1)}°</span>
          </div>
          <div className="bg-[#171B21] border border-[#232933] px-1.5 py-0.5 flex justify-between">
            <span className="text-[#8B95A5]">P</span>
            <span className="text-[#CBD5E1]">{formatClean(tp, 1)}°</span>
          </div>
          <div className="bg-[#171B21] border border-[#232933] px-1.5 py-0.5 flex justify-between">
            <span className="text-[#8B95A5]">Y</span>
            <span className="text-[#CBD5E1]">{formatClean(tyaw, 1)}°</span>
          </div>
        </div>
      </div>

      {/* Mode selector */}
      <div className="grid grid-cols-2 border border-[#2B323D]">
        <button
          type="button"
          onClick={() => setJogMode('joints')}
          className={`h-[30px] text-[11.5px] font-mono font-semibold border-r border-[#2B323D] cursor-pointer transition-colors ${
            jogMode === 'joints'
              ? 'bg-[#EA580C] text-white'
              : 'bg-[#1E232B] text-[#94A0B2] hover:text-[#E6EBF2] hover:bg-[#262D38]'
          }`}
        >
          Osie (J1–J6)
        </button>
        <button
          type="button"
          onClick={() => setJogMode('cartesian')}
          className={`h-[30px] text-[11.5px] font-mono font-semibold cursor-pointer transition-colors ${
            jogMode === 'cartesian'
              ? 'bg-[#3B82F6] text-white'
              : 'bg-[#1E232B] text-[#94A0B2] hover:text-[#E6EBF2] hover:bg-[#262D38]'
          }`}
        >
          Kartezjański
        </button>
      </div>

      {jogMode === 'joints' ? (
        <div className="flex flex-col divide-y divide-[#2B323D] border border-[#2B323D] bg-[#1E232B]">
          {JOINTS.map((joint, idx) => {
            const valDeg = jointsDeg[idx] ?? 0;
            const atLimit = jointLimitsHit[idx] ?? false;
            const span = Math.max(1, joint.maxDeg - joint.minDeg);
            const pct = Math.max(0, Math.min(100, ((valDeg - joint.minDeg) / span) * 100));
            const zeroPct = Math.max(0, Math.min(100, ((0 - joint.minDeg) / span) * 100));
            const barStart = Math.min(pct, zeroPct);
            const barWidth = Math.max(1.5, Math.abs(pct - zeroPct));
            const distToEdge = Math.min(Math.abs(valDeg - joint.minDeg), Math.abs(joint.maxDeg - valDeg));
            const nearEdge = distToEdge <= span * 0.08;
            const barColor = atLimit ? '#EF4444' : nearEdge ? '#F59E0B' : '#EA580C';

            return (
              <div key={joint.name} className="p-2 flex flex-col gap-1">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-baseline gap-1.5 min-w-0">
                    <span className={`font-mono font-bold text-[12px] ${atLimit ? 'text-[#F87171]' : nearEdge ? 'text-[#FBBF24]' : 'text-[#F1F5F9]'}`}>
                      {joint.name}
                    </span>
                    <span className="text-[10.5px] text-[#8B95A5] truncate">{joint.label}</span>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      title={`${joint.name} -1° (Shift: -5°)`}
                      onClick={(e) => {
                        pauseIfPlaying();
                        nudgeJointDeg(idx, e.shiftKey ? -5 : -1);
                      }}
                      className="w-[22px] h-[24px] flex items-center justify-center border border-[#2B323D] bg-[#13171C] text-[#CBD5E1] hover:bg-[#262D38] cursor-pointer"
                    >
                      <Minus className="w-3 h-3" />
                    </button>
                    <NumericInput
                      ariaLabel={`${joint.name} kąt w stopniach`}
                      value={valDeg}
                      decimals={1}
                      onCommit={(v) => {
                        pauseIfPlaying();
                        setJointDeg(idx, v);
                      }}
                      className="w-[56px]"
                    />
                    <button
                      type="button"
                      title={`${joint.name} +1° (Shift: +5°)`}
                      onClick={(e) => {
                        pauseIfPlaying();
                        nudgeJointDeg(idx, e.shiftKey ? 5 : 1);
                      }}
                      className="w-[22px] h-[24px] flex items-center justify-center border border-[#2B323D] bg-[#13171C] text-[#CBD5E1] hover:bg-[#262D38] cursor-pointer"
                    >
                      <Plus className="w-3 h-3" />
                    </button>
                  </div>
                </div>

                {/* Readable work-range utilization bar */}
                <div className="flex items-center gap-2">
                  <span className="font-mono tabular-nums text-[9.5px] text-[#687487] w-[34px]">{joint.minDeg}°</span>
                  <div className="flex-1 flex flex-col gap-0.5">
                    <input
                      type="range"
                      aria-label={`Suwak ${joint.name}`}
                      min={joint.minDeg}
                      max={joint.maxDeg}
                      step={0.5}
                      value={valDeg}
                      onChange={(e) => {
                        pauseIfPlaying();
                        setJointDeg(idx, Number(e.target.value));
                      }}
                      className="eng-slider accent flex-1 h-[14px]"
                    />
                    <div className="relative h-[4px] w-full bg-[#13171C] border border-[#2B323D]">
                      <div
                        className="absolute top-0 bottom-0"
                        style={{ left: `${barStart}%`, width: `${barWidth}%`, backgroundColor: barColor }}
                      />
                      <div
                        className="absolute top-[-1px] bottom-[-1px] w-[1px] bg-[#64748B]"
                        style={{ left: `${zeroPct}%` }}
                      />
                    </div>
                  </div>
                  <span className="font-mono tabular-nums text-[9.5px] text-[#687487] w-[34px] text-right">{joint.maxDeg}°</span>
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        <div className="flex flex-col gap-2.5">
          <div className="grid grid-cols-2 border border-[#2B323D]">
            <button
              type="button"
              onClick={() => onChangeGizmoMode('translate')}
              className={`h-[26px] text-[11px] font-mono border-r border-[#2B323D] cursor-pointer ${
                gizmoMode === 'translate' ? 'bg-[#3B82F6] text-white font-semibold' : 'bg-[#1E232B] text-[#94A0B2]'
              }`}
            >
              Przesuwanie
            </button>
            <button
              type="button"
              onClick={() => onChangeGizmoMode('rotate')}
              className={`h-[26px] text-[11px] font-mono cursor-pointer ${
                gizmoMode === 'rotate' ? 'bg-[#3B82F6] text-white font-semibold' : 'bg-[#1E232B] text-[#94A0B2]'
              }`}
            >
              Obrót
            </button>
          </div>

          <div className="border border-[#2B323D] bg-[#1E232B] divide-y divide-[#2B323D]">
            <div className="px-2.5 py-1 bg-[#13171C] text-[10px] font-mono text-[#8B95A5] uppercase tracking-wider">
              Pozycja celu TCP (offset {tool.tcpOffsetZ} mm)
            </div>
            {(['x', 'y', 'z'] as const).map((axis) => (
              <div key={axis} className="px-2.5 py-1.5 flex items-center justify-between gap-2">
                <span className={`font-mono font-bold text-[12px] uppercase w-[30px] ${axis === 'x' ? 'text-[#F87171]' : axis === 'y' ? 'text-[#4ADE80]' : 'text-[#60A5FA]'}`}>{axis}</span>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => handleCartesianChange(axis, targetPose[axis] - 10)}
                    className="w-[24px] h-[24px] flex items-center justify-center border border-[#2B323D] bg-[#13171C] text-[#CBD5E1] hover:bg-[#262D38] cursor-pointer"
                  >
                    <Minus className="w-3 h-3" />
                  </button>
                  <NumericInput
                    ariaLabel={`Cel ${axis} mm`}
                    value={targetPose[axis]}
                    decimals={1}
                    onCommit={(v) => handleCartesianChange(axis, v)}
                    className="w-[78px]"
                  />
                  <button
                    type="button"
                    onClick={() => handleCartesianChange(axis, targetPose[axis] + 10)}
                    className="w-[24px] h-[24px] flex items-center justify-center border border-[#2B323D] bg-[#13171C] text-[#CBD5E1] hover:bg-[#262D38] cursor-pointer"
                  >
                    <Plus className="w-3 h-3" />
                  </button>
                  <span className="font-mono text-[10.5px] text-[#687487] w-[20px] text-right">mm</span>
                </div>
              </div>
            ))}
          </div>

          <div className="border border-[#2B323D] bg-[#1E232B] divide-y divide-[#2B323D]">
            <div className="px-2.5 py-1 bg-[#13171C] text-[10px] font-mono text-[#8B95A5] uppercase tracking-wider">
              Orientacja narzędzia (°)
            </div>
            {(['roll', 'pitch', 'yaw'] as const).map((axis) => (
              <div key={axis} className="px-2.5 py-1.5 flex items-center justify-between gap-2">
                <span className="font-mono font-semibold text-[11.5px] text-[#CBD5E1] capitalize w-[38px]">{axis}</span>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => handleCartesianChange(axis, targetPose[axis] - 5)}
                    className="w-[24px] h-[24px] flex items-center justify-center border border-[#2B323D] bg-[#13171C] text-[#CBD5E1] hover:bg-[#262D38] cursor-pointer"
                  >
                    <Minus className="w-3 h-3" />
                  </button>
                  <NumericInput
                    ariaLabel={`Orientacja ${axis} stopnie`}
                    value={targetPose[axis]}
                    decimals={1}
                    onCommit={(v) => handleCartesianChange(axis, v)}
                    className="w-[78px]"
                  />
                  <button
                    type="button"
                    onClick={() => handleCartesianChange(axis, targetPose[axis] + 5)}
                    className="w-[24px] h-[24px] flex items-center justify-center border border-[#2B323D] bg-[#13171C] text-[#CBD5E1] hover:bg-[#262D38] cursor-pointer"
                  >
                    <Plus className="w-3 h-3" />
                  </button>
                  <span className="font-mono text-[10.5px] text-[#687487] w-[14px] text-right">°</span>
                </div>
              </div>
            ))}
          </div>

          <div className="border border-[#2B323D] bg-[#13171C] px-2.5 py-1.5 text-[11px] flex flex-col gap-0.5">
            <div className="flex justify-between">
              <span className="text-[#8B95A5]">Solver IK (DLS)</span>
              <span className={`font-mono font-semibold ${lastIKStatus === 'reached' ? 'text-[#4ADE80]' : 'text-[#FBBF24]'}`}>
                {ikStatusText}
              </span>
            </div>
            <div className="flex justify-between font-mono tabular-nums text-[#8B95A5]">
              <span>Błąd poz. / orient.</span>
              <span className="text-[#E6EBF2]">
                {lastIKPosErrorMm.toFixed(2)} mm / {lastIKRotErrorDeg.toFixed(2)}°
              </span>
            </div>
          </div>

          {/* Posture Bias (Elbow Up/Down & Wrist Flip/No-Flip) */}
          <div className="border border-[#2B323D] bg-[#1E232B] p-2 flex flex-col gap-1.5 text-[10.5px]">
            <span className="text-[#8B95A5] font-mono uppercase tracking-wider">Konfiguracja IK</span>
            <div className="grid grid-cols-3 border border-[#2B323D]">
              {(['auto', 'up', 'down'] as const).map((el, i) => (
                <button key={el} type="button" onClick={() => { setPosture({ elbow: el }); handleCartesianChange('x', targetPose.x); }} className={`h-[22px] font-mono cursor-pointer ${i < 2 ? 'border-r border-[#2B323D]' : ''} ${posture.elbow === el ? 'bg-[#3B82F6] text-white font-semibold' : 'bg-[#13171C] text-[#94A0B2]'}`}>
                  {el === 'auto' ? 'Auto' : el === 'up' ? 'Łokieć ↑' : 'Łokieć ↓'}
                </button>
              ))}
            </div>
            <div className="grid grid-cols-3 border border-[#2B323D]">
              {(['auto', 'noflip', 'flip'] as const).map((wr, i) => (
                <button key={wr} type="button" onClick={() => { setPosture({ wrist: wr }); handleCartesianChange('x', targetPose.x); }} className={`h-[22px] font-mono cursor-pointer ${i < 2 ? 'border-r border-[#2B323D]' : ''} ${posture.wrist === wr ? 'bg-[#3B82F6] text-white font-semibold' : 'bg-[#13171C] text-[#94A0B2]'}`}>
                  {wr === 'auto' ? 'Auto' : wr === 'noflip' ? 'No-Flip' : 'Flip'}
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* External Axes sliders (shown when enabled in Scene tab or preset) */}
      {(showLinearRail || showPositioner) && (
        <div className="border border-[#2B323D] bg-[#1E232B] p-2 flex flex-col gap-1.5 text-[11px]">
          <span className="text-[10px] font-mono text-[#8B95A5] uppercase tracking-wider">Osie zewnętrzne</span>
          {showLinearRail && (
            <div className="flex items-center gap-2">
              <span className="font-mono font-semibold text-[#F1F5F9] w-[22px]">E1</span>
              <input type="range" min={0} max={900} step={5} value={railE1Mm} onChange={(e) => setRailE1Mm(Number(e.target.value))} className="eng-slider accent flex-1" />
              <span className="font-mono tabular-nums text-[10.5px] text-[#E6EBF2] w-[50px] text-right">{Math.round(railE1Mm)} mm</span>
            </div>
          )}
          {showPositioner && (
            <div className="flex items-center gap-2">
              <span className="font-mono font-semibold text-[#F1F5F9] w-[22px]">E2</span>
              <input type="range" min={-180} max={180} step={5} value={positionerE2Deg} onChange={(e) => setPositionerE2Deg(Number(e.target.value))} className="eng-slider accent flex-1" />
              <span className="font-mono tabular-nums text-[10.5px] text-[#E6EBF2] w-[42px] text-right">{Math.round(positionerE2Deg)}°</span>
            </div>
          )}
        </div>
      )}

      {/* Payload Mass */}
      <div className="border border-[#2B323D] bg-[#1E232B] px-2.5 py-1.5 flex items-center justify-between gap-2 text-[11px]">
        <span className="text-[#94A0B2] whitespace-nowrap">Ładunek (Payload)</span>
        <div className="flex items-center gap-1.5 shrink-0">
          <input type="range" min={0} max={10} step={0.5} value={payloadKg} onChange={(e) => setPayloadKg(Number(e.target.value))} className="eng-slider w-[72px]" />
          <span className="font-mono tabular-nums text-[#E6EBF2] whitespace-nowrap min-w-[46px] text-right">{payloadKg.toFixed(1)} kg</span>
        </div>
      </div>

      {/* Active Tool control */}
      <div className="flex flex-col gap-1">
        <span className="text-[10px] font-mono text-[#8B95A5] uppercase tracking-wider">{tool.name}</span>
        {tool.isPickTool ? (
          <div className="grid grid-cols-2 border border-[#2B323D]">
            <button
              type="button"
              onClick={() => setGripper('open')}
              className={`h-[30px] text-[11.5px] font-medium border-r border-[#2B323D] cursor-pointer ${
                gripperTarget === 'open' ? 'bg-[#EA580C] text-white' : 'bg-[#1E232B] text-[#94A0B2] hover:text-[#E6EBF2]'
              }`}
            >
              {tool.offLabel}
            </button>
            <button
              type="button"
              onClick={() => setGripper('close')}
              className={`h-[30px] text-[11.5px] font-medium cursor-pointer ${
                gripperTarget === 'close' ? 'bg-[#EA580C] text-white' : 'bg-[#1E232B] text-[#94A0B2] hover:text-[#E6EBF2]'
              }`}
            >
              {tool.onLabel}
            </button>
          </div>
        ) : (
          <div className="flex flex-col gap-1.5">
            <div className="grid grid-cols-2 border border-[#2B323D]">
              <button
                type="button"
                onClick={() => setToolOn(false)}
                className={`h-[30px] text-[11.5px] font-medium border-r border-[#2B323D] cursor-pointer ${
                  !toolOn ? 'bg-[#EA580C] text-white' : 'bg-[#1E232B] text-[#94A0B2]'
                }`}
              >
                {tool.offLabel}
              </button>
              <button
                type="button"
                onClick={() => setToolOn(true)}
                className={`h-[30px] text-[11.5px] font-medium cursor-pointer ${
                  toolOn ? 'bg-[#EA580C] text-white' : 'bg-[#1E232B] text-[#94A0B2]'
                }`}
              >
                {tool.onLabel}
              </button>
            </div>
            {activeToolId === 'plotter' && (
              <div className="flex items-center justify-between border border-[#2B323D] px-2 py-1 bg-[#1E232B]">
                <span className="text-[11px] text-[#94A0B2]">Kolor pisaka</span>
                <div className="flex items-center gap-1.5">
                  {INK_COLORS.map((hex) => (
                    <button
                      key={hex}
                      type="button"
                      aria-label={`Kolor ${hex}`}
                      onClick={() => setPlotterColor(hex)}
                      className={`w-4 h-4 border cursor-pointer ${
                        plotterColor === hex ? 'border-white scale-110' : 'border-[#333C4A]'
                      }`}
                      style={{ backgroundColor: hex }}
                    />
                  ))}
                </div>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Concise Keyboard / Gamepad info */}
      <div className="border border-[#2B323D] bg-[#13171C] px-2.5 py-1.5 text-[10px] font-mono text-[#687487] flex flex-col gap-0.5">
        <div>Klawiatura: W/S (±X) • A/D (±Y) • Q/E (±Z)</div>
        <div>Gamepad: {gamepadConnected ? 'Połączono (L/R analog + RT/LT)' : 'Nie wykryto'}</div>
      </div>
    </div>
  );
}
