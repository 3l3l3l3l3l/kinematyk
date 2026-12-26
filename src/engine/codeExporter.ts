import { exportProgramCode } from '../kinematics';
import type { ProgramStep } from '../types/program';
import type {
  CodeExportFormat,
  SwarmRobotId,
  SwarmScenarioDefinition,
} from '../types/robotics';

/**
 * Generates syntactically clean industrial robot controller code
 * (KUKA KRL .src, ABB RAPID .mod, URScript .script) for either a Swarm robot
 * cycle or a Single-Arm Precision Lab program.
 */
export function exportSwarmRobotCode(
  format: CodeExportFormat,
  scenario: SwarmScenarioDefinition,
  robotId: SwarmRobotId,
): string {
  const base = scenario.robots.find((r) => r.id === robotId)!;
  const track = scenario.tracks[robotId];
  const steps: ProgramStep[] = track.map((w, i) => ({
    id: `${robotId}-${i + 1}`,
    type: w.motion,
    label: w.label,
    jointsDeg: w.jointsDeg,
    speed: w.motion === 'LIN' ? 45 : 85,
    zoneMm: w.zoneId ? 0 : 12,
  }));

  const headerNote =
    format === 'krl'
      ? `; Kinematyk Swarm Cell — ${scenario.shortName} | ${base.label} (${base.role})\n`
      : format === 'rapid'
        ? `! Kinematyk Swarm Cell — ${scenario.shortName} | ${base.label} (${base.role})\n`
        : `# Kinematyk Swarm Cell — ${scenario.shortName} | ${base.label} (${base.role})\n`;

  const raw = exportProgramCode(
    format,
    `kinematyk_${robotId}_${scenario.id.replace(/-/g, '_')}`,
    steps,
  );
  return headerNote + raw;
}

export function exportSingleArmCode(
  format: CodeExportFormat,
  programName: string,
  steps: readonly ProgramStep[],
): string {
  return exportProgramCode(format, programName, steps);
}

export function getExportExtension(format: CodeExportFormat): string {
  return format === 'krl' ? 'src' : format === 'rapid' ? 'mod' : 'script';
}

export function getExportLabel(format: CodeExportFormat): string {
  return format === 'krl' ? 'KUKA KRL' : format === 'rapid' ? 'ABB RAPID' : 'URScript';
}
