import {
  HOME_JOINTS_DEG,
  HOME_JOINTS_RAD,
  TOOLS,
  computeForwardKinematics,
  generatePalletizingSteps,
  getContourTemplate,
  polylinesToRobotSteps,
} from '../kinematics';
import type { PresetProgram, ProgramStep } from '../types/program';

function getHomePose(toolOffsetZ: number) {
  const fk = computeForwardKinematics(HOME_JOINTS_RAD, toolOffsetZ);
  return {
    x: Number(fk.tcpPosition[0].toFixed(1)),
    y: Number(fk.tcpPosition[1].toFixed(1)),
    z: Number(fk.tcpPosition[2].toFixed(1)),
    roll: 180,
    pitch: 0,
    yaw: 0,
  };
}

// 1. Default: Conveyor Belt + Optical Sensor + 2x2 Palletizing
const palletStepsRaw = generatePalletizingSteps({
  pickPosition: [330, -170, 46],
  palletOrigin: [340, 140, 39],
  cols: 2,
  rows: 2,
  layers: 1,
  spacingX: 90,
  spacingY: 90,
  layerHeight: 50,
  approachHeight: 135,
  waitSensor: true,
  speedPtp: 105,
  speedLin: 60,
});
const palletSteps: ProgramStep[] = [
  { id: 'cp-home-start', type: 'PTP', label: 'Pozycja bazowa Home', pose: getHomePose(TOOLS.gripper.tcpOffsetZ), jointsDeg: [...HOME_JOINTS_DEG] as [number, number, number, number, number, number], speed: 95 },
  ...palletStepsRaw.map((s, idx) => ({ ...s, id: `cp-${idx + 1}`, zoneMm: s.type === 'PTP' ? 15 : 0 })),
  { id: 'cp-home-end', type: 'PTP', label: 'Powrót do Home', pose: getHomePose(TOOLS.gripper.tcpOffsetZ), jointsDeg: [...HOME_JOINTS_DEG] as [number, number, number, number, number, number], speed: 95 },
];

// 2. Steel Structure Welding
const weldHome = getHomePose(TOOLS.welder.tcpOffsetZ);
const weldSteps: ProgramStep[] = [
  { id: 'ws-1', type: 'PTP', label: 'Pozycja Home', pose: weldHome, jointsDeg: [...HOME_JOINTS_DEG] as [number, number, number, number, number, number], speed: 90 },
  { id: 'ws-2', type: 'PTP', label: 'Nad spoiną P1', pose: { x: 345, y: -125, z: 130, roll: 180, pitch: 0, yaw: 0 }, speed: 90, zoneMm: 10 },
  { id: 'ws-3', type: 'LIN', label: 'Dojazd palnika P1', pose: { x: 345, y: -125, z: 22, roll: 180, pitch: 0, yaw: 0 }, speed: 50 },
  { id: 'ws-4', type: 'TOOL', label: 'Zapłon łuku (ON)', toolOn: true },
  { id: 'ws-5', type: 'LIN', label: 'Spoina wzdłużna 1', pose: { x: 475, y: -125, z: 22, roll: 180, pitch: 0, yaw: 0 }, speed: 32 },
  { id: 'ws-6', type: 'LIN', label: 'Spoina poprzeczna', pose: { x: 475, y: 125, z: 22, roll: 180, pitch: 0, yaw: 0 }, speed: 32 },
  { id: 'ws-7', type: 'LIN', label: 'Spoina wzdłużna 2', pose: { x: 345, y: 125, z: 22, roll: 180, pitch: 0, yaw: 0 }, speed: 32 },
  { id: 'ws-8', type: 'LIN', label: 'Zamknięcie ramki', pose: { x: 345, y: -125, z: 22, roll: 180, pitch: 0, yaw: 0 }, speed: 32 },
  { id: 'ws-9', type: 'TOOL', label: 'Wyłączenie łuku (OFF)', toolOn: false },
  { id: 'ws-10', type: 'LIN', label: 'Odjazd pośredni', pose: { x: 345, y: -125, z: 120, roll: 180, pitch: 0, yaw: 0 }, speed: 60 },
  { id: 'ws-11', type: 'PTP', label: 'Nad żeberkiem środka', pose: { x: 410, y: -115, z: 120, roll: 180, pitch: 0, yaw: 0 }, speed: 90 },
  { id: 'ws-12', type: 'LIN', label: 'Dojazd na żeberko', pose: { x: 410, y: -115, z: 22, roll: 180, pitch: 0, yaw: 0 }, speed: 50 },
  { id: 'ws-13', type: 'TOOL', label: 'Zapłon łuku (ON)', toolOn: true },
  { id: 'ws-14', type: 'LIN', label: 'Spoina środkowa', pose: { x: 410, y: 115, z: 22, roll: 180, pitch: 0, yaw: 0 }, speed: 30 },
  { id: 'ws-15', type: 'TOOL', label: 'Wyłączenie łuku (OFF)', toolOn: false },
  { id: 'ws-16', type: 'LIN', label: 'Odjazd pionowy', pose: { x: 410, y: 115, z: 140, roll: 180, pitch: 0, yaw: 0 }, speed: 65 },
  { id: 'ws-17', type: 'PTP', label: 'Powrót do Home', pose: weldHome, jointsDeg: [...HOME_JOINTS_DEG] as [number, number, number, number, number, number], speed: 90 },
];

