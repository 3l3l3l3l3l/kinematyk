import { useMemo, useState } from 'react';
import { Copy, Download, X } from 'lucide-react';
import { exportProgramCode, type PostProcessorFormat } from '../kinematics';
import { useRobotStore } from '../store/useRobotStore';

interface PostProcessorModalProps {
  onClose: () => void;
}

const FORMATS: Array<{ id: PostProcessorFormat; label: string; ext: string }> = [
  { id: 'krl', label: 'KUKA KRL', ext: 'src' },
  { id: 'rapid', label: 'ABB RAPID', ext: 'mod' },
  { id: 'urscript', label: 'URScript', ext: 'script' },
  { id: 'gcode', label: 'G-code', ext: 'gcode' },
];

export function PostProcessorModal({ onClose }: PostProcessorModalProps) {
  const [format, setFormat] = useState<PostProcessorFormat>('krl');
  const [copied, setCopied] = useState(false);

  const steps = useRobotStore((s) => s.steps);
  const programName = useRobotStore((s) => s.programName);
  const activePresetId = useRobotStore((s) => s.activePresetId);

  const code = useMemo(
    () => exportProgramCode(format, programName, steps),
    [format, programName, steps],
  );

  const activeMeta = FORMATS.find((f) => f.id === format)!;

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      setTimeout(() => setCopied(false), 1400);
    } catch {
      // Clipboard fallback omitted intentionally
    }
  };

  const handleDownload = () => {
    const blob = new Blob([code], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${activePresetId || 'kr600'}.${activeMeta.ext}`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-[#0F172A]/40 flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-label="Eksport kodu przemysłowego"
        className="w-full max-w-[760px] max-h-[84vh] bg-white border border-[#E2E8F0] flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="h-[42px] shrink-0 px-3 border-b border-[#E2E8F0] bg-[#F8F9FA] flex items-center justify-between">
          <div className="flex items-baseline gap-2">
            <span className="text-[13px] font-semibold text-[#0F172A]">
              Postprocesor — Eksport Kodu
            </span>
            <span className="text-[11px] font-mono text-[#64748B]">
              ({steps.length} kroków)
            </span>
          </div>
          <button
            type="button"
            aria-label="Zamknij modal"
            onClick={onClose}
            className="w-[26px] h-[26px] flex items-center justify-center text-[#64748B] hover:text-[#0F172A] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="grid grid-cols-4 border-b border-[#E2E8F0] shrink-0">
          {FORMATS.map((f, i) => (
            <button
              key={f.id}
              type="button"
              onClick={() => setFormat(f.id)}
              className={`h-[34px] text-[12px] font-medium cursor-pointer ${
                i < FORMATS.length - 1 ? 'border-r border-[#E2E8F0]' : ''
              } ${
                format === f.id
                  ? 'bg-[#2563EB] text-white'
                  : 'bg-white text-[#64748B] hover:text-[#0F172A] hover:bg-[#F8F9FA]'
              }`}
            >
              {f.label} (.{f.ext})
            </button>
          ))}
        </div>

        <pre className="flex-1 overflow-auto eng-scroll p-3 bg-[#F8F9FA] font-mono tabular-nums text-[11.5px] leading-[1.5] text-[#0F172A] whitespace-pre min-h-[260px]">
          {code}
        </pre>

        <div className="h-[44px] shrink-0 px-3 border-t border-[#E2E8F0] bg-white flex items-center justify-between">
          <span className="text-[11px] text-[#64748B] font-mono">
            {activePresetId || 'kr600'}.{activeMeta.ext}
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleCopy}
              className="h-[30px] px-3 border border-[#E2E8F0] bg-white text-[12px] text-[#0F172A] hover:bg-[#F1F5F9] flex items-center gap-1.5 cursor-pointer"
            >
              <Copy className="w-3.5 h-3.5" />
              {copied ? 'Skopiowano' : 'Kopiuj'}
            </button>
            <button
              type="button"
              onClick={handleDownload}
              className="h-[30px] px-3 bg-[#2563EB] text-white text-[12px] font-medium hover:bg-[#1D4ED8] flex items-center gap-1.5 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              Pobierz .{activeMeta.ext}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
