import { type Vec3, type Vec6, degToRad, computeForwardKinematics, TOOLS } from '../kinematics';
import type {
  RobotBasePlacement,
  SwarmRobotId,
  SwarmScenarioDefinition,
  SwarmScenarioId,
  SwarmWaypoint,
} from '../types/robotics';

export const SWARM_ROBOT_BASES: readonly RobotBasePlacement[] = [
  {
    id: 'R1',
    label: 'R1 • Podajnik',
    role: 'Pobieranie z taśmy → stół obrotowy',
    basePositionMm: [-510, -470, 0],
    baseYawRad: Math.PI / 2 - 0.34,
    toolId: 'gripper',
    accentHex: '#E85D04',
    priority: 1,
    homeJointsDeg: [-18, 12, 16, 0, 62, 0],
  },
  {
    id: 'R2',
    label: 'R2 • Głowica L',
    role: 'Obróbka / spawanie lewa strona',
    basePositionMm: [-290, 480, 0],
    baseYawRad: -Math.PI / 2 + 0.36,
    toolId: 'welder',
    accentHex: '#EA580C',
    priority: 2,
    homeJointsDeg: [14, 14, 16, 0, 60, 0],
  },
  {
    id: 'R3',
    label: 'R3 • Głowica P',
    role: 'Obróbka / spawanie prawa strona',
    basePositionMm: [290, 480, 0],
    baseYawRad: -Math.PI / 2 - 0.36,
    toolId: 'welder',
    accentHex: '#38BDF8',
    priority: 3,
    homeJointsDeg: [-14, 14, 16, 0, 60, 0],
  },
  {
    id: 'R4',
    label: 'R4 • Paletyzer',
    role: 'Odbiór ze stołu → paleta wyjściowa',
    basePositionMm: [510, -470, 0],
    baseYawRad: Math.PI / 2 + 0.34,
    toolId: 'gripper',
    accentHex: '#F59E0B',
    priority: 4,
    homeJointsDeg: [18, 12, 16, 0, 62, 0],
  },
];

function cloneBases(toolOverride?: Record<SwarmRobotId, 'gripper' | 'welder' | 'vacuum' | 'plotter'>): RobotBasePlacement[] {
  return SWARM_ROBOT_BASES.map((b) => ({
    ...b,
    toolId: toolOverride ? toolOverride[b.id] : b.toolId,
  }));
}

/** Transform a robot-local position (mm) into cell world space (mm). */
export function localToWorldMm(localPt: Vec3, basePos: Vec3, yawRad: number): Vec3 {
  const c = Math.cos(yawRad);
  const s = Math.sin(yawRad);
  return [
    basePos[0] + localPt[0] * c - localPt[1] * s,
    basePos[1] + localPt[0] * s + localPt[1] * c,
    basePos[2] + localPt[2],
  ];
}

/** Compute world TCP for a robot placement and joint angles (deg). */
export function computeRobotWorldTcp(base: RobotBasePlacement, jointsDeg: Vec6): Vec3 {
  const qRad = jointsDeg.map(degToRad) as Vec6;
  const fk = computeForwardKinematics(qRad, TOOLS[base.toolId].tcpOffsetZ);
  return localToWorldMm(fk.tcpPosition, base.basePositionMm, base.baseYawRad);
}