// 3. Laser Plotter / Contour Drawing
const plotterHome = getHomePose(TOOLS.plotter.tcpOffsetZ);
const bracketSteps = polylinesToRobotSteps(getContourTemplate('bracket'), {
  centerX: 410, centerY: 0, workZ: 8.5, safeZ: 90, sizeX: 165, sizeY: 220, speedLin: 48, speedPtp: 95,
});
const plotterSteps: ProgramStep[] = [
  { id: 'pl-home', type: 'PTP', label: 'Pozycja Home', pose: plotterHome, jointsDeg: [...HOME_JOINTS_DEG] as [number, number, number, number, number, number], speed: 90 },
  ...bracketSteps.map((s, i) => ({ ...s, id: `pl-${i + 1}` })),
  { id: 'pl-end', type: 'PTP', label: 'Powrót do Home', pose: plotterHome, jointsDeg: [...HOME_JOINTS_DEG] as [number, number, number, number, number, number], speed: 90 },
];

// 4. Vacuum Cup + Gate Avoidance
const vacHome = getHomePose(TOOLS.vacuum.tcpOffsetZ);
const vacuumSteps: ProgramStep[] = [
  { id: 'vg-1', type: 'PTP', label: 'Pozycja Home', pose: vacHome, jointsDeg: [...HOME_JOINTS_DEG] as [number, number, number, number, number, number], speed: 90 },
  { id: 'vg-2', type: 'GRIPPER', label: 'Próżnia OFF', gripper: 'open' },
  { id: 'vg-3', type: 'PTP', label: 'Nad płytą A', pose: { x: 380, y: -185, z: 160, roll: 180, pitch: 0, yaw: 0 }, speed: 95, zoneMm: 15 },
  { id: 'vg-4', type: 'LIN', label: 'Zjazd po płytę A', pose: { x: 380, y: -185, z: 19, roll: 180, pitch: 0, yaw: 0 }, speed: 50 },
  { id: 'vg-5', type: 'GRIPPER', label: 'Próżnia ON', gripper: 'close' },
  { id: 'vg-6', type: 'WAIT', label: 'Zasysanie płyty', waitMs: 250 },
  { id: 'vg-7', type: 'LIN', label: 'Wznios nad bramkę', pose: { x: 380, y: -185, z: 240, roll: 180, pitch: 0, yaw: 0 }, speed: 60, zoneMm: 20 },
  { id: 'vg-8', type: 'LIN', label: 'Przelot nad bramką', pose: { x: 380, y: 185, z: 240, roll: 180, pitch: 0, yaw: 0 }, speed: 65, zoneMm: 20 },
  { id: 'vg-9', type: 'LIN', label: 'Odkładanie płyty A', pose: { x: 380, y: 185, z: 19, roll: 180, pitch: 0, yaw: 0 }, speed: 45 },
  { id: 'vg-10', type: 'GRIPPER', label: 'Próżnia OFF', gripper: 'open' },
  { id: 'vg-11', type: 'WAIT', label: 'Odpowietrzenie', waitMs: 200 },
  { id: 'vg-12', type: 'LIN', label: 'Wznios znad A', pose: { x: 380, y: 185, z: 240, roll: 180, pitch: 0, yaw: 0 }, speed: 65 },
  { id: 'vg-13', type: 'PTP', label: 'Powrót nad płytę B', pose: { x: 485, y: -165, z: 240, roll: 180, pitch: 0, yaw: 0 }, speed: 95 },
  { id: 'vg-14', type: 'LIN', label: 'Zjazd po płytę B', pose: { x: 485, y: -165, z: 19, roll: 180, pitch: 0, yaw: 0 }, speed: 50 },
  { id: 'vg-15', type: 'GRIPPER', label: 'Próżnia ON', gripper: 'close' },
  { id: 'vg-16', type: 'WAIT', label: 'Zasysanie płyty', waitMs: 250 },
  { id: 'vg-17', type: 'LIN', label: 'Wznios po B', pose: { x: 485, y: -165, z: 240, roll: 180, pitch: 0, yaw: 0 }, speed: 60, zoneMm: 20 },
  { id: 'vg-18', type: 'PTP', label: 'Nad strefą B (+Y)', pose: { x: 485, y: 165, z: 240, roll: 180, pitch: 0, yaw: 0 }, speed: 90 },
  { id: 'vg-19', type: 'LIN', label: 'Odkładanie płyty B', pose: { x: 485, y: 165, z: 19, roll: 180, pitch: 0, yaw: 0 }, speed: 45 },
  { id: 'vg-20', type: 'GRIPPER', label: 'Próżnia OFF', gripper: 'open' },
  { id: 'vg-21', type: 'LIN', label: 'Odjazd znad B', pose: { x: 485, y: 165, z: 230, roll: 180, pitch: 0, yaw: 0 }, speed: 65 },
  { id: 'vg-22', type: 'PTP', label: 'Powrót do Home', pose: vacHome, jointsDeg: [...HOME_JOINTS_DEG] as [number, number, number, number, number, number], speed: 90 },
];

