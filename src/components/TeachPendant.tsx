import { useRobotStore } from '../store/useRobotStore';
import type { PendantTab } from '../types/program';
import type { GizmoMode } from '../scene/RobotScene';
import { JogTab } from './JogTab';
import { ProgramTab } from './ProgramTab';
import { SceneEditorTab } from './SceneEditorTab';
import { DiagnosticsTab } from './DiagnosticsTab';

interface TeachPendantProps {
  gizmoMode: GizmoMode;
  onChangeGizmoMode: (mode: GizmoMode) => void;
}

export function TeachPendant({ gizmoMode, onChangeGizmoMode }: TeachPendantProps) {
  const activeTab = useRobotStore((s) => s.activeTab);
  const setActiveTab = useRobotStore((s) => s.setActiveTab);
  const hasCollision = useRobotStore((s) => s.collision.hasCollision);

  const tabs: Array<{ id: PendantTab; label: string }> = [
    { id: 'jog', label: 'Jog' },
    { id: 'program', label: 'Program' },
    { id: 'scene', label: 'Scena' },
    { id: 'diagnostics', label: hasCollision ? 'Diag. !' : 'Diag.' },
  ];

  return (
    <aside className="w-[316px] shrink-0 bg-[#171B21] border-l border-[#2B323D] flex flex-col min-h-0">
      <nav className="grid grid-cols-4 border-b border-[#2B323D] shrink-0 bg-[#13171C]">
        {tabs.map((tab, idx) => {
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`h-[36px] text-[11px] font-mono uppercase tracking-wider font-semibold cursor-pointer border-b-2 transition-colors ${
                idx < tabs.length - 1 ? 'border-r border-r-[#2B323D]' : ''
              } ${
                active
                  ? 'border-b-[#EA580C] text-[#F1F5F9] bg-[#171B21]'
                  : tab.id === 'diagnostics' && hasCollision
                    ? 'border-b-transparent text-[#F87171] bg-[#13171C]'
                    : 'border-b-transparent text-[#8B95A5] bg-[#13171C] hover:text-[#E6EBF2] hover:bg-[#1A1F26]'
              }`}
            >
              {tab.label}
            </button>
          );
        })}
      </nav>

      <div className="flex-1 overflow-y-auto eng-scroll p-2.5 min-h-0">
        {activeTab === 'jog' && (
          <JogTab gizmoMode={gizmoMode} onChangeGizmoMode={onChangeGizmoMode} />
        )}
        {activeTab === 'program' && <ProgramTab />}
        {activeTab === 'scene' && <SceneEditorTab />}
        {activeTab === 'diagnostics' && <DiagnosticsTab />}
      </div>
    </aside>
  );
}