// ---------------------------------------------------------------------------
// SCENARIO 1: PICK & PLACE LINE (default live auto-playing Swarm showcase!)
// R1 picks housing from conveyor -> rotary table (Z1)
// R2 inspects/spot-welds left side (Z1)
// R3 inspects/spot-welds right side (Z2)
// R4 transfers finished housing from rotary table -> outfeed pallet (Z2)
// ---------------------------------------------------------------------------
const pickPlaceTracks: Record<SwarmRobotId, readonly SwarmWaypoint[]> = {
  R1: [
    { phase: 0.0, label: 'Home R1', jointsDeg: [-18, 10, 18, 0, 62, 0], motion: 'PTP', gripper: 'open' },
    { phase: 0.14, label: 'Nad taśmą', jointsDeg: [-4, 24, 14, 0, 52, 12], motion: 'PTP', gripper: 'open' },
    { phase: 0.24, label: 'Pobór detalu', jointsDeg: [-4, 38, 22, 0, 30, 12], motion: 'LIN', gripper: 'close' },
    { phase: 0.36, label: 'Wznios z taśmy', jointsDeg: [-4, 16, 12, 0, 62, 12], motion: 'LIN', gripper: 'close' },
    { phase: 0.52, label: 'Dojazd Z1 (stół)', jointsDeg: [42, 34, 8, 0, 48, -28], motion: 'PTP', gripper: 'close', zoneId: 'Z1' },
    { phase: 0.62, label: 'Odłożenie na stół', jointsDeg: [42, 46, 14, 0, 30, -28], motion: 'LIN', gripper: 'open', zoneId: 'Z1' },
    { phase: 0.76, label: 'Odjazd ze Z1', jointsDeg: [24, 14, 16, 0, 60, -10], motion: 'PTP', gripper: 'open' },
    { phase: 1.0, label: 'Powrót Home', jointsDeg: [-18, 10, 18, 0, 62, 0], motion: 'PTP', gripper: 'open' },
  ],
  R2: [
    { phase: 0.0, label: 'Gotowość R2', jointsDeg: [16, 10, 20, 0, 60, 0], motion: 'PTP', toolOn: false },
    { phase: 0.22, label: 'Oczekiwanie Z1', jointsDeg: [10, 18, 16, 0, 56, 8], motion: 'PTP', toolOn: false },
    { phase: 0.44, label: 'Dojazd obróbki L', jointsDeg: [-16, 36, 12, 0, 42, 18], motion: 'PTP', toolOn: false, zoneId: 'Z1' },
    { phase: 0.56, label: 'Obróbka L — start', jointsDeg: [-16, 44, 16, 0, 30, 18], motion: 'LIN', toolOn: true, zoneId: 'Z1' },
    { phase: 0.72, label: 'Obróbka L — łuk', jointsDeg: [-4, 46, 15, 0, 29, 8], motion: 'LIN', toolOn: true, zoneId: 'Z1' },
    { phase: 0.84, label: 'Odjazd L', jointsDeg: [12, 18, 16, 0, 56, 0], motion: 'PTP', toolOn: false },
    { phase: 1.0, label: 'Gotowość R2', jointsDeg: [16, 10, 20, 0, 60, 0], motion: 'PTP', toolOn: false },
  ],
  R3: [
    { phase: 0.0, label: 'Gotowość R3', jointsDeg: [-16, 12, 18, 0, 60, 0], motion: 'PTP', toolOn: false },
    { phase: 0.16, label: 'Dojazd obróbki P', jointsDeg: [14, 34, 12, 0, 44, -14], motion: 'PTP', toolOn: false, zoneId: 'Z2' },
    { phase: 0.28, label: 'Obróbka P — start', jointsDeg: [14, 44, 16, 0, 30, -14], motion: 'LIN', toolOn: true, zoneId: 'Z2' },
    { phase: 0.46, label: 'Obróbka P — koniec', jointsDeg: [4, 45, 16, 0, 29, -4], motion: 'LIN', toolOn: true, zoneId: 'Z2' },
    { phase: 0.62, label: 'Odjazd P', jointsDeg: [-10, 18, 18, 0, 54, 0], motion: 'PTP', toolOn: false },
    { phase: 0.86, label: 'Inspekcja boczna', jointsDeg: [-24, 16, 22, 0, 52, 10], motion: 'PTP', toolOn: false },
    { phase: 1.0, label: 'Gotowość R3', jointsDeg: [-16, 12, 18, 0, 60, 0], motion: 'PTP', toolOn: false },
  ],
  R4: [
    { phase: 0.0, label: 'Home R4', jointsDeg: [18, 10, 18, 0, 62, 0], motion: 'PTP', gripper: 'open' },
    { phase: 0.18, label: 'Oczekiwanie Z2', jointsDeg: [-22, 14, 18, 0, 58, 12], motion: 'PTP', gripper: 'open' },
    { phase: 0.42, label: 'Nad stołem Z2', jointsDeg: [-42, 34, 8, 0, 48, 28], motion: 'PTP', gripper: 'open', zoneId: 'Z2' },
    { phase: 0.54, label: 'Odbiór detalu', jointsDeg: [-42, 46, 14, 0, 30, 28], motion: 'LIN', gripper: 'close', zoneId: 'Z2' },
    { phase: 0.68, label: 'Wznios ze stołu', jointsDeg: [-26, 16, 12, 0, 62, 18], motion: 'LIN', gripper: 'close' },
    { phase: 0.82, label: 'Nad paletą wyj.', jointsDeg: [66, 24, 20, 0, 46, -24], motion: 'PTP', gripper: 'close' },
    { phase: 0.90, label: 'Odłożenie na paletę', jointsDeg: [66, 38, 24, 0, 28, -24], motion: 'LIN', gripper: 'open' },
    { phase: 1.0, label: 'Powrót Home', jointsDeg: [18, 10, 18, 0, 62, 0], motion: 'PTP', gripper: 'open' },
  ],
};