// 5. Collision & Singularity Diagnostics
const diagHome = getHomePose(TOOLS.gripper.tcpOffsetZ);
const diagSteps: ProgramStep[] = [
  { id: 'ds-1', type: 'PTP', label: 'Pozycja bazowa Home', pose: diagHome, jointsDeg: [...HOME_JOINTS_DEG] as [number, number, number, number, number, number], speed: 85 },
  { id: 'ds-2', type: 'PTP', label: 'Osobliwość nadgarstka (J5=0°)', jointsDeg: [0, 20, 25, 0, 0, 0], speed: 55 },
  { id: 'ds-3', type: 'WAIT', label: 'Podgląd alertu osobliwości', waitMs: 700 },
  { id: 'ds-4', type: 'PTP', label: 'Wyjście z osobliwości', pose: { x: 380, y: -170, z: 115, roll: 180, pitch: 0, yaw: 0 }, speed: 70 },
  { id: 'ds-5', type: 'LIN', label: 'Przejazd testowy (kolizja)', pose: { x: 380, y: 170, z: 115, roll: 180, pitch: 0, yaw: 0 }, speed: 35 },
  { id: 'ds-6', type: 'LIN', label: 'Wznios bezpieczny', pose: { x: 380, y: 170, z: 265, roll: 180, pitch: 0, yaw: 0 }, speed: 65 },
  { id: 'ds-7', type: 'PTP', label: 'Powrót do Home', pose: diagHome, jointsDeg: [...HOME_JOINTS_DEG] as [number, number, number, number, number, number], speed: 85 },
];

// 6. 7-Axis Cell: Linear Rail (E1) + Conveyor (DO0 / DI0) + Rotary Positioner (E2)
const railHome = getHomePose(TOOLS.gripper.tcpOffsetZ);
const cell7Steps: ProgramStep[] = [
  { id: 'r7-1', type: 'SET_DO', label: 'Start taśmy (DO0=1)', ioIndex: 0, ioValue: 1 },
  { id: 'r7-2', type: 'PTP', label: 'Home nad taśmą (E1=0)', pose: railHome, e1Mm: 0, e2Deg: 0, speed: 95, zoneMm: 15 },
  { id: 'r7-3', type: 'WAIT_DI', label: 'Czekaj na czujnik DI0', ioIndex: 0, ioValue: 1 },
  { id: 'r7-4', type: 'PTP', label: 'Nad taśmą (E1=0)', pose: { x: 330, y: -170, z: 175, roll: 180, pitch: 0, yaw: 0 }, e1Mm: 0, e2Deg: 0, speed: 95, zoneMm: 20 },
  { id: 'r7-5', type: 'LIN', label: 'Zjazd po detal', pose: { x: 330, y: -170, z: 46, roll: 180, pitch: 0, yaw: 0 }, e1Mm: 0, e2Deg: 0, speed: 55 },
  { id: 'r7-6', type: 'GRIPPER', label: 'Chwyć detal', gripper: 'close' },
  { id: 'r7-7', type: 'WAIT', label: 'Stabilizacja', waitMs: 220 },
  { id: 'r7-8', type: 'LIN', label: 'Uniesienie z taśmy', pose: { x: 330, y: -170, z: 210, roll: 180, pitch: 0, yaw: 0 }, e1Mm: 0, e2Deg: 0, speed: 70, zoneMm: 20 },
  { id: 'r7-9', type: 'PTP', label: 'Przejazd szyną (E1=580)', pose: { x: 380, y: 580, z: 220, roll: 180, pitch: 0, yaw: 0 }, e1Mm: 580, e2Deg: 0, speed: 95, zoneMm: 25 },
  { id: 'r7-10', type: 'LIN', label: 'Odkładanie na E2', pose: { x: 380, y: 580, z: 64, roll: 180, pitch: 0, yaw: 0 }, e1Mm: 580, e2Deg: 0, speed: 50 },
  { id: 'r7-11', type: 'GRIPPER', label: 'Zwolnij detal', gripper: 'open' },
  { id: 'r7-12', type: 'LIN', label: 'Odjazd znad E2', pose: { x: 380, y: 580, z: 220, roll: 180, pitch: 0, yaw: 0 }, e1Mm: 580, e2Deg: 0, speed: 70 },
  { id: 'r7-13', type: 'PTP', label: 'Obrót pozycjonera E2=180°', pose: { x: 380, y: 580, z: 220, roll: 180, pitch: 0, yaw: 0 }, e1Mm: 580, e2Deg: 180, speed: 65 },
  { id: 'r7-14', type: 'WAIT', label: 'Prezentacja detalu', waitMs: 400 },
  { id: 'r7-15', type: 'PTP', label: 'Powrót szyną (E1=0)', pose: railHome, e1Mm: 0, e2Deg: 0, speed: 95 },
];

