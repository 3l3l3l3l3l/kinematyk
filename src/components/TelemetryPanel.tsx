import { useEffect, useRef, useState } from 'react';
import { JOINTS } from '../kinematics';
import { telemetryBuffer, useRobotStore } from '../store/useRobotStore';

const AXIS_COLORS = ['#0f172a', '#2563eb', '#dc2626', '#16a34a', '#d97706', '#64748b'];

export function TelemetryPanel() {
  const [mode, setMode] = useState<'angles' | 'velocity'>('angles');
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const toggleOverlay = useRobotStore((s) => s.toggleOverlay);

  useEffect(() => {
    let raf = 0;

    const draw = () => {
      raf = requestAnimationFrame(draw);
      const canvas = canvasRef.current;
      if (!canvas) return;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const w = canvas.clientWidth;
      const h = canvas.clientHeight;
      if (canvas.width !== w * dpr || canvas.height !== h * dpr) {
        canvas.width = w * dpr;
        canvas.height = h * dpr;
      }
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      ctx.save();
      ctx.scale(dpr, dpr);
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, w, h);

      // Horizontal reference grid + 85% limit warning lines
      ctx.strokeStyle = '#e2e8f0';
      ctx.lineWidth = 1;
      for (const frac of [0.25, 0.5, 0.75]) {
        const y = Math.round(h * frac) + 0.5;
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(w, y);
        ctx.stroke();
      }

      // 85% limit dashed lines (mapped onto normalized -100%..+100%)
      ctx.strokeStyle = '#f59e0b';
      ctx.setLineDash([4, 4]);
      for (const lim of [0.075, 0.925]) {
        const y = Math.round(h * lim) + 0.5;
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(w, y);
        ctx.stroke();
      }
      ctx.setLineDash([]);

      const buf = telemetryBuffer;
      if (buf.length >= 2) {
        for (let j = 0; j < 6; j++) {
          const joint = JOINTS[j]!;
          ctx.strokeStyle = AXIS_COLORS[j]!;
          ctx.lineWidth = 1.25;
          ctx.beginPath();

          for (let i = 0; i < buf.length; i++) {
            const sample = buf[i]!;
            const x = (i / (buf.length - 1)) * w;
            let norm: number;
            if (mode === 'angles') {
              const half = Math.max(Math.abs(joint.maxDeg), Math.abs(joint.minDeg));
              norm = sample.jointsDeg[j]! / half;
            } else {
              norm = sample.velDegPerSec[j]! / joint.maxVelDegPerSec;
            }
            const clamped = Math.max(-1, Math.min(1, norm));
            const y = h * 0.5 - clamped * h * 0.45;
            if (i === 0) ctx.moveTo(x, y);
            else ctx.lineTo(x, y);
          }
          ctx.stroke();
        }
      } else {
        ctx.fillStyle = '#94a3b8';
        ctx.font = '11px monospace';
        ctx.fillText('Brak ruchu — uruchom program lub użyj Jog.', 10, h / 2 + 4);
      }

      ctx.restore();
    };

    raf = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(raf);
  }, [mode]);

  return (
    <section className="h-[118px] shrink-0 bg-white border-t border-[#E2E8F0] flex flex-col">
      <div className="h-[26px] shrink-0 px-3 border-b border-[#E2E8F0] bg-[#F8F9FA] flex items-center justify-between gap-2 text-[11px]">
        <div className="flex items-center gap-3">
          <span className="font-mono font-semibold text-[#0F172A] uppercase tracking-wider">
            Telemetria J1–J6
          </span>
          <div className="flex border border-[#E2E8F0]">
            <button
              type="button"
              onClick={() => setMode('angles')}
              className={`h-[18px] px-2 text-[10.5px] border-r border-[#E2E8F0] cursor-pointer ${
                mode === 'angles' ? 'bg-[#2563EB] text-white' : 'bg-white text-[#64748B]'
              }`}
            >
              Kąty (%)
            </button>
            <button
              type="button"
              onClick={() => setMode('velocity')}
              className={`h-[18px] px-2 text-[10.5px] cursor-pointer ${
                mode === 'velocity' ? 'bg-[#2563EB] text-white' : 'bg-white text-[#64748B]'
              }`}
            >
              Prędkości (%)
            </button>
          </div>
          <div className="hidden md:flex items-center gap-2 font-mono text-[10.5px]">
            {JOINTS.map((j, idx) => (
              <span key={j.name} className="flex items-center gap-1 text-[#0F172A]">
                <span
                  className="inline-block w-2.5 h-[2px]"
                  style={{ backgroundColor: AXIS_COLORS[idx] }}
                />
                {j.name}
              </span>
            ))}
            <span className="text-[#B45309] ml-1">--- 85% limit</span>
          </div>
        </div>

        <button
          type="button"
          onClick={() => toggleOverlay('showTelemetry')}
          className="text-[11px] text-[#64748B] hover:text-[#0F172A] cursor-pointer"
        >
          Zwiń
        </button>
      </div>

      <div className="flex-1 min-h-0 px-2 py-1">
        <canvas ref={canvasRef} className="w-full h-full block" />
      </div>
    </section>
  );
}