// ---------------------------------------------------------------------------
// SCENARIO 2: DUAL-ARM SPOT WELDING (all 4 welding torches on central frame!)
// ---------------------------------------------------------------------------
const dualWeldTracks: Record<SwarmRobotId, readonly SwarmWaypoint[]> = {
  R1: [
    { phase: 0.0, label: 'Dojazd przód L', jointsDeg: [28, 24, 16, 0, 50, -16], motion: 'PTP', toolOn: false },
    { phase: 0.16, label: 'Punkt spawu 1', jointsDeg: [34, 42, 14, 0, 34, -20], motion: 'LIN', toolOn: true, zoneId: 'ZW1' },
    { phase: 0.30, label: 'Przesunięcie L', jointsDeg: [24, 38, 16, 0, 36, -12], motion: 'LIN', toolOn: true, zoneId: 'ZW1' },
    { phase: 0.44, label: 'Pauza chłodzenia', jointsDeg: [20, 18, 18, 0, 54, 0], motion: 'PTP', toolOn: false },
    { phase: 0.64, label: 'Punkt spawu 2', jointsDeg: [38, 44, 12, 0, 34, -22], motion: 'LIN', toolOn: true, zoneId: 'ZW1' },
    { phase: 0.80, label: 'Odjazd L', jointsDeg: [16, 16, 18, 0, 56, 0], motion: 'PTP', toolOn: false },
    { phase: 1.0, label: 'Dojazd przód L', jointsDeg: [28, 24, 16, 0, 50, -16], motion: 'PTP', toolOn: false },
  ],
  R2: [
    { phase: 0.0, label: 'Home tył L', jointsDeg: [-14, 18, 16, 0, 56, 0], motion: 'PTP', toolOn: false },
    { phase: 0.22, label: 'Punkt centralny L', jointsDeg: [-12, 42, 14, 0, 34, 12], motion: 'LIN', toolOn: true, zoneId: 'ZW2' },
    { phase: 0.40, label: 'Szew wzdłużny L', jointsDeg: [-2, 44, 14, 0, 32, 6], motion: 'LIN', toolOn: true, zoneId: 'ZW2' },
    { phase: 0.56, label: 'Odjazd tył L', jointsDeg: [-18, 18, 16, 0, 56, 0], motion: 'PTP', toolOn: false },
    { phase: 0.74, label: 'Punkt krawędzi L', jointsDeg: [-22, 40, 16, 0, 34, 16], motion: 'LIN', toolOn: true },
    { phase: 0.90, label: 'Chłodzenie L', jointsDeg: [-14, 18, 16, 0, 56, 0], motion: 'PTP', toolOn: false },
    { phase: 1.0, label: 'Home tył L', jointsDeg: [-14, 18, 16, 0, 56, 0], motion: 'PTP', toolOn: false },
  ],
  R3: [
    { phase: 0.0, label: 'Gotowość tył P', jointsDeg: [14, 18, 16, 0, 56, 0], motion: 'PTP', toolOn: false },
    { phase: 0.14, label: 'Punkt krawędzi P', jointsDeg: [22, 40, 16, 0, 34, -16], motion: 'LIN', toolOn: true },
    { phase: 0.34, label: 'Odjazd P', jointsDeg: [18, 18, 16, 0, 56, 0], motion: 'PTP', toolOn: false },
    { phase: 0.58, label: 'Punkt centralny P', jointsDeg: [12, 42, 14, 0, 34, -12], motion: 'LIN', toolOn: true, zoneId: 'ZW2' },
    { phase: 0.76, label: 'Szew wzdłużny P', jointsDeg: [2, 44, 14, 0, 32, -6], motion: 'LIN', toolOn: true, zoneId: 'ZW2' },
    { phase: 0.90, label: 'Odjazd P', jointsDeg: [14, 18, 16, 0, 56, 0], motion: 'PTP', toolOn: false },
    { phase: 1.0, label: 'Gotowość tył P', jointsDeg: [14, 18, 16, 0, 56, 0], motion: 'PTP', toolOn: false },
  ],
  R4: [
    { phase: 0.0, label: 'Gotowość przód P', jointsDeg: [-28, 22, 16, 0, 52, 16], motion: 'PTP', toolOn: false },
    { phase: 0.24, label: 'Punkt spawu P1', jointsDeg: [-34, 42, 14, 0, 34, 20], motion: 'LIN', toolOn: true },
    { phase: 0.42, label: 'Odjazd P1', jointsDeg: [-20, 18, 18, 0, 54, 0], motion: 'PTP', toolOn: false },
    { phase: 0.62, label: 'Punkt spawu P2', jointsDeg: [-24, 38, 16, 0, 36, 12], motion: 'LIN', toolOn: true },
    { phase: 0.78, label: 'Szew boczny P', jointsDeg: [-38, 44, 12, 0, 34, 22], motion: 'LIN', toolOn: true },
    { phase: 0.92, label: 'Odjazd końcowy P', jointsDeg: [-16, 16, 18, 0, 56, 0], motion: 'PTP', toolOn: false },
    { phase: 1.0, label: 'Gotowość przód P', jointsDeg: [-28, 22, 16, 0, 52, 16], motion: 'PTP', toolOn: false },
  ],
};

