export type ToolId = 'gripper' | 'vacuum' | 'welder' | 'plotter';

export interface ToolDefinition {
  readonly id: ToolId;
  readonly name: string;
  readonly shortName: string;
  /** TCP offset from J6 flange along local +Z axis (mm). */
  readonly tcpOffsetZ: number;
  /** Physical tip extension past TCP (mm) for floor collision checks. */
  readonly tipExtraZ: number;
  /** Effective collision capsule radius near tool tip (mm). */
  readonly collisionRadiusMm: number;
  /** Action labels in UI. */
  readonly onLabel: string;
  readonly offLabel: string;
  /** True for gripper/vacuum pick tools; false for welder/plotter continuous tools. */
  readonly isPickTool: boolean;
}

export const TOOLS: Record<ToolId, ToolDefinition> = {
  gripper: {
    id: 'gripper',
    name: 'Chwytak równoległy (2-palczasty)',
    shortName: 'Chwytak',
    tcpOffsetZ: 95,
    tipExtraZ: 14,
    collisionRadiusMm: 14,
    onLabel: 'Zamknij',
    offLabel: 'Otwórz',
    isPickTool: true,
  },
  vacuum: {
    id: 'vacuum',
    name: 'Przyssawka próżniowa',
    shortName: 'Przyssawka',
    tcpOffsetZ: 108,
    tipExtraZ: 0,
    collisionRadiusMm: 16,
    onLabel: 'Próżnia ON',
    offLabel: 'Próżnia OFF',
    isPickTool: true,
  },
  welder: {
    id: 'welder',
    name: 'Palnik spawalniczy / Laser',
    shortName: 'Palnik',
    tcpOffsetZ: 148,
    tipExtraZ: 2,
    collisionRadiusMm: 10,
    onLabel: 'TOOL ON',
    offLabel: 'TOOL OFF',
    isPickTool: false,
  },
  plotter: {
    id: 'plotter',
    name: 'Pisak / Plotter techniczny',
    shortName: 'Plotter',
    tcpOffsetZ: 128,
    tipExtraZ: 0,
    collisionRadiusMm: 8,
    onLabel: 'Opuszczony (ON)',
    offLabel: 'Podniesiony (OFF)',
    isPickTool: false,
  },
};

export const TOOL_LIST: readonly ToolDefinition[] = [
  TOOLS.gripper,
  TOOLS.vacuum,
  TOOLS.welder,
  TOOLS.plotter,
];