// 7. RRT-Connect & Circular Arc (CIRC) Showcase
const rrtCircSteps: ProgramStep[] = [
  { id: 'rc-1', type: 'PTP', label: 'Start lewa strona ściany', pose: { x: 385, y: -175, z: 120, roll: 180, pitch: 0, yaw: 0 }, speed: 80, zoneMm: 0 },
  { id: 'rc-2', type: 'PTP', label: 'Cel prawa strona (zaplanuj RRT)', pose: { x: 385, y: 175, z: 120, roll: 180, pitch: 0, yaw: 0 }, speed: 75, zoneMm: 10 },
  { id: 'rc-3', type: 'LIN', label: 'Wznios nad łuk CIRC', pose: { x: 385, y: 175, z: 255, roll: 180, pitch: 0, yaw: 0 }, speed: 70, zoneMm: 15 },
  {
    id: 'rc-4',
    type: 'CIRC',
    label: 'Łuk 3D nad ścianą (CIRC)',
    viaPose: { x: 465, y: 0, z: 335, roll: 180, pitch: 0, yaw: 0 },
    pose: { x: 385, y: -175, z: 255, roll: 180, pitch: 0, yaw: 0 },
    speed: 60,
    zoneMm: 15,
  },
  { id: 'rc-5', type: 'LIN', label: 'Zejście do startu', pose: { x: 385, y: -175, z: 120, roll: 180, pitch: 0, yaw: 0 }, speed: 60 },
];

