import { JOINTS, jointsRadToDeg } from '../kinematics';
import { useRobotStore } from '../store/useRobotStore';

export function DiagnosticsTab() {
  const fk = useRobotStore((s) => s.fk);
  const jointsRad = useRobotStore((s) => s.jointsRad);
  const jointLimitsHit = useRobotStore((s) => s.jointLimitsHit);
  const manipulability = useRobotStore((s) => s.manipulability);
  const torque = useRobotStore((s) => s.torque);
  const payloadKg = useRobotStore((s) => s.payloadKg);
  const cycleStats = useRobotStore((s) => s.cycleStats);
  const collision = useRobotStore((s) => s.collision);
  const eStopActive = useRobotStore((s) => s.eStopActive);
  const eStopReason = useRobotStore((s) => s.eStopReason);
  const showObstacles = useRobotStore((s) => s.overlays.showObstacles);
  const setObstacleEnabled = useRobotStore((s) => s.setObstacleEnabled);
  const resetSafety = useRobotStore((s) => s.resetSafety);

  const degs = jointsRadToDeg(jointsRad);
  const m = fk.tcpMatrix;
  const throughput = cycleStats.lastCycleTimeSec > 0.2 ? Math.round(3600 / cycleStats.lastCycleTimeSec) : 0;

  return (
    <div className="flex flex-col gap-2.5">
      {eStopActive && (
        <div className="border border-[#DC2626] bg-[#3B1215]/70 p-2 flex flex-col gap-1.5 text-[11px] text-[#FCA5A5]">
          <div className="font-mono font-semibold">AKTYWNY ALARM E-STOP</div>
          <div>{eStopReason ?? 'Zatrzymanie awaryjne.'}</div>
          <button type="button" onClick={resetSafety} className="h-[24px] bg-[#E6EBF2] text-[#111418] text-[11px] font-mono font-bold cursor-pointer">
            Reset Safety
          </button>
        </div>
      )}

      {/* Production Cycle Stats */}
      <div className="border border-[#2B323D] bg-[#1E232B]">
        <div className="px-2.5 py-1.5 bg-[#13171C] border-b border-[#2B323D] text-[10px] font-mono text-[#8B95A5] uppercase tracking-wider">
          Statystyki produkcyjne
        </div>
        <div className="p-2 grid grid-cols-2 gap-x-2 gap-y-1 text-[11px]">
          <span className="text-[#8B95A5]">Licznik cykli</span>
          <span className="font-mono tabular-nums text-right text-[#E6EBF2]">{cycleStats.cycleCount}</span>
          <span className="text-[#8B95A5]">Czas cyklu (ost.)</span>
          <span className="font-mono tabular-nums text-right text-[#E6EBF2]">{cycleStats.lastCycleTimeSec.toFixed(1)} s</span>
          <span className="text-[#8B95A5]">Wydajność</span>
          <span className="font-mono tabular-nums text-right text-[#E6EBF2]">{throughput} szt./h</span>
          <span className="text-[#8B95A5]">Droga TCP</span>
          <span className="font-mono tabular-nums text-right text-[#E6EBF2]">{cycleStats.totalTcpDistanceM.toFixed(2)} m</span>
          <span className="text-[#8B95A5]">Moc / Energia</span>
          <span className="font-mono tabular-nums text-right text-[#E6EBF2]">
            {torque.powerWatts.toFixed(0)} W / {cycleStats.totalEnergyWh.toFixed(3)} Wh
          </span>
        </div>
      </div>

      {/* Torque & Motor Load Estimator */}
      <div className="border border-[#2B323D] bg-[#1E232B]">
        <div className="px-2.5 py-1.5 bg-[#13171C] border-b border-[#2B323D] flex items-center justify-between text-[10px] font-mono">
          <span className="text-[#8B95A5] uppercase tracking-wider">Moment obrotowy (Nm)</span>
          <span className="text-[#E6EBF2]">Ład. {payloadKg.toFixed(1)} kg</span>
        </div>
        <div className="p-2 flex flex-col gap-1.5">
          {JOINTS.map((j, idx) => {
            const nm = torque.torquesNm[idx] ?? 0;
            const pct = Math.min(125, torque.loadPercent[idx] ?? 0);
            const barColor = pct >= 100 ? '#EF4444' : pct >= 85 ? '#F59E0B' : '#EA580C';
            return (
              <div key={j.name} className="flex flex-col gap-0.5 text-[10.5px] font-mono tabular-nums">
                <div className="flex justify-between">
                  <span className="font-semibold text-[#F1F5F9]">{j.name}</span>
                  <span className={pct >= 100 ? 'text-[#F87171] font-semibold' : pct >= 85 ? 'text-[#FBBF24]' : 'text-[#94A0B2]'}>
                    {nm.toFixed(1)} / {torque.limitsNm[idx]} Nm ({pct.toFixed(0)}%)
                  </span>
                </div>
                <div className="w-full h-[4px] bg-[#13171C] border border-[#232933]">
                  <div className="h-full" style={{ width: `${Math.min(100, pct)}%`, backgroundColor: barColor }} />
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* 4x4 TCP Matrix */}
      <div className="border border-[#2B323D] bg-[#1E232B]">
        <div className="px-2.5 py-1.5 bg-[#13171C] border-b border-[#2B323D] text-[10px] font-mono text-[#8B95A5] uppercase tracking-wider">
          Macierz transformacji 4×4 (TCP)
        </div>
        <div className="p-2 grid grid-cols-4 gap-x-2 gap-y-0.5 font-mono tabular-nums text-[10.5px] text-right text-[#E6EBF2]">
          {[0, 1, 2, 3].map((row) =>
            [0, 1, 2, 3].map((col) => {
              const raw = m[row * 4 + col] ?? 0;
              const isPos = col === 3 && row < 3;
              const val = Math.abs(raw) < (isPos ? 0.05 : 0.0005) ? 0 : raw;
              return (
                <div key={`${row}-${col}`} className={isPos ? 'text-[#F97316]' : ''}>
                  {isPos ? val.toFixed(1) : val.toFixed(3)}
                </div>
              );
            }),
          )}
        </div>
      </div>

      {/* Manipulability */}
      <div className="border border-[#2B323D] bg-[#1E232B] px-2.5 py-1.5 text-[11px] flex flex-col gap-1">
        <div className="flex justify-between">
          <span className="text-[#8B95A5]">Manipulowalność w = |det(J)|</span>
          <span className="font-mono tabular-nums text-[#E6EBF2]">{manipulability.index.toFixed(5)}</span>
        </div>
        <div className="flex justify-between">
          <span className="text-[#8B95A5]">Stan Jakobianu</span>
          <span className={`font-mono font-semibold ${manipulability.isSingular ? 'text-[#F87171]' : manipulability.nearSingularity ? 'text-[#FBBF24]' : 'text-[#4ADE80]'}`}>
            {manipulability.isSingular ? 'OSOBLIWOŚĆ' : manipulability.nearSingularity ? 'ZBLIŻENIE' : 'OK'}
          </span>
        </div>
      </div>

      {/* Joint limits compact */}
      <div className="border border-[#2B323D] bg-[#1E232B] divide-y divide-[#2B323D]">
        {JOINTS.map((j, idx) => (
          <div key={j.name} className="px-2.5 py-1 flex justify-between font-mono tabular-nums text-[10.5px]">
            <span className="font-semibold text-[#F1F5F9]">{j.name}</span>
            <span className="text-[#687487]">[{j.minDeg}°, {j.maxDeg}°]</span>
            <span className={jointLimitsHit[idx] ? 'text-[#FBBF24] font-semibold' : 'text-[#E6EBF2]'}>{(degs[idx] ?? 0).toFixed(1)}°</span>
          </div>
        ))}
      </div>

      {/* Collisions */}
      <div className="border border-[#2B323D] bg-[#1E232B]">
        <div className="px-2.5 py-1.5 bg-[#13171C] border-b border-[#2B323D] flex items-center justify-between">
          <span className="text-[10px] font-mono text-[#8B95A5] uppercase tracking-wider">Kolizje</span>
          <label className="flex items-center gap-1.5 text-[11px] text-[#E6EBF2] cursor-pointer">
            <input type="checkbox" checked={showObstacles} onChange={(e) => setObstacleEnabled(e.target.checked)} className="accent-[#EA580C]" />
            Przeszkody
          </label>
        </div>
        <div className="p-2 text-[11px] font-mono">
          {!collision.hasCollision ? (
            <span className="text-[#8B95A5]">Brak aktywnych kolizji.</span>
          ) : (
            <div className="flex flex-col gap-1">
              {collision.events.map((ev, i) => (
                <div key={i} className="border border-[#DC2626] bg-[#3B1215]/70 px-2 py-1 text-[#FCA5A5]">
                  {ev.message}
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
