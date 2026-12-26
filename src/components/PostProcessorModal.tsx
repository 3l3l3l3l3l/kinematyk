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
    a.download = `${activePresetId || 'kinematyk'}.${activeMeta.ext}`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/65 flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-label="Eksport kodu przemysłowego"
        className="w-full max-w-[760px] max-h-[84vh] bg-[#171B21] border border-[#2B323D] flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="h-[42px] shrink-0 px-3 border-b border-[#2B323D] bg-[#13171C] flex items-center justify-between">
          <div className="flex items-baseline gap-2">
            <span className="text-[13px] font-semibold text-[#F1F5F9]">
              Postprocesor — Eksport Kodu
            </span>
            <span className="text-[11px] font-mono text-[#8B95A5]">
              ({steps.length} kroków)
            </span>
          </div>
          <button
            type="button"
            aria-label="Zamknij modal"
            onClick={onClose}
            className="w-[26px] h-[26px] flex items-center justify-center text-[#8B95A5] hover:text-[#F1F5F9] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="grid grid-cols-4 border-b border-[#2B323D] shrink-0">
          {FORMATS.map((f, i) => (
            <button
              key={f.id}
              type="button"
              onClick={() => setFormat(f.id)}
              className={`h-[34px] text-[11.5px] font-mono font-medium cursor-pointer ${
                i < FORMATS.length - 1 ? 'border-r border-[#2B323D]' : ''
              } ${
                format === f.id
                  ? 'bg-[#EA580C] text-white'
                  : 'bg-[#1E232B] text-[#94A0B2] hover:text-[#E6EBF2] hover:bg-[#262D38]'
              }`}
            >
              {f.label} (.{f.ext})
            </button>
          ))}
        </div>

        <pre className="flex-1 overflow-auto eng-scroll p-3 bg-[#13171C] font-mono tabular-nums text-[11.5px] leading-[1.5] text-[#E6EBF2] whitespace-pre min-h-[260px]">
          {code}
        </pre>

        <div className="h-[44px] shrink-0 px-3 border-t border-[#2B323D] bg-[#171B21] flex items-center justify-between">
          <span className="text-[11px] text-[#8B95A5] font-mono">
            {activePresetId || 'kinematyk'}.{activeMeta.ext}
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleCopy}
              className="h-[30px] px-3 border border-[#2B323D] bg-[#1E232B] text-[12px] text-[#E6EBF2] hover:bg-[#262D38] flex items-center gap-1.5 cursor-pointer"
            >
              <Copy className="w-3.5 h-3.5" />
              {copied ? 'Skopiowano' : 'Kopiuj'}
            </button>
            <button
              type="button"
              onClick={handleDownload}
              className="h-[30px] px-3 bg-[#EA580C] text-white text-[12px] font-medium hover:bg-[#F97316] flex items-center gap-1.5 cursor-pointer"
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