export const PRESET_PROGRAMS: readonly PresetProgram[] = [
  {
    id: 'conveyor-palletizing',
    name: 'Linia z taśmociągiem i paletyzacją',
    description: 'Taśmociąg podaje detale pod czujnik laserowy DI0. Robot czeka (WAIT_SENSOR) i układa elementy w siatce 2×2.',
    defaultTool: 'gripper',
    showConveyor: true, showPallet: true, showWeldingPlate: false, showPlotterSheet: false, showObstacles: false,
    conveyorSpawnRemaining: 3,
    workpieces: [
      { id: 'conv-wp-1', name: 'Kostka #1', shape: 'cube', size: [50, 50, 50], position: [330, -280, 43], color: '#D97706', onConveyor: true, massKg: 0.8 },
      { id: 'table-cyl-1', name: 'Tuleja wzorcowa', shape: 'cylinder', size: [44, 44, 52], position: [235, 190, 26], color: '#475569', massKg: 1.2 },
    ],
    obstacles: [
      { id: 'obs-barrier-1', name: 'Ściana działowa', kind: 'wall', min: [345, -45, 0], max: [415, 45, 165], enabled: true },
    ],
    steps: palletSteps,
  },
  {
    id: 'welding-steel',
    name: 'Spawanie konstrukcji stalowej',
    description: 'Palnik spawalniczy prowadzi ciągłe spoiny LIN po stalowym profilu z iskrami i trwałym metalicznym wałkiem.',
    defaultTool: 'welder',
    showConveyor: false, showPallet: false, showWeldingPlate: true, showPlotterSheet: false, showObstacles: false,
    workpieces: [],
    obstacles: [],
    steps: weldSteps,
  },
  {
    id: 'plotter-contour',
    name: 'Plotter laserowy / Rysowanie konturu',
    description: 'Głowica kreśli wzór kątownika na płycie roboczej z możliwością wgrania własnego pliku SVG.',
    defaultTool: 'plotter',
    showConveyor: false, showPallet: false, showWeldingPlate: false, showPlotterSheet: true, showObstacles: false,
    workpieces: [],
    obstacles: [],
    steps: plotterSteps,
  },
  {
    id: 'vacuum-gate',
    name: 'Przyssawka próżniowa + omijanie bramki',
    description: 'Przenoszenie płaskich płyt aluminiowych przyssawką próżniową nad bramką kolizyjną.',
    defaultTool: 'vacuum',
    showConveyor: false, showPallet: false, showWeldingPlate: false, showPlotterSheet: false, showObstacles: true,
    workpieces: [
      { id: 'plate-a', name: 'Płyta A', shape: 'plate', size: [86, 86, 18], position: [380, -185, 9], color: '#64748B', massKg: 1.1 },
      { id: 'plate-b', name: 'Płyta B', shape: 'plate', size: [86, 86, 18], position: [485, -165, 9], color: '#0F766E', massKg: 1.1 },
    ],
    obstacles: [
      { id: 'obs-gate-l', name: 'Słupek bramki L', kind: 'post', min: [295, -18, 0], max: [325, 18, 165], enabled: true },
      { id: 'obs-gate-r', name: 'Słupek bramki P', kind: 'post', min: [435, -18, 0], max: [465, 18, 165], enabled: true },
      { id: 'obs-gate-top', name: 'Belka bramki', kind: 'gate', min: [295, -18, 130], max: [465, 18, 165], enabled: true },
    ],
    steps: vacuumSteps,
  },
  {
    id: 'diagnostics-singularity',
    name: 'Diagnostyka kolizji i osobliwości',
    description: 'Przechodzi przez osobliwość nadgarstka (J5 = 0°) oraz testuje kolizję narzędzia ze ścianą działową.',
    defaultTool: 'gripper',
    showConveyor: false, showPallet: false, showWeldingPlate: false, showPlotterSheet: false, showObstacles: true,
    workpieces: [
      { id: 'diag-cube', name: 'Detal kontrolny', shape: 'cube', size: [50, 50, 50], position: [380, -170, 25], color: '#D97706', massKg: 0.8 },
    ],
    obstacles: [
      { id: 'obs-wall-diag', name: 'Przeszkoda testowa', kind: 'wall', min: [345, -45, 0], max: [415, 45, 165], enabled: true },
    ],
    steps: diagSteps,
  },
  {
    id: 'cell-7axis-rail',
    name: 'Cela 7-osiowa (Szyna liniowa + E2 + I/O)',
    description: 'Robot przejeżdża po 7. osi E1 między taśmociągiem (DI0/DO0) a stołem obrotowym E2 z wygładzaniem Zone.',
    defaultTool: 'gripper',
    showConveyor: true, showPallet: false, showWeldingPlate: false, showPlotterSheet: false, showObstacles: false,
    showLinearRail: true, showPositioner: true,
    conveyorSpawnRemaining: 2,
    workpieces: [
      { id: 'rail-wp-1', name: 'Kostka #1', shape: 'cube', size: [50, 50, 50], position: [330, -280, 43], color: '#D97706', onConveyor: true, massKg: 1.4 },
    ],
    obstacles: [],
    steps: cell7Steps,
  },
  {
    id: 'rrt-circ-demo',
    name: 'Pokaz RRT i ruchu po łuku (CIRC)',
    description: 'Kliknij „Zaplanuj RRT” między krokami 01→02 wokół wysokiej ściany działowej oraz uruchom łuk 3D CIRC.',
    defaultTool: 'gripper',
    showConveyor: false, showPallet: false, showWeldingPlate: false, showPlotterSheet: false, showObstacles: true,
    workpieces: [
      { id: 'rrt-wp-1', name: 'Detal bazowy', shape: 'cylinder', size: [54, 54, 48], position: [435, 0, 24], color: '#0F766E', massKg: 1.2 },
    ],
    obstacles: [
      { id: 'obs-tall-wall', name: 'Wysoka ściana', kind: 'wall', min: [350, -35, 0], max: [418, 35, 225], enabled: true },
    ],
    steps: rrtCircSteps,
  },
];

export function getPresetById(id: string): PresetProgram {
  return PRESET_PROGRAMS.find((p) => p.id === id) ?? PRESET_PROGRAMS[0]!;
}
