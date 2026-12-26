import { useEffect, useRef, useState } from 'react';
import { swarmTelemetryBuffer } from '../store/useSwarmStore';
import type { SwarmRobotId } from '../types/robotics';

const ROBOT_COLORS: Record<SwarmRobotId, string> = {
  R1: '#E85D04',
  R2: '#F87171',
  R3: '#38BDF8',
  R4: '#F59E0B',
};

export function SwarmTelemetryChart() {
  const [metric, setMetric] = useState<'speed' | 'load'>('speed');
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    let raf = 0;
    const draw = () => {
      raf = requestAnimationFrame(draw);
      const canvas = canvasRef.current;
      if (!canvas) return;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const w = canvas.clientWidth;
      const h = canvas.clientHeight;
      if (w <= 0 || h <= 0) return;
      if (canvas.width !== w * dpr || canvas.height !== h * dpr) {
        canvas.width = w * dpr;
        canvas.height = h * dpr;
      }
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      ctx.save();
      ctx.scale(dpr, dpr);
      ctx.fillStyle = '#0D1014';
      ctx.fillRect(0, 0, w, h);

      ctx.strokeStyle = '#1E242E';
      ctx.lineWidth = 1;
      for (const f of [0.25, 0.5, 0.75]) {
        const y = Math.round(h * f) + 0.5;
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(w, y);
        ctx.stroke();
      }

      const buf = swarmTelemetryBuffer;
      if (buf.length >= 2) {
        const maxVal = metric === 'speed' ? 950 : 120;
        for (const id of ['R1', 'R2', 'R3', 'R4'] as SwarmRobotId[]) {
          ctx.strokeStyle = ROBOT_COLORS[id];
          ctx.lineWidth = 1.35;
          ctx.beginPath();
          for (let i = 0; i < buf.length; i++) {
            const sample = buf[i]!;
            const val = metric === 'speed' ? sample.tcpSpeeds[id] : sample.peakLoads[id];
            const x = (i / (buf.length - 1)) * w;
            const y = h - 4 - Math.min(1, val / maxVal) * (h - 8);
            if (i === 0) ctx.moveTo(x, y);
            else ctx.lineTo(x, y);
          }
          ctx.stroke();
        }
      } else {
        ctx.fillStyle = '#687487';
        ctx.font = '10px monospace';
        ctx.fillText('Zbieranie telemetrii...', 8, h / 2 + 3);
      }

      ctx.restore();
    };
    raf = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(raf);
  }, [metric]);

  return (
    <div className="shrink-0 border-t border-[#262C36] bg-[#12151A] p-2 flex flex-col gap-1">
      <div className="flex items-center justify-between text-[10px] font-mono">
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setMetric('speed')}
            className={`px-1.5 py-0.5 border cursor-pointer ${
              metric === 'speed'
                ? 'border-[#38BDF8] bg-[#38BDF8]/15 text-[#38BDF8]'
                : 'border-[#262C36] text-[#8B95A5]'
            }`}
          >
            TCP mm/s
          </button>
          <button
            type="button"
            onClick={() => setMetric('load')}
            className={`px-1.5 py-0.5 border cursor-pointer ${
              metric === 'load'
                ? 'border-[#E85D04] bg-[#E85D04]/15 text-[#F97316]'
                : 'border-[#262C36] text-[#8B95A5]'
            }`}
          >
            Moment %
          </button>
        </div>
        <div className="flex items-center gap-1.5 text-[9.5px] text-[#8B95A5]">
          {(['R1', 'R2', 'R3', 'R4'] as SwarmRobotId[]).map((id) => (
            <span key={id} className="flex items-center gap-0.5">
              <span
                className="w-2 h-[2px] inline-block"
                style={{ backgroundColor: ROBOT_COLORS[id] }}
              />
              {id}
            </span>
          ))}
        </div>
      </div>
      <canvas ref={canvasRef} className="w-full h-[64px] block border border-[#262C36]" />
    </div>
  );
}
