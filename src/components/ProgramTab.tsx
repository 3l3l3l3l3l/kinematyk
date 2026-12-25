import { useEffect, useState } from 'react';
import { ArrowDown, ArrowUp, Plus, Route, Trash2 } from 'lucide-react';
import {
  type ContourTemplateId,
  generatePalletizingSteps,
  getContourTemplate,
  parseSvgContent,
  polylinesToRobotSteps,
} from '../kinematics';
import { useRobotStore } from '../store/useRobotStore';
import { type ProgramStep, type StepType, parseProgramText, stepsToText } from '../types/program';

type ProgramView = 'list' | 'code' | 'pallet' | 'contour';

export function ProgramTab() {
  const [viewMode, setViewMode] = useState<ProgramView>('list');
  const [codeDraft, setCodeDraft] = useState('');
  const [parseErrors, setParseErrors] = useState<string[]>([]);
  const [rrtFrom, setRrtFrom] = useState(1);
  const [rrtTo, setRrtTo] = useState(2);

  // Palletizer form state
  const [palCols, setPalCols] = useState(2);
  const [palRows, setPalRows] = useState(2);
  const [palLayers, setPalLayers] = useState(1);
  const [palSpacingX, setPalSpacingX] = useState(90);
  const [palSpacingY, setPalSpacingY] = useState(90);
  const [palLayerH, setPalLayerH] = useState(50);
  const [palPickX, setPalPickX] = useState(330);
  const [palPickY, setPalPickY] = useState(-170);
  const [palPickZ, setPalPickZ] = useState(46);
  const [palOrgX, setPalOrgX] = useState(340);
  const [palOrgY, setPalOrgY] = useState(140);
  const [palOrgZ, setPalOrgZ] = useState(39);
  const [palWaitSensor, setPalWaitSensor] = useState(true);

  const [contourTpl, setContourTpl] = useState<ContourTemplateId>('bracket');
  const [svgInput, setSvgInput] = useState('');
  const [contourError, setContourError] = useState<string | null>(null);

  const steps = useRobotStore((s) => s.steps);
  const activeStepIndex = useRobotStore((s) => s.activeStepIndex);
  const programState = useRobotStore((s) => s.programState);
  const programError = useRobotStore((s) => s.programError);
  const activeToolId = useRobotStore((s) => s.activeToolId);
  const rrtStatus = useRobotStore((s) => s.rrtStatus);

  const addCurrentPointStep = useRobotStore((s) => s.addCurrentPointStep);
  const addSpecialStep = useRobotStore((s) => s.addSpecialStep);
  const updateStep = useRobotStore((s) => s.updateStep);
  const removeStep = useRobotStore((s) => s.removeStep);
  const moveStep = useRobotStore((s) => s.moveStep);
  const replaceSteps = useRobotStore((s) => s.replaceSteps);
  const setHoveredStepIndex = useRobotStore((s) => s.setHoveredStepIndex);
  const clearProcessMarks = useRobotStore((s) => s.clearProcessMarks);
  const planRRTInsert = useRobotStore((s) => s.planRRTInsert);
  const clearRRTPreview = useRobotStore((s) => s.clearRRTPreview);

  useEffect(() => {
    if (viewMode === 'code') {
      setCodeDraft(stepsToText(steps));
      setParseErrors([]);
    }
  }, [viewMode, steps]);

  useEffect(() => () => setHoveredStepIndex(null), [setHoveredStepIndex]);

  const handleApplyCode = () => {
    const res = parseProgramText(codeDraft);
    if (res.errors.length > 0) {
      setParseErrors(res.errors);
      return;
    }
    setParseErrors([]);
    replaceSteps(res.steps);
  };

  const handleGeneratePallet = () => {
    const raw = generatePalletizingSteps({
      pickPosition: [palPickX, palPickY, palPickZ],
      palletOrigin: [palOrgX, palOrgY, palOrgZ],
      cols: palCols, rows: palRows, layers: palLayers,
      spacingX: palSpacingX, spacingY: palSpacingY, layerHeight: palLayerH,
      approachHeight: 130, waitSensor: palWaitSensor, speedPtp: 100, speedLin: 58,
    });
    replaceSteps(raw.map((s, idx) => ({ ...s, id: `pal-${Date.now()}-${idx}` })), `Paletyzacja ${palCols}×${palRows}×${palLayers}`);
    setViewMode('list');
  };

  const handleGenerateContour = (useCustomSvg: boolean) => {
    const polylines = useCustomSvg ? parseSvgContent(svgInput) : getContourTemplate(contourTpl);
    if (polylines.length === 0) {
      setContourError('Nie znaleziono ścieżek SVG.');
      return;
    }
    setContourError(null);
    const workZ = activeToolId === 'welder' ? 22 : 8.5;
    const raw = polylinesToRobotSteps(polylines, {
      centerX: 410, centerY: 0, workZ, safeZ: 95, sizeX: 165, sizeY: 220,
      speedLin: activeToolId === 'welder' ? 36 : 52, speedPtp: 95,
    });
    clearProcessMarks();
    replaceSteps(raw.map((s, idx) => ({ ...s, id: `cnt-${Date.now()}-${idx}` })), useCustomSvg ? 'Kontur SVG' : `Kontur: ${contourTpl}`);
    setViewMode('list');
  };

  const handleSvgFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (file) setSvgInput(await file.text());
  };

  const updatePoseField = (step: ProgramStep, field: 'x' | 'y' | 'z', raw: string) => {
    const val = Number(raw.replace(',', '.'));
    if (!Number.isFinite(val)) return;
    const base = step.pose ?? { x: 350, y: 0, z: 250, roll: 180, pitch: 0, yaw: 0 };
    updateStep(step.id, { pose: { ...base, [field]: val } });
  };

  const updateViaField = (step: ProgramStep, field: 'x' | 'y' | 'z', raw: string) => {
    const val = Number(raw.replace(',', '.'));
    if (!Number.isFinite(val)) return;
    const base = step.viaPose ?? { x: 420, y: 0, z: 300, roll: 180, pitch: 0, yaw: 0 };
    updateStep(step.id, { viaPose: { ...base, [field]: val } });
  };

  return (
    <div className="flex flex-col gap-2">
      <button type="button" onClick={() => addCurrentPointStep('LIN')} className="w-full h-[30px] bg-[#2563EB] text-white text-[12px] font-medium flex items-center justify-center gap-1.5 hover:bg-[#1D4ED8] cursor-pointer">
        <Plus className="w-3.5 h-3.5" />
        Zapisz bieżący punkt
      </button>

      <div className="grid grid-cols-5 gap-1">
        <button type="button" onClick={() => addCurrentPointStep('PTP')} className="h-[22px] border border-[#E2E8F0] bg-[#F8F9FA] text-[10px] hover:bg-[#E2E8F0] cursor-pointer">+PTP</button>
        <button type="button" onClick={() => addCurrentPointStep('CIRC')} className="h-[22px] border border-[#E2E8F0] bg-[#F8F9FA] text-[10px] hover:bg-[#E2E8F0] cursor-pointer">+CIRC</button>
        <button type="button" onClick={() => addSpecialStep('WAIT_DI')} className="h-[22px] border border-[#E2E8F0] bg-[#F8F9FA] text-[10px] hover:bg-[#E2E8F0] cursor-pointer">+DI</button>
        <button type="button" onClick={() => addSpecialStep('SET_DO')} className="h-[22px] border border-[#E2E8F0] bg-[#F8F9FA] text-[10px] hover:bg-[#E2E8F0] cursor-pointer">+DO</button>
        <button type="button" onClick={() => addSpecialStep('LOOP')} className="h-[22px] border border-[#E2E8F0] bg-[#F8F9FA] text-[10px] hover:bg-[#E2E8F0] cursor-pointer">+LOOP</button>
      </div>

      {/* RRT-Connect Planner bar */}
      <div className="border border-[#E2E8F0] bg-[#F8F9FA] p-1.5 flex flex-col gap-1 text-[10.5px]">
        <div className="flex items-center justify-between gap-1">
          <div className="flex items-center gap-1 font-mono">
            <span className="text-[#64748B]">RRT:</span>
            <input type="number" min={1} max={Math.max(1, steps.length)} value={rrtFrom} onChange={(e) => setRrtFrom(Number(e.target.value))} className="w-[34px] h-[22px] border border-[#E2E8F0] bg-white px-1 text-center" />
            <span>→</span>
            <input type="number" min={1} max={Math.max(1, steps.length)} value={rrtTo} onChange={(e) => setRrtTo(Number(e.target.value))} className="w-[34px] h-[22px] border border-[#E2E8F0] bg-white px-1 text-center" />
          </div>
          <button
            type="button"
            onClick={() => planRRTInsert(rrtFrom - 1, rrtTo - 1)}
            className="h-[22px] px-2 bg-[#0F172A] text-white text-[10.5px] font-medium flex items-center gap-1 hover:bg-[#1E293B] cursor-pointer"
          >
            <Route className="w-3 h-3" />
            Zaplanuj RRT
          </button>
        </div>
        {rrtStatus && (
          <div className="flex items-center justify-between font-mono text-[10px] text-[#0F172A]">
            <span className="truncate">{rrtStatus}</span>
            <button type="button" onClick={clearRRTPreview} className="text-[#64748B] hover:text-[#DC2626] shrink-0 ml-1 cursor-pointer">×</button>
          </div>
        )}
      </div>

      {/* Sub-views */}
      <div className="grid grid-cols-4 border border-[#E2E8F0]">
        {([{ id: 'list', label: `Lista (${steps.length})` }, { id: 'code', label: 'Kod' }, { id: 'pallet', label: 'Paleta' }, { id: 'contour', label: 'SVG' }] as const).map((m, i) => (
          <button key={m.id} type="button" onClick={() => setViewMode(m.id)} className={`h-[26px] text-[10.5px] font-medium cursor-pointer ${i < 3 ? 'border-r border-[#E2E8F0]' : ''} ${viewMode === m.id ? 'bg-[#2563EB] text-white' : 'bg-white text-[#64748B]'}`}>
            {m.label}
          </button>
        ))}
      </div>

      {programError && (
        <div className="border border-[#DC2626] bg-[#FEF2F2] px-2 py-1.5 text-[11px] text-[#991B1B]">{programError}</div>
      )}

      {viewMode === 'list' && (
        <div className="flex flex-col gap-1.5" onMouseLeave={() => setHoveredStepIndex(null)}>
          {steps.map((step, idx) => {
            const isActive = idx === activeStepIndex && programState !== 'idle';
            return (
              <div
                key={step.id}
                onMouseEnter={() => setHoveredStepIndex(idx)}
                className={`border bg-white p-1.5 flex flex-col gap-1 ${isActive ? 'border-[#2563EB]' : 'border-[#E2E8F0] hover:border-[#94A3B8]'}`}
              >
                <div className="flex items-center justify-between gap-1">
                  <div className="flex items-center gap-1 min-w-0">
                    <span className={`font-mono tabular-nums text-[10px] w-[17px] shrink-0 ${isActive ? 'text-[#2563EB] font-semibold' : 'text-[#64748B]'}`}>
                      {String(idx + 1).padStart(2, '0')}
                    </span>
                    <select value={step.type} onChange={(e) => updateStep(step.id, { type: e.target.value as StepType })} className="h-[20px] border border-[#E2E8F0] bg-[#F8F9FA] px-0.5 font-mono text-[10px]">
                      <option value="PTP">PTP</option>
                      <option value="LIN">LIN</option>
                      <option value="CIRC">CIRC</option>
                      <option value="WAIT">WAIT</option>
                      <option value="GRIPPER">GRIP</option>
                      <option value="TOOL">TOOL</option>
                      <option value="WAIT_SENSOR">SENS</option>
                      <option value="WAIT_DI">WAIT_DI</option>
                      <option value="SET_DO">SET_DO</option>
                      <option value="IF_GOTO">IF</option>
                      <option value="LOOP">LOOP</option>
                      <option value="ENDLOOP">ENDLOOP</option>
                      <option value="CALL">CALL</option>
                    </select>
                    {step.label && <span className="text-[10px] text-[#64748B] truncate">{step.label}</span>}
                  </div>
                  <div className="flex items-center shrink-0">
                    <button type="button" disabled={idx === 0} onClick={() => moveStep(step.id, 'up')} className="w-[17px] h-[17px] flex items-center justify-center text-[#64748B] hover:text-[#0F172A] disabled:opacity-30 cursor-pointer"><ArrowUp className="w-3 h-3" /></button>
                    <button type="button" disabled={idx === steps.length - 1} onClick={() => moveStep(step.id, 'down')} className="w-[17px] h-[17px] flex items-center justify-center text-[#64748B] hover:text-[#0F172A] disabled:opacity-30 cursor-pointer"><ArrowDown className="w-3 h-3" /></button>
                    <button type="button" onClick={() => removeStep(step.id)} className="w-[17px] h-[17px] flex items-center justify-center text-[#64748B] hover:text-[#DC2626] cursor-pointer"><Trash2 className="w-3 h-3" /></button>
                  </div>
                </div>

                {(step.type === 'PTP' || step.type === 'LIN' || step.type === 'CIRC') && step.pose && (
                  <>
                    <div className="grid grid-cols-5 gap-1 text-[9.5px]">
                      {(['x', 'y', 'z'] as const).map((ax) => (
                        <label key={ax} className="flex flex-col">
                          <span className="text-[#64748B] font-mono uppercase">{ax}</span>
                          <input type="number" step={5} value={Math.round(step.pose![ax] * 10) / 10} onChange={(e) => updatePoseField(step, ax, e.target.value)} className="h-[20px] px-1 border border-[#E2E8F0] bg-[#F8F9FA] font-mono tabular-nums" />
                        </label>
                      ))}
                      <label className="flex flex-col">
                        <span className="text-[#64748B] font-mono">V%</span>
                        <input type="number" min={10} max={200} value={Math.round(step.speed ?? 60)} onChange={(e) => updateStep(step.id, { speed: Math.min(200, Math.max(10, Number(e.target.value) || 60)) })} className="h-[20px] px-1 border border-[#E2E8F0] bg-[#F8F9FA] font-mono tabular-nums" />
                      </label>
                      <label className="flex flex-col">
                        <span className="text-[#64748B] font-mono">ZN</span>
                        <input type="number" min={0} max={50} step={5} value={Math.round(step.zoneMm ?? 0)} onChange={(e) => updateStep(step.id, { zoneMm: Math.min(50, Math.max(0, Number(e.target.value) || 0)) })} className="h-[20px] px-1 border border-[#E2E8F0] bg-[#F8F9FA] font-mono tabular-nums" />
                      </label>
                    </div>
                    {step.type === 'CIRC' && step.viaPose && (
                      <div className="grid grid-cols-3 gap-1 text-[9.5px]">
                        {(['x', 'y', 'z'] as const).map((ax) => (
                          <label key={`v-${ax}`} className="flex flex-col">
                            <span className="text-[#0D9488] font-mono uppercase">Via {ax}</span>
                            <input type="number" step={5} value={Math.round(step.viaPose![ax] * 10) / 10} onChange={(e) => updateViaField(step, ax, e.target.value)} className="h-[20px] px-1 border border-[#CCFBF1] bg-[#F0FDFA] font-mono tabular-nums" />
                          </label>
                        ))}
                      </div>
                    )}
                  </>
                )}

                {step.type === 'WAIT' && (
                  <div className="flex items-center justify-between text-[10.5px]">
                    <span className="text-[#64748B]">ms</span>
                    <input type="number" value={step.waitMs ?? 300} onChange={(e) => updateStep(step.id, { waitMs: Math.max(0, Number(e.target.value) || 0) })} className="h-[20px] w-[70px] px-1 border border-[#E2E8F0] bg-[#F8F9FA] font-mono text-right" />
                  </div>
                )}

                {(step.type === 'WAIT_DI' || step.type === 'SET_DO') && (
                  <div className="flex items-center justify-between gap-1 text-[10.5px] font-mono">
                    <span className="text-[#64748B]">{step.type === 'WAIT_DI' ? 'DI' : 'DO'}</span>
                    <input type="number" min={0} max={7} value={step.ioIndex ?? 0} onChange={(e) => updateStep(step.id, { ioIndex: Math.min(7, Math.max(0, Number(e.target.value) || 0)) })} className="h-[20px] w-[36px] border border-[#E2E8F0] bg-[#F8F9FA] text-center" />
                    <span>=</span>
                    <select value={step.ioValue ?? 1} onChange={(e) => updateStep(step.id, { ioValue: Number(e.target.value) as 0 | 1 })} className="h-[20px] border border-[#E2E8F0] bg-[#F8F9FA] px-1">
                      <option value={1}>1 (ON)</option>
                      <option value={0}>0 (OFF)</option>
                    </select>
                  </div>
                )}

                {step.type === 'LOOP' && (
                  <div className="flex items-center justify-between text-[10.5px] font-mono">
                    <span className="text-[#64748B]">Powtórzeń</span>
                    <input type="number" min={1} max={50} value={step.loopCount ?? 2} onChange={(e) => updateStep(step.id, { loopCount: Math.max(1, Number(e.target.value) || 1) })} className="h-[20px] w-[54px] border border-[#E2E8F0] bg-[#F8F9FA] text-center" />
                  </div>
                )}

                {step.type === 'GRIPPER' && (
                  <div className="grid grid-cols-2 border border-[#E2E8F0]">
                    <button type="button" onClick={() => updateStep(step.id, { gripper: 'open' })} className={`h-[20px] text-[10px] border-r border-[#E2E8F0] cursor-pointer ${step.gripper === 'open' ? 'bg-[#2563EB] text-white' : 'bg-[#F8F9FA] text-[#64748B]'}`}>Otwórz</button>
                    <button type="button" onClick={() => updateStep(step.id, { gripper: 'close' })} className={`h-[20px] text-[10px] cursor-pointer ${step.gripper === 'close' ? 'bg-[#2563EB] text-white' : 'bg-[#F8F9FA] text-[#64748B]'}`}>Zamknij</button>
                  </div>
                )}

                {step.type === 'TOOL' && (
                  <div className="grid grid-cols-2 border border-[#E2E8F0]">
                    <button type="button" onClick={() => updateStep(step.id, { toolOn: false })} className={`h-[20px] text-[10px] border-r border-[#E2E8F0] cursor-pointer ${!step.toolOn ? 'bg-[#2563EB] text-white' : 'bg-[#F8F9FA] text-[#64748B]'}`}>OFF</button>
                    <button type="button" onClick={() => updateStep(step.id, { toolOn: true })} className={`h-[20px] text-[10px] cursor-pointer ${step.toolOn ? 'bg-[#2563EB] text-white' : 'bg-[#F8F9FA] text-[#64748B]'}`}>ON</button>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {viewMode === 'code' && (
        <div className="flex flex-col gap-2">
          <div className="text-[10px] text-[#64748B] font-mono leading-relaxed">
            MOVJ/MOVL/MOVC, WAIT, WAIT_SENSOR, WAIT_DI DI0=1, SET_DO DO0=1, IF DI0==1 GOTO N, LOOP N/ENDLOOP, CALL
          </div>
          <textarea value={codeDraft} onChange={(e) => setCodeDraft(e.target.value)} spellCheck={false} wrap="off" rows={18} className="w-full p-2 border border-[#E2E8F0] bg-[#F8F9FA] font-mono tabular-nums text-[10.5px] leading-[1.55] resize-y overflow-x-auto eng-scroll whitespace-pre" />
          {parseErrors.length > 0 && (
            <div className="border border-[#DC2626] bg-[#FEF2F2] p-2 text-[10.5px] text-[#991B1B] flex flex-col gap-0.5">
              {parseErrors.map((err, i) => <div key={i}>{err}</div>)}
            </div>
          )}
          <button type="button" onClick={handleApplyCode} className="h-[30px] bg-[#2563EB] text-white text-[12px] font-medium hover:bg-[#1D4ED8] cursor-pointer">Zastosuj kod</button>
        </div>
      )}

      {viewMode === 'pallet' && (
        <div className="border border-[#E2E8F0] bg-white p-2 flex flex-col gap-1.5 text-[10.5px]">
          <div className="grid grid-cols-3 gap-1">
            <label className="flex flex-col"><span className="text-[#64748B]">Pobór X</span><input type="number" value={palPickX} onChange={(e) => setPalPickX(Number(e.target.value))} className="h-[22px] px-1 border border-[#E2E8F0] font-mono bg-[#F8F9FA]" /></label>
            <label className="flex flex-col"><span className="text-[#64748B]">Pobór Y</span><input type="number" value={palPickY} onChange={(e) => setPalPickY(Number(e.target.value))} className="h-[22px] px-1 border border-[#E2E8F0] font-mono bg-[#F8F9FA]" /></label>
            <label className="flex flex-col"><span className="text-[#64748B]">Pobór Z</span><input type="number" value={palPickZ} onChange={(e) => setPalPickZ(Number(e.target.value))} className="h-[22px] px-1 border border-[#E2E8F0] font-mono bg-[#F8F9FA]" /></label>
            <label className="flex flex-col"><span className="text-[#64748B]">Róg X</span><input type="number" value={palOrgX} onChange={(e) => setPalOrgX(Number(e.target.value))} className="h-[22px] px-1 border border-[#E2E8F0] font-mono bg-[#F8F9FA]" /></label>
            <label className="flex flex-col"><span className="text-[#64748B]">Róg Y</span><input type="number" value={palOrgY} onChange={(e) => setPalOrgY(Number(e.target.value))} className="h-[22px] px-1 border border-[#E2E8F0] font-mono bg-[#F8F9FA]" /></label>
            <label className="flex flex-col"><span className="text-[#64748B]">Róg Z</span><input type="number" value={palOrgZ} onChange={(e) => setPalOrgZ(Number(e.target.value))} className="h-[22px] px-1 border border-[#E2E8F0] font-mono bg-[#F8F9FA]" /></label>
            <label className="flex flex-col"><span className="text-[#64748B]">Kol.</span><input type="number" min={1} max={5} value={palCols} onChange={(e) => setPalCols(Number(e.target.value))} className="h-[22px] px-1 border border-[#E2E8F0] font-mono bg-[#F8F9FA]" /></label>
            <label className="flex flex-col"><span className="text-[#64748B]">Wiersze</span><input type="number" min={1} max={5} value={palRows} onChange={(e) => setPalRows(Number(e.target.value))} className="h-[22px] px-1 border border-[#E2E8F0] font-mono bg-[#F8F9FA]" /></label>
            <label className="flex flex-col"><span className="text-[#64748B]">Warstwy</span><input type="number" min={1} max={4} value={palLayers} onChange={(e) => setPalLayers(Number(e.target.value))} className="h-[22px] px-1 border border-[#E2E8F0] font-mono bg-[#F8F9FA]" /></label>
            <label className="flex flex-col"><span className="text-[#64748B]">Odst. X</span><input type="number" value={palSpacingX} onChange={(e) => setPalSpacingX(Number(e.target.value))} className="h-[22px] px-1 border border-[#E2E8F0] font-mono bg-[#F8F9FA]" /></label>
            <label className="flex flex-col"><span className="text-[#64748B]">Odst. Y</span><input type="number" value={palSpacingY} onChange={(e) => setPalSpacingY(Number(e.target.value))} className="h-[22px] px-1 border border-[#E2E8F0] font-mono bg-[#F8F9FA]" /></label>
            <label className="flex flex-col"><span className="text-[#64748B]">Wys. w.</span><input type="number" value={palLayerH} onChange={(e) => setPalLayerH(Number(e.target.value))} className="h-[22px] px-1 border border-[#E2E8F0] font-mono bg-[#F8F9FA]" /></label>
          </div>
          <label className="flex items-center gap-1.5 cursor-pointer py-0.5"><input type="checkbox" checked={palWaitSensor} onChange={(e) => setPalWaitSensor(e.target.checked)} className="accent-[#2563EB]" />WAIT_SENSOR</label>
          <button type="button" onClick={handleGeneratePallet} className="h-[28px] bg-[#2563EB] text-white text-[11.5px] font-medium cursor-pointer">Generuj paletyzację</button>
        </div>
      )}

      {viewMode === 'contour' && (
        <div className="border border-[#E2E8F0] bg-white p-2 flex flex-col gap-1.5 text-[10.5px]">
          <div className="grid grid-cols-3 gap-1">
            {([{ id: 'rect', label: 'Prostokąt' }, { id: 'circle', label: 'Okrąg' }, { id: 'star', label: 'Gwiazda' }, { id: 'bracket', label: 'Kątownik' }, { id: 'text', label: 'Napis K6' }] as const).map((t) => (
              <button key={t.id} type="button" onClick={() => setContourTpl(t.id)} className={`h-[24px] border cursor-pointer ${contourTpl === t.id ? 'bg-[#2563EB] border-[#2563EB] text-white' : 'bg-[#F8F9FA] border-[#E2E8F0]'}`}>{t.label}</button>
            ))}
          </div>
          <button type="button" onClick={() => handleGenerateContour(false)} className="h-[26px] bg-[#2563EB] text-white text-[11px] font-medium cursor-pointer">Generuj szablon</button>
          <div className="border-t border-[#E2E8F0] pt-1.5 flex items-center justify-between">
            <span className="text-[#64748B] uppercase text-[10px]">Import SVG</span>
            <label className="text-[10.5px] text-[#2563EB] cursor-pointer">Wgraj .svg<input type="file" accept=".svg,image/svg+xml" className="hidden" onChange={handleSvgFile} /></label>
          </div>
          <textarea value={svgInput} onChange={(e) => setSvgInput(e.target.value)} placeholder='<svg><path d="M0 0 L80 0 L40 60 Z"/></svg>' rows={4} className="w-full p-1 border border-[#E2E8F0] bg-[#F8F9FA] font-mono text-[10px]" />
          {contourError && <div className="text-[#DC2626]">{contourError}</div>}
          <button type="button" onClick={() => handleGenerateContour(true)} className="h-[26px] border border-[#2563EB] text-[#2563EB] bg-white cursor-pointer">Generuj z SVG</button>
        </div>
      )}
    </div>
  );
}
