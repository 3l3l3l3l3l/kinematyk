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
      className={`h-[24px] px-1.5 bg-[#F8F9FA] border border-[#E2E8F0] font-mono tabular-nums text-[12px] text-right text-[#0F172A] focus:outline-none focus:border-[#2563EB] ${className}`}
    />
  );
}

interface JogTabProps {
  gizmoMode: GizmoMode;
  onChangeGizmoMode: (mode: GizmoMode) => void;
}

const INK_COLORS = ['#2563EB', '#0F172A', '#DC2626', '#16A34A', '#D97706'];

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

  return (
    <div className="flex flex-col gap-3">
      {/* Mode selector */}
      <div className="grid grid-cols-2 border border-[#E2E8F0]">
        <button
          type="button"
          onClick={() => setJogMode('joints')}
          className={`h-[30px] text-[12px] font-medium border-r border-[#E2E8F0] cursor-pointer ${
            jogMode === 'joints'
              ? 'bg-[#2563EB] text-white'
              : 'bg-white text-[#64748B] hover:text-[#0F172A] hover:bg-[#F8F9FA]'
          }`}
        >
          Osie (J1–J6)
        </button>
        <button
          type="button"
          onClick={() => setJogMode('cartesian')}
          className={`h-[30px] text-[12px] font-medium cursor-pointer ${
            jogMode === 'cartesian'
              ? 'bg-[#2563EB] text-white'
              : 'bg-white text-[#64748B] hover:text-[#0F172A] hover:bg-[#F8F9FA]'
          }`}
        >
          Kartezjański (TCP)
        </button>
      </div>

      {jogMode === 'joints' ? (
        <div className="flex flex-col divide-y divide-[#E2E8F0] border border-[#E2E8F0] bg-white">
          {JOINTS.map((joint, idx) => {
            const valDeg = jointsDeg[idx] ?? 0;
            const atLimit = jointLimitsHit[idx] ?? false;

            return (
              <div key={joint.name} className="p-2 flex flex-col gap-1">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-baseline gap-1.5 min-w-0">
                    <span className={`font-mono font-semibold text-[12px] ${atLimit ? 'text-[#B45309]' : 'text-[#0F172A]'}`}>
                      {joint.name}
                    </span>
                    <span className="text-[11px] text-[#64748B] truncate">{joint.label}</span>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      title={`${joint.name} -1° (Shift: -5°)`}
                      onClick={(e) => {
                        pauseIfPlaying();
                        nudgeJointDeg(idx, e.shiftKey ? -5 : -1);
                      }}
                      className="w-[22px] h-[24px] flex items-center justify-center border border-[#E2E8F0] bg-[#F8F9FA] hover:bg-[#E2E8F0] cursor-pointer"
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
                      className="w-[22px] h-[24px] flex items-center justify-center border border-[#E2E8F0] bg-[#F8F9FA] hover:bg-[#E2E8F0] cursor-pointer"
                    >
                      <Plus className="w-3 h-3" />
                    </button>
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  <span className="font-mono tabular-nums text-[10px] text-[#64748B] w-[34px]">{joint.minDeg}°</span>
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
                    className="eng-slider flex-1"
                  />
                  <span className="font-mono tabular-nums text-[10px] text-[#64748B] w-[34px] text-right">{joint.maxDeg}°</span>
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        <div className="flex flex-col gap-2.5">
          <div className="grid grid-cols-2 border border-[#E2E8F0]">
            <button
              type="button"
              onClick={() => onChangeGizmoMode('translate')}
              className={`h-[26px] text-[11.5px] border-r border-[#E2E8F0] cursor-pointer ${
                gizmoMode === 'translate' ? 'bg-[#2563EB] text-white' : 'bg-white text-[#64748B]'
              }`}
            >
              Przesuwanie
            </button>
            <button
              type="button"
              onClick={() => onChangeGizmoMode('rotate')}
              className={`h-[26px] text-[11.5px] cursor-pointer ${
                gizmoMode === 'rotate' ? 'bg-[#2563EB] text-white' : 'bg-white text-[#64748B]'
              }`}
            >
              Obrót
            </button>
          </div>

          <div className="border border-[#E2E8F0] bg-white divide-y divide-[#E2E8F0]">
            <div className="px-2.5 py-1 bg-[#F8F9FA] text-[10.5px] text-[#64748B] uppercase tracking-wider">
              Pozycja celu TCP (offset {tool.tcpOffsetZ} mm)
            </div>
            {(['x', 'y', 'z'] as const).map((axis) => (
              <div key={axis} className="px-2.5 py-1.5 flex items-center justify-between gap-2">
                <span className="font-mono font-semibold text-[12px] uppercase w-[30px]">{axis}</span>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => handleCartesianChange(axis, targetPose[axis] - 10)}
                    className="w-[24px] h-[24px] flex items-center justify-center border border-[#E2E8F0] bg-[#F8F9FA] hover:bg-[#E2E8F0] cursor-pointer"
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
                    className="w-[24px] h-[24px] flex items-center justify-center border border-[#E2E8F0] bg-[#F8F9FA] hover:bg-[#E2E8F0] cursor-pointer"
                  >
                    <Plus className="w-3 h-3" />
                  </button>
                  <span className="font-mono text-[11px] text-[#64748B] w-[20px] text-right">mm</span>
                </div>
              </div>
            ))}
          </div>

          <div className="border border-[#E2E8F0] bg-white divide-y divide-[#E2E8F0]">
            <div className="px-2.5 py-1 bg-[#F8F9FA] text-[10.5px] text-[#64748B] uppercase tracking-wider">
              Orientacja narzędzia (°)
            </div>
            {(['roll', 'pitch', 'yaw'] as const).map((axis) => (
              <div key={axis} className="px-2.5 py-1.5 flex items-center justify-between gap-2">
                <span className="font-mono font-semibold text-[11.5px] capitalize w-[38px]">{axis}</span>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => handleCartesianChange(axis, targetPose[axis] - 5)}
                    className="w-[24px] h-[24px] flex items-center justify-center border border-[#E2E8F0] bg-[#F8F9FA] hover:bg-[#E2E8F0] cursor-pointer"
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
                    className="w-[24px] h-[24px] flex items-center justify-center border border-[#E2E8F0] bg-[#F8F9FA] hover:bg-[#E2E8F0] cursor-pointer"
                  >
                    <Plus className="w-3 h-3" />
                  </button>
                  <span className="font-mono text-[11px] text-[#64748B] w-[14px] text-right">°</span>
                </div>
              </div>
            ))}
          </div>

          <div className="border border-[#E2E8F0] bg-[#F8F9FA] px-2.5 py-1.5 text-[11px] flex flex-col gap-0.5">
            <div className="flex justify-between">
              <span className="text-[#64748B]">Solver IK (DLS)</span>
              <span className={`font-mono font-medium ${lastIKStatus === 'reached' ? 'text-[#0F172A]' : 'text-[#B45309]'}`}>
                {ikStatusText}
              </span>
            </div>
            <div className="flex justify-between font-mono tabular-nums text-[#64748B]">
              <span>Błąd poz. / orient.</span>
              <span className="text-[#0F172A]">
                {lastIKPosErrorMm.toFixed(2)} mm / {lastIKRotErrorDeg.toFixed(2)}°
              </span>
            </div>
          </div>

          {/* Posture Bias (Elbow Up/Down & Wrist Flip/No-Flip) */}
          <div className="border border-[#E2E8F0] bg-white p-2 flex flex-col gap-1.5 text-[10.5px]">
            <span className="text-[#64748B] uppercase tracking-wider">Konfiguracja IK</span>
            <div className="grid grid-cols-3 border border-[#E2E8F0]">
              {(['auto', 'up', 'down'] as const).map((el, i) => (
                <button key={el} type="button" onClick={() => { setPosture({ elbow: el }); handleCartesianChange('x', targetPose.x); }} className={`h-[22px] cursor-pointer ${i < 2 ? 'border-r border-[#E2E8F0]' : ''} ${posture.elbow === el ? 'bg-[#2563EB] text-white' : 'bg-[#F8F9FA] text-[#64748B]'}`}>
                  {el === 'auto' ? 'Auto' : el === 'up' ? 'Łokieć ↑' : 'Łokieć ↓'}
                </button>
              ))}
            </div>
            <div className="grid grid-cols-3 border border-[#E2E8F0]">
              {(['auto', 'noflip', 'flip'] as const).map((wr, i) => (
                <button key={wr} type="button" onClick={() => { setPosture({ wrist: wr }); handleCartesianChange('x', targetPose.x); }} className={`h-[22px] cursor-pointer ${i < 2 ? 'border-r border-[#E2E8F0]' : ''} ${posture.wrist === wr ? 'bg-[#2563EB] text-white' : 'bg-[#F8F9FA] text-[#64748B]'}`}>
                  {wr === 'auto' ? 'Auto' : wr === 'noflip' ? 'No-Flip' : 'Flip'}
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* External Axes sliders (shown when enabled in Scene tab or preset) */}
      {(showLinearRail || showPositioner) && (
        <div className="border border-[#E2E8F0] bg-white p-2 flex flex-col gap-1.5 text-[11px]">
          <span className="text-[10.5px] text-[#64748B] uppercase tracking-wider">Osie zewnętrzne</span>
          {showLinearRail && (
            <div className="flex items-center gap-2">
              <span className="font-mono font-semibold w-[22px]">E1</span>
              <input type="range" min={0} max={900} step={5} value={railE1Mm} onChange={(e) => setRailE1Mm(Number(e.target.value))} className="eng-slider accent flex-1" />
              <span className="font-mono tabular-nums text-[10.5px] w-[50px] text-right">{Math.round(railE1Mm)} mm</span>
            </div>
          )}
          {showPositioner && (
            <div className="flex items-center gap-2">
              <span className="font-mono font-semibold w-[22px]">E2</span>
              <input type="range" min={-180} max={180} step={5} value={positionerE2Deg} onChange={(e) => setPositionerE2Deg(Number(e.target.value))} className="eng-slider accent flex-1" />
              <span className="font-mono tabular-nums text-[10.5px] w-[42px] text-right">{Math.round(positionerE2Deg)}°</span>
            </div>
          )}
        </div>
      )}

      {/* Payload Mass */}
      <div className="border border-[#E2E8F0] bg-white px-2.5 py-1.5 flex items-center justify-between gap-2 text-[11px]">
        <span className="text-[#64748B]">Ładunek (Payload)</span>
        <div className="flex items-center gap-1.5">
          <input type="range" min={0} max={10} step={0.5} value={payloadKg} onChange={(e) => setPayloadKg(Number(e.target.value))} className="eng-slider w-[72px]" />
          <span className="font-mono tabular-nums w-[40px] text-right">{payloadKg.toFixed(1)} kg</span>
        </div>
      </div>

      {/* Active Tool control */}
      <div className="flex flex-col gap-1">
        <span className="text-[10.5px] text-[#64748B] uppercase tracking-wider">{tool.name}</span>
        {tool.isPickTool ? (
          <div className="grid grid-cols-2 border border-[#E2E8F0]">
            <button
              type="button"
              onClick={() => setGripper('open')}
              className={`h-[30px] text-[12px] font-medium border-r border-[#E2E8F0] cursor-pointer ${
                gripperTarget === 'open' ? 'bg-[#2563EB] text-white' : 'bg-white text-[#64748B]'
              }`}
            >
              {tool.offLabel}
            </button>
            <button
              type="button"
              onClick={() => setGripper('close')}
              className={`h-[30px] text-[12px] font-medium cursor-pointer ${
                gripperTarget === 'close' ? 'bg-[#2563EB] text-white' : 'bg-white text-[#64748B]'
              }`}
            >
              {tool.onLabel}
            </button>
          </div>
        ) : (
          <div className="flex flex-col gap-1.5">
            <div className="grid grid-cols-2 border border-[#E2E8F0]">
              <button
                type="button"
                onClick={() => setToolOn(false)}
                className={`h-[30px] text-[12px] font-medium border-r border-[#E2E8F0] cursor-pointer ${
                  !toolOn ? 'bg-[#2563EB] text-white' : 'bg-white text-[#64748B]'
                }`}
              >
                {tool.offLabel}
              </button>
              <button
                type="button"
                onClick={() => setToolOn(true)}
                className={`h-[30px] text-[12px] font-medium cursor-pointer ${
                  toolOn ? 'bg-[#2563EB] text-white' : 'bg-white text-[#64748B]'
                }`}
              >
                {tool.onLabel}
              </button>
            </div>
            {activeToolId === 'plotter' && (
              <div className="flex items-center justify-between border border-[#E2E8F0] px-2 py-1 bg-white">
                <span className="text-[11px] text-[#64748B]">Kolor pisaka</span>
                <div className="flex items-center gap-1.5">
                  {INK_COLORS.map((hex) => (
                    <button
                      key={hex}
                      type="button"
                      aria-label={`Kolor ${hex}`}
                      onClick={() => setPlotterColor(hex)}
                      className={`w-4 h-4 border cursor-pointer ${
                        plotterColor === hex ? 'border-[#0F172A] scale-110' : 'border-[#CBD5E1]'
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
      <div className="border border-[#E2E8F0] bg-[#F8F9FA] px-2.5 py-1.5 text-[10.5px] font-mono text-[#64748B] flex flex-col gap-0.5">
        <div>Klawiatura: W/S (±X) • A/D (±Y) • Q/E (±Z)</div>
        <div>Gamepad: {gamepadConnected ? 'Połączono (L/R analog + RT/LT)' : 'Nie wykryto'}</div>
      </div>
    </div>
  );
}