// ---------------------------------------------------------------------------
// SCENARIO 3: SWARM MIRROR / CHOREO (harmonic phase-shifted IK sweep)
// ---------------------------------------------------------------------------
function makeChoreoTrack(phaseShift: number, sign: 1 | -1): SwarmWaypoint[] {
  const steps = 6;
  const arr: SwarmWaypoint[] = [];
  for (let i = 0; i <= steps; i++) {
    const p = i / steps;
    const ang = (p + phaseShift) * Math.PI * 2;
    arr.push({
      phase: p,
      label: `Faza ${Math.round(p * 360)}°`,
      jointsDeg: [
        sign * Math.sin(ang) * 42,
        16 + Math.cos(ang) * 20,
        10 + Math.sin(ang * 2) * 16,
        sign * Math.sin(ang) * 24,
        52 - Math.cos(ang) * 18,
        sign * Math.cos(ang) * 45,
      ],
      motion: 'PTP',
      gripper: Math.sin(ang) > 0 ? 'open' : 'close',
      toolOn: false,
    });
  }
  return arr;
}

const choreoTracks: Record<SwarmRobotId, readonly SwarmWaypoint[]> = {
  R1: makeChoreoTrack(0.0, 1),
  R2: makeChoreoTrack(0.25, -1),
  R3: makeChoreoTrack(0.5, 1),
  R4: makeChoreoTrack(0.75, -1),
};

export const SWARM_SCENARIOS: readonly SwarmScenarioDefinition[] = [
  {
    id: 'pick-place-line',
    name: 'Pick & Place Line (Przenośnik + Stół)',
    shortName: 'Pick & Place Line',
    description:
      'Zsynchronizowana linia 4 robotów: R1 pobiera korpusy z taśmy na stół obrotowy (Z1), R2/R3 wykonują obróbkę ze strefowym interlockiem, R4 paletyzuje gotowe elementy (Z2).',
    cycleDurationSec: 9.5,
    showConveyor: true,
    showRotaryTable: true,
    showWeldFixture: false,
    showPalletOut: true,
    robots: cloneBases({ R1: 'gripper', R2: 'welder', R3: 'welder', R4: 'gripper' }),
    sharedZones: [
      { id: 'Z1', label: 'Z1 (Infeed/L)', centerMm: [-110, 10, 100], radiusMm: 265, participants: ['R1', 'R2'] },
      { id: 'Z2', label: 'Z2 (Outfeed/P)', centerMm: [110, 10, 100], radiusMm: 265, participants: ['R3', 'R4'] },
    ],
    tracks: pickPlaceTracks,
  },
  {
    id: 'dual-arm-welding',
    name: 'Dual-Arm Spot Welding (Spawanie ramy)',
    shortName: 'Dual-Arm Welding',
    description:
      'Cztery zsynchronizowane głowice spawalnicze obrabiają centralny korpus stalowy z efektami łuku i iskier oraz wzajemnym ryglowaniem stref centralnych ZW1/ZW2.',
    cycleDurationSec: 8.0,
    showConveyor: false,
    showRotaryTable: false,
    showWeldFixture: true,
    showPalletOut: false,
    robots: cloneBases({ R1: 'welder', R2: 'welder', R3: 'welder', R4: 'welder' }),
    sharedZones: [
      { id: 'ZW1', label: 'ZW1 (Przód)', centerMm: [-80, -40, 130], radiusMm: 240, participants: ['R1', 'R2'] },
      { id: 'ZW2', label: 'ZW2 (Centrum)', centerMm: [0, 50, 135], radiusMm: 255, participants: ['R2', 'R3'] },
    ],
    tracks: dualWeldTracks,
  },
  {
    id: 'swarm-choreo',
    name: 'Swarm Mirror / Choreo (Faza IK)',
    shortName: 'Swarm Choreo',
    description:
      'Harmoniczny, przesunięty fazowo ruch wszystkich 4 ramion 6-DOF do weryfikacji płynności kinematyki, synchronizacji osi i kontroli odległości między manipulatorami.',
    cycleDurationSec: 7.0,
    showConveyor: true,
    showRotaryTable: true,
    showWeldFixture: false,
    showPalletOut: true,
    robots: cloneBases({ R1: 'gripper', R2: 'gripper', R3: 'gripper', R4: 'gripper' }),
    sharedZones: [
      { id: 'ZC', label: 'ZC (Centrum)', centerMm: [0, 0, 220], radiusMm: 300, participants: ['R1', 'R2', 'R3', 'R4'] },
    ],
    tracks: choreoTracks,
  },
];

export function getSwarmScenario(id: SwarmScenarioId): SwarmScenarioDefinition {
  return SWARM_SCENARIOS.find((s) => s.id === id) ?? SWARM_SCENARIOS[0]!;
}
