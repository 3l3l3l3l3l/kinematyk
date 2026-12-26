import { useState } from 'react';
import { RotateCcw, Trash2, Upload } from 'lucide-react';
import { importCustomModelFile } from '../scene/customMeshRegistry';
import { useRobotStore } from '../store/useRobotStore';
import type { RobotThemeId } from '../types/program';

export function SceneEditorTab() {
  const [importRole, setImportRole] = useState<'workpiece' | 'obstacle'>('workpiece');
  const [importMsg, setImportMsg] = useState<string | null>(null);

  const workpieces = useRobotStore((s) => s.workpieces);
  const obstacles = useRobotStore((s) => s.obstacles);
  const selectedObject = useRobotStore((s) => s.selectedObject);
  const conveyor = useRobotStore((s) => s.conveyor);
  const overlays = useRobotStore((s) => s.overlays);
  const robotTheme = useRobotStore((s) => s.robotTheme);
  const di = useRobotStore((s) => s.di);
  const doOutputs = useRobotStore((s) => s.doOutputs);
  const railE1Mm = useRobotStore((s) => s.railE1Mm);
  const positionerE2Deg = useRobotStore((s) => s.positionerE2Deg);

  const setSelectedObject = useRobotStore((s) => s.setSelectedObject);
  const addWorkpiece = useRobotStore((s) => s.addWorkpiece);
  const addObstacle = useRobotStore((s) => s.addObstacle);
  const addCustomImportedObject = useRobotStore((s) => s.addCustomImportedObject);
  const removeSelectedObject = useRobotStore((s) => s.removeSelectedObject);
  const resetSceneObjects = useRobotStore((s) => s.resetSceneObjects);
  const setConveyorRunning = useRobotStore((s) => s.setConveyorRunning);
  const setConveyorSpeed = useRobotStore((s) => s.setConveyorSpeed);
  const toggleOverlay = useRobotStore((s) => s.toggleOverlay);
  const setRobotTheme = useRobotStore((s) => s.setRobotTheme);
  const clearProcessMarks = useRobotStore((s) => s.clearProcessMarks);
  const setDI = useRobotStore((s) => s.setDI);
  const setDO = useRobotStore((s) => s.setDO);
  const setRailE1Mm = useRobotStore((s) => s.setRailE1Mm);
  const setPositionerE2Deg = useRobotStore((s) => s.setPositionerE2Deg);

  const handleCadImport = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const loaded = await importCustomModelFile(file);
      addCustomImportedObject(loaded.name, importRole, loaded.sizeMm, loaded.id);
      setImportMsg(`Zaimportowano: ${loaded.name} (${loaded.sizeMm[0]}×${loaded.sizeMm[1]}×${loaded.sizeMm[2]} mm)`);
    } catch (err) {
      setImportMsg(err instanceof Error ? err.message : 'Błąd importu STL/OBJ.');
    }
  };

  const themes: Array<{ id: RobotThemeId; label: string }> = [
    { id: 'orange', label: 'Orange' },
    { id: 'white', label: 'White' },
    { id: 'graphite', label: 'Graphite' },
  ];

  return (
    <div className="flex flex-col gap-2.5">
      {/* Theme */}
      <div className="border border-[#2B323D] bg-[#1E232B]">
        <div className="px-2.5 py-1 bg-[#13171C] border-b border-[#2B323D] text-[10px] font-mono text-[#8B95A5] uppercase tracking-wider">
          Motyw robota
        </div>
        <div className="grid grid-cols-3">
          {themes.map((t, idx) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setRobotTheme(t.id)}
              className={`h-[26px] text-[11px] font-mono cursor-pointer ${idx < 2 ? 'border-r border-[#2B323D]' : ''} ${robotTheme === t.id ? 'bg-[#EA580C] text-white font-semibold' : 'bg-[#1E232B] text-[#94A0B2] hover:text-[#E6EBF2]'}`}
            >
              {t.label}
            </button>
          ))}
        </div>
      </div>

      {/* External Axes E1 Linear Rail + E2 Rotary Positioner */}
      <div className="border border-[#2B323D] bg-[#1E232B]">
        <div className="px-2.5 py-1 bg-[#13171C] border-b border-[#2B323D] text-[10px] font-mono text-[#8B95A5] uppercase tracking-wider">
          Osie zewnętrzne (E1 / E2)
        </div>
        <div className="p-2 flex flex-col gap-2 text-[11px]">
          <div className="flex items-center justify-between text-[#E6EBF2]">
            <label className="flex items-center gap-1.5 cursor-pointer">
              <input type="checkbox" checked={overlays.showLinearRail} onChange={() => toggleOverlay('showLinearRail')} className="accent-[#EA580C]" />
              Szyna E1 (0–1500 mm)
            </label>
            <span className="font-mono tabular-nums">{Math.round(railE1Mm)} mm</span>
          </div>
          {overlays.showLinearRail && (
            <input type="range" min={0} max={900} step={5} value={railE1Mm} onChange={(e) => setRailE1Mm(Number(e.target.value))} className="eng-slider accent" />
          )}

          <div className="flex items-center justify-between pt-1 border-t border-[#2B323D] text-[#E6EBF2]">
            <label className="flex items-center gap-1.5 cursor-pointer">
              <input type="checkbox" checked={overlays.showPositioner} onChange={() => toggleOverlay('showPositioner')} className="accent-[#EA580C]" />
              Stół E2 (°)
            </label>
            <span className="font-mono tabular-nums">{Math.round(positionerE2Deg)}°</span>
          </div>
          {overlays.showPositioner && (
            <input type="range" min={-180} max={180} step={5} value={positionerE2Deg} onChange={(e) => setPositionerE2Deg(Number(e.target.value))} className="eng-slider accent" />
          )}
        </div>
      </div>

      {/* Industrial Digital I/O (DI0-DI7 / DO0-DO7) */}
      <div className="border border-[#2B323D] bg-[#1E232B]">
        <div className="px-2.5 py-1 bg-[#13171C] border-b border-[#2B323D] text-[10px] font-mono text-[#8B95A5] uppercase tracking-wider">
          Sygnały cyfrowe I/O
        </div>
        <div className="p-2 flex flex-col gap-1.5 text-[10.5px] font-mono">
          <div className="text-[#8B95A5]">DI (0=Czujnik, 1=Kurtyna)</div>
          <div className="grid grid-cols-8 gap-0.5">
            {di.map((val, idx) => (
              <button
                key={`di-${idx}`}
                type="button"
                title={idx === 0 ? 'DI0: Czujnik taśmy' : idx === 1 ? 'DI1: Kurtyna (E-STOP!)' : `DI${idx}`}
                onClick={() => setDI(idx, !val)}
                className={`h-[24px] border text-[10px] cursor-pointer ${
                  val
                    ? idx === 1 ? 'bg-[#DC2626] border-[#DC2626] text-white' : 'bg-[#16A34A] border-[#16A34A] text-white'
                    : 'bg-[#13171C] border-[#2B323D] text-[#8B95A5]'
                }`}
              >
                {idx}
              </button>
            ))}
          </div>
          <div className="text-[#8B95A5] mt-0.5">DO (0=Taśma, 1=Narzędzie, 2/3=Andon)</div>
          <div className="grid grid-cols-8 gap-0.5">
            {doOutputs.map((val, idx) => (
              <button
                key={`do-${idx}`}
                type="button"
                title={`DO${idx}`}
                onClick={() => setDO(idx, !val)}
                className={`h-[24px] border text-[10px] cursor-pointer ${
                  val ? 'bg-[#3B82F6] border-[#3B82F6] text-white' : 'bg-[#13171C] border-[#2B323D] text-[#8B95A5]'
                }`}
              >
                {idx}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Conveyor */}
      <div className="border border-[#2B323D] bg-[#1E232B]">
        <div className="px-2.5 py-1 bg-[#13171C] border-b border-[#2B323D] flex items-center justify-between">
          <span className="text-[10px] font-mono text-[#8B95A5] uppercase tracking-wider">Przenośnik</span>
          <label className="flex items-center gap-1.5 text-[11px] text-[#E6EBF2] cursor-pointer">
            <input type="checkbox" checked={overlays.showConveyor} onChange={() => toggleOverlay('showConveyor')} className="accent-[#EA580C]" />
            Pokaż
          </label>
        </div>
        <div className="p-2 flex flex-col gap-1.5 text-[11px]">
          <div className="flex items-center justify-between">
            <button type="button" onClick={() => setConveyorRunning(!conveyor.running)} className={`h-[24px] px-2.5 border cursor-pointer ${conveyor.running ? 'bg-[#EA580C] border-[#EA580C] text-white' : 'bg-[#13171C] border-[#2B323D] text-[#E6EBF2]'}`}>
              {conveyor.running ? 'Stop taśmy' : 'Start taśmy'}
            </button>
            <span className={`font-mono ${conveyor.sensorTriggered ? 'text-[#4ADE80] font-semibold' : 'text-[#F87171]'}`}>
              {conveyor.sensorTriggered ? 'DI0: DETAL' : 'DI0: BRAK'}
            </span>
          </div>
          <div className="flex items-center gap-2">
            <input type="range" min={20} max={260} step={5} value={conveyor.speedMmPerSec} onChange={(e) => setConveyorSpeed(Number(e.target.value))} className="eng-slider flex-1" />
            <span className="font-mono tabular-nums text-[#E6EBF2] w-[56px] text-right">{conveyor.speedMmPerSec} mm/s</span>
          </div>
        </div>
      </div>

      {/* Add objects + Import STL/OBJ */}
      <div className="border border-[#2B323D] bg-[#1E232B] p-2 flex flex-col gap-1.5 text-[11px]">
        <div className="grid grid-cols-3 gap-1">
          <button type="button" onClick={() => addWorkpiece('cube')} className="h-[24px] border border-[#2B323D] bg-[#13171C] text-[#CBD5E1] hover:bg-[#262D38] cursor-pointer">+ Kostka</button>
          <button type="button" onClick={() => addWorkpiece('cylinder')} className="h-[24px] border border-[#2B323D] bg-[#13171C] text-[#CBD5E1] hover:bg-[#262D38] cursor-pointer">+ Tuleja</button>
          <button type="button" onClick={() => addWorkpiece('plate')} className="h-[24px] border border-[#2B323D] bg-[#13171C] text-[#CBD5E1] hover:bg-[#262D38] cursor-pointer">+ Płyta</button>
          <button type="button" onClick={() => addObstacle('wall')} className="h-[24px] border border-[#2B323D] bg-[#13171C] text-[#CBD5E1] hover:bg-[#262D38] cursor-pointer">+ Ściana</button>
          <button type="button" onClick={() => addObstacle('post')} className="h-[24px] border border-[#2B323D] bg-[#13171C] text-[#CBD5E1] hover:bg-[#262D38] cursor-pointer">+ Słupek</button>
          <button type="button" onClick={() => addObstacle('gate')} className="h-[24px] border border-[#2B323D] bg-[#13171C] text-[#CBD5E1] hover:bg-[#262D38] cursor-pointer">+ Bramka</button>
        </div>

        <div className="border-t border-[#2B323D] pt-1.5 flex items-center justify-between gap-1.5">
          <select value={importRole} onChange={(e) => setImportRole(e.target.value as 'workpiece' | 'obstacle')} className="h-[26px] border border-[#2B323D] bg-[#13171C] text-[#E6EBF2] px-1 text-[10.5px]">
            <option value="workpiece">Jako detal</option>
            <option value="obstacle">Jako przeszkoda</option>
          </select>
          <label className="flex-1 h-[26px] border border-[#EA580C] text-[#F97316] bg-[#13171C] hover:bg-[#EA580C]/15 text-[10.5px] font-medium flex items-center justify-center gap-1 cursor-pointer">
            <Upload className="w-3 h-3" />
            Importuj STL/OBJ
            <input type="file" accept=".stl,.obj" className="hidden" onChange={handleCadImport} />
          </label>
        </div>
        {importMsg && <div className="text-[10.5px] font-mono text-[#94A0B2]">{importMsg}</div>}
      </div>

      {/* Object list */}
      <div className="border border-[#2B323D] bg-[#1E232B]">
        <div className="px-2.5 py-1 bg-[#13171C] border-b border-[#2B323D] flex items-center justify-between">
          <span className="text-[10px] font-mono text-[#8B95A5] uppercase tracking-wider">Obiekty 3D</span>
          {selectedObject && (
            <button type="button" onClick={removeSelectedObject} className="text-[10.5px] text-[#F87171] flex items-center gap-0.5 cursor-pointer">
              <Trash2 className="w-3 h-3" />
              Usuń
            </button>
          )}
        </div>
        <div className="divide-y divide-[#2B323D] max-h-[120px] overflow-y-auto eng-scroll">
          {workpieces.map((w) => (
            <button key={w.id} type="button" onClick={() => setSelectedObject({ kind: 'workpiece', id: w.id })} className={`w-full px-2.5 py-1 flex justify-between text-[11px] cursor-pointer ${selectedObject?.kind === 'workpiece' && selectedObject.id === w.id ? 'bg-[#EA580C]/20 text-[#F97316] font-medium' : 'bg-[#1E232B] text-[#E6EBF2]'}`}>
              <span className="truncate">{w.name}</span>
              <span className="font-mono text-[10px] text-[#8B95A5]">{Math.round(w.position[0])}, {Math.round(w.position[1])}</span>
            </button>
          ))}
          {obstacles.map((o) => (
            <button key={o.id} type="button" onClick={() => setSelectedObject({ kind: 'obstacle', id: o.id })} className={`w-full px-2.5 py-1 flex justify-between text-[11px] cursor-pointer ${selectedObject?.kind === 'obstacle' && selectedObject.id === o.id ? 'bg-[#EA580C]/20 text-[#F97316] font-medium' : 'bg-[#1E232B] text-[#E6EBF2]'}`}>
              <span className="truncate">{o.name}</span>
              <span className="font-mono text-[10px] text-[#FBBF24]">przeszk.</span>
            </button>
          ))}
        </div>
      </div>

      {/* Station plates */}
      <div className="border border-[#2B323D] bg-[#1E232B] px-2.5 py-1.5 grid grid-cols-2 gap-1 text-[10.5px] text-[#E6EBF2]">
        <label className="flex items-center gap-1 cursor-pointer"><input type="checkbox" checked={overlays.showPallet} onChange={() => toggleOverlay('showPallet')} className="accent-[#EA580C]" />Paleta 2×2</label>
        <label className="flex items-center gap-1 cursor-pointer"><input type="checkbox" checked={overlays.showObstacles} onChange={() => toggleOverlay('showObstacles')} className="accent-[#EA580C]" />Przeszkody</label>
        <label className="flex items-center gap-1 cursor-pointer"><input type="checkbox" checked={overlays.showWeldingPlate} onChange={() => toggleOverlay('showWeldingPlate')} className="accent-[#EA580C]" />Płyta spaw.</label>
        <label className="flex items-center gap-1 cursor-pointer"><input type="checkbox" checked={overlays.showPlotterSheet} onChange={() => toggleOverlay('showPlotterSheet')} className="accent-[#EA580C]" />Arkusz plot.</label>
      </div>

      <div className="grid grid-cols-2 gap-1.5">
        <button type="button" onClick={clearProcessMarks} className="h-[26px] border border-[#2B323D] bg-[#1E232B] text-[#E6EBF2] text-[11px] hover:bg-[#262D38] cursor-pointer">Wyczyść ślady</button>
        <button type="button" onClick={resetSceneObjects} className="h-[26px] border border-[#2B323D] bg-[#1E232B] text-[#E6EBF2] text-[11px] hover:bg-[#262D38] flex items-center justify-center gap-1 cursor-pointer"><RotateCcw className="w-3 h-3" />Resetuj scenę</button>
      </div>
    </div>
  );
}
