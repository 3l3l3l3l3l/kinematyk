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
        <div className="border border-[#DC2626] bg-[#FEF2F2] p-2 flex flex-col gap-1.5 text-[11px] text-[#991B1B]">
          <div className="font-mono font-semibold">AKTYWNY ALARM E-STOP</div>
          <div>{eStopReason ?? 'Zatrzymanie awaryjne.'}</div>
          <button type="button" onClick={resetSafety} className="h-[24px] bg-[#0F172A] text-white text-[11px] font-mono cursor-pointer">
            Reset Safety
          </button>
        </div>
      )}

      {/* Production Cycle Stats */}
      <div className="border border-[#E2E8F0] bg-white">
        <div className="px-2.5 py-1.5 bg-[#F8F9FA] border-b border-[#E2E8F0] text-[10.5px] text-[#64748B] uppercase tracking-wider">
          Statystyki produkcyjne
        </div>
        <div className="p-2 grid grid-cols-2 gap-x-2 gap-y-1 text-[11px]">
          <span className="text-[#64748B]">Licznik cykli</span>
          <span className="font-mono tabular-nums text-right text-[#0F172A]">{cycleStats.cycleCount}</span>
          <span className="text-[#64748B]">Czas cyklu (ost.)</span>
          <span className="font-mono tabular-nums text-right text-[#0F172A]">{cycleStats.lastCycleTimeSec.toFixed(1)} s</span>
          <span className="text-[#64748B]">Wydajność</span>
          <span className="font-mono tabular-nums text-right text-[#0F172A]">{throughput} szt./h</span>
          <span className="text-[#64748B]">Droga TCP</span>
          <span className="font-mono tabular-nums text-right text-[#0F172A]">{cycleStats.totalTcpDistanceM.toFixed(2)} m</span>
          <span className="text-[#64748B]">Moc / Energia</span>
          <span className="font-mono tabular-nums text-right text-[#0F172A]">
            {torque.powerWatts.toFixed(0)} W / {cycleStats.totalEnergyWh.toFixed(3)} Wh
          </span>
        </div>
      </div>

      {/* Torque & Motor Load Estimator */}
      <div className="border border-[#E2E8F0] bg-white">
        <div className="px-2.5 py-1.5 bg-[#F8F9FA] border-b border-[#E2E8F0] flex items-center justify-between text-[10.5px]">
          <span className="text-[#64748B] uppercase tracking-wider">Moment obrotowy (Nm)</span>
          <span className="font-mono text-[#0F172A]">Ład. {payloadKg.toFixed(1)} kg</span>
        </div>
        <div className="p-2 flex flex-col gap-1.5">
          {JOINTS.map((j, idx) => {
            const nm = torque.torquesNm[idx] ?? 0;
            const pct = Math.min(125, torque.loadPercent[idx] ?? 0);
            const barColor = pct >= 100 ? '#DC2626' : pct >= 85 ? '#F59E0B' : '#2563EB';
            return (
              <div key={j.name} className="flex flex-col gap-0.5 text-[10.5px] font-mono tabular-nums">
                <div className="flex justify-between">
                  <span className="font-semibold text-[#0F172A]">{j.name}</span>
                  <span className={pct >= 100 ? 'text-[#DC2626] font-semibold' : pct >= 85 ? 'text-[#B45309]' : 'text-[#64748B]'}>
                    {nm.toFixed(1)} / {torque.limitsNm[idx]} Nm ({pct.toFixed(0)}%)
                  </span>
                </div>
                <div className="w-full h-[4px] bg-[#E2E8F0]">
                  <div className="h-full" style={{ width: `${Math.min(100, pct)}%`, backgroundColor: barColor }} />
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* 4x4 TCP Matrix */}
      <div className="border border-[#E2E8F0] bg-white">
        <div className="px-2.5 py-1.5 bg-[#F8F9FA] border-b border-[#E2E8F0] text-[10.5px] text-[#64748B] uppercase tracking-wider">
          Macierz transformacji 4×4 (TCP)
        </div>
        <div className="p-2 grid grid-cols-4 gap-x-2 gap-y-0.5 font-mono tabular-nums text-[10.5px] text-right text-[#0F172A]">
          {[0, 1, 2, 3].map((row) =>
            [0, 1, 2, 3].map((col) => {
              const raw = m[row * 4 + col] ?? 0;
              const isPos = col === 3 && row < 3;
              const val = Math.abs(raw) < (isPos ? 0.05 : 0.0005) ? 0 : raw;
              return (
                <div key={`${row}-${col}`} className={isPos ? 'text-[#2563EB]' : ''}>
                  {isPos ? val.toFixed(1) : val.toFixed(3)}
                </div>
              );
            }),
          )}
        </div>
      </div>

      {/* Manipulability */}
      <div className="border border-[#E2E8F0] bg-white px-2.5 py-1.5 text-[11px] flex flex-col gap-1">
        <div className="flex justify-between">
          <span className="text-[#64748B]">Manipulowalność w = |det(J)|</span>
          <span className="font-mono tabular-nums">{manipulability.index.toFixed(5)}</span>
        </div>
        <div className="flex justify-between">
          <span className="text-[#64748B]">Stan Jakobianu</span>
          <span className={`font-mono font-semibold ${manipulability.isSingular ? 'text-[#DC2626]' : manipulability.nearSingularity ? 'text-[#B45309]' : 'text-[#0F172A]'}`}>
            {manipulability.isSingular ? 'OSOBLIWOŚĆ' : manipulability.nearSingularity ? 'ZBLIŻENIE' : 'OK'}
          </span>
        </div>
      </div>

      {/* Joint limits compact */}
      <div className="border border-[#E2E8F0] bg-white divide-y divide-[#E2E8F0]">
        {JOINTS.map((j, idx) => (
          <div key={j.name} className="px-2.5 py-1 flex justify-between font-mono tabular-nums text-[10.5px]">
            <span className="font-semibold">{j.name}</span>
            <span className="text-[#64748B]">[{j.minDeg}°, {j.maxDeg}°]</span>
            <span className={jointLimitsHit[idx] ? 'text-[#B45309] font-semibold' : ''}>{(degs[idx] ?? 0).toFixed(1)}°</span>
          </div>
        ))}
      </div>

      {/* Collisions */}
      <div className="border border-[#E2E8F0] bg-white">
        <div className="px-2.5 py-1.5 bg-[#F8F9FA] border-b border-[#E2E8F0] flex items-center justify-between">
          <span className="text-[10.5px] text-[#64748B] uppercase tracking-wider">Kolizje</span>
          <label className="flex items-center gap-1.5 text-[11px] cursor-pointer">
            <input type="checkbox" checked={showObstacles} onChange={(e) => setObstacleEnabled(e.target.checked)} className="accent-[#2563EB]" />
            Przeszkody
          </label>
        </div>
        <div className="p-2 text-[11px] font-mono">
          {!collision.hasCollision ? (
            <span className="text-[#64748B]">Brak aktywnych kolizji.</span>
          ) : (
            <div className="flex flex-col gap-1">
              {collision.events.map((ev, i) => (
                <div key={i} className="border border-[#DC2626] bg-[#FEF2F2] px-2 py-1 text-[#991B1B]">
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
