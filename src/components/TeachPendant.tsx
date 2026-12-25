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
    <aside className="w-[316px] shrink-0 bg-white border-l border-[#E2E8F0] flex flex-col min-h-0">
      <nav className="grid grid-cols-4 border-b border-[#E2E8F0] shrink-0">
        {tabs.map((tab, idx) => {
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`h-[36px] text-[11.5px] font-medium cursor-pointer border-b-2 ${
                idx < tabs.length - 1 ? 'border-r border-r-[#E2E8F0]' : ''
              } ${
                active
                  ? 'border-b-[#2563EB] text-[#2563EB] bg-white'
                  : tab.id === 'diagnostics' && hasCollision
                    ? 'border-b-transparent text-[#DC2626] bg-[#F8F9FA]'
                    : 'border-b-transparent text-[#64748B] bg-[#F8F9FA] hover:text-[#0F172A]'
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
