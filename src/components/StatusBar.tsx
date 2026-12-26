import { useRobotStore } from '../store/useRobotStore';

export function StatusBar() {
  const fk = useRobotStore((s) => s.fk);
  const statusCode = useRobotStore((s) => s.statusCode);
  const activeTab = useRobotStore((s) => s.activeTab);
  const jogMode = useRobotStore((s) => s.jogMode);
  const activeStepIndex = useRobotStore((s) => s.activeStepIndex);
  const programState = useRobotStore((s) => s.programState);
  const stepsCount = useRobotStore((s) => s.steps.length);
  const gamepadConnected = useRobotStore((s) => s.gamepadConnected);

  const hint =
    programState === 'playing'
      ? `Odtwarzanie • Krok ${activeStepIndex + 1}/${stepsCount} • PPM: obrót • Scroll: zoom`
      : activeTab === 'scene'
        ? 'Kliknij obiekt w 3D, aby przesunąć go gizmem • PPM: obrót kamery'
        : activeTab === 'jog' && jogMode === 'cartesian'
          ? 'Gizmo 3D lub klawisze W/A/S/D/Q/E • PPM: obrót • Scroll: zoom'
          : 'Najedź na krok programu, aby zobaczyć Ghost Arm • W/A/S/D/Q/E: ruch TCP';

  const statusColor =
    statusCode === 'KOLIZJA' || statusCode === 'E-STOP'
      ? 'text-[#F87171]'
      : statusCode === 'OSOBLIWOŚĆ' || statusCode === 'LIMIT OSI'
        ? 'text-[#FBBF24]'
        : 'text-[#4ADE80]';

  const [x, y, z] = fk.tcpPosition;
  const { roll, pitch, yaw } = fk.tcpRpyDeg;

  const fmt = (n: number, d = 1) => (Math.abs(n) < 0.05 ? 0 : n).toFixed(d);
  const fmtAngle = (n: number) => {
    if (Math.abs(n) < 0.05) return '0.0';
    if (Math.abs(n + 180) < 0.05) return '180.0';
    return n.toFixed(1);
  };

  return (
    <footer className="h-[28px] shrink-0 bg-[#171B21] border-t border-[#2B323D] px-3 flex items-center justify-between gap-3 text-[11px]">
      <div className="flex items-center gap-2 min-w-0">
        <span className="text-[#8B95A5] truncate">{hint}</span>
        {gamepadConnected && (
          <span className="font-mono text-[10.5px] text-[#60A5FA] shrink-0">
            PAD OK
          </span>
        )}
      </div>

      <div className="flex items-center gap-3 font-mono tabular-nums shrink-0 text-[#E6EBF2]">
        <div>
          <span className="text-[#8B95A5] mr-1">TCP:</span>
          <span>
            {fmt(x)} / {fmt(y)} / {fmt(z)} <span className="text-[#687487]">mm</span>
          </span>
        </div>
        <div className="h-3 w-px bg-[#2B323D]" />
        <div className="hidden sm:block">
          <span className="text-[#8B95A5] mr-1">RPY:</span>
          <span>
            {fmtAngle(roll)} / {fmtAngle(pitch)} / {fmtAngle(yaw)}°
          </span>
        </div>
        <div className="h-3 w-px bg-[#2B323D]" />
        <div className={`font-semibold tracking-wider flex items-center gap-1.5 ${statusColor}`}>
          <span className="w-1.5 h-1.5 rounded-full bg-current inline-block" />
          {statusCode}
        </div>
      </div>
    </footer>
  );
}
