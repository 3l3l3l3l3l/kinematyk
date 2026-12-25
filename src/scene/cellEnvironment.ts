import * as THREE from 'three';
import type { ConveyorState, SceneOverlaySettings } from '../types/program';
import type { LightingPreset } from './lightingEnv';
import { MM } from './robotMesh';
import {
  createBrushedMetalMaps,
  createContactShadowTexture,
  createConveyorBeltMaps,
  createEpoxyFloorMaps,
  createHazardStripeTexture,
  createHotRolledSteelMaps,
  createTablePlateMaps,
  createWarningTriangleDecal,
} from './textures';

export interface CellEnvironmentRig {
  root: THREE.Group;
  update: (
    overlays: SceneOverlaySettings,
    conveyor: ConveyorState,
    dtSec: number,
    lighting: LightingPreset,
  ) => void;
  dispose: () => void;
}

const FLOOR_Z = -420 * MM;

export function createCellEnvironment(): CellEnvironmentRig {
  const root = new THREE.Group();

  const tableMaps = createTablePlateMaps();
  const beltMaps = createConveyorBeltMaps();
  const brushedMaps = createBrushedMetalMaps();
  const steelMaps = createHotRolledSteelMaps();
  const lightFloorMaps = createEpoxyFloorMaps(false);
  const darkFloorMaps = createEpoxyFloorMaps(true);
  const hazardTex = createHazardStripeTexture();
  const warnTex = createWarningTriangleDecal();
  const aoTex = createContactShadowTexture();

  const floorMat = new THREE.MeshStandardMaterial({
    map: lightFloorMaps.map,
    roughnessMap: lightFloorMaps.roughnessMap,
    roughness: 0.9,
    metalness: 0.08,
  });

  const aluProfileMat = new THREE.MeshStandardMaterial({
    color: 0xc2cbd6,
    metalness: 0.84,
    roughness: 1.0,
    roughnessMap: brushedMaps.roughnessMap,
    bumpMap: brushedMaps.bumpMap,
    bumpScale: 0.0006,
  });
  const slotGrooveMat = new THREE.MeshStandardMaterial({ color: 0x1e2530, metalness: 0.4, roughness: 0.65 });

  const tablePlateMat = new THREE.MeshStandardMaterial({
    map: tableMaps.map,
    bumpMap: tableMaps.bumpMap,
    bumpScale: 0.0022,
    roughnessMap: tableMaps.roughnessMap,
    roughness: 1.0,
    metalness: 0.42,
  });

  const darkSteelMat = new THREE.MeshStandardMaterial({
    color: 0x1e2530,
    metalness: 0.72,
    roughness: 0.38,
    bumpMap: brushedMaps.bumpMap,
    bumpScale: 0.0003,
  });

  const chromeRollerMat = new THREE.MeshStandardMaterial({
    color: 0xe2e8f0,
    metalness: 0.94,
    roughness: 0.16,
  });

  const hotSteelMat = new THREE.MeshStandardMaterial({
    map: steelMaps.map,
    roughnessMap: steelMaps.roughnessMap,
    roughness: 1.0,
    metalness: 0.78,
  });

  const safetyYellowMat = new THREE.MeshPhysicalMaterial({
    color: 0xdca510,
    metalness: 0.1,
    roughness: 0.44,
    clearcoat: 0.25,
  });

  const mkContactAO = (w: number, d: number, x: number, y: number, z: number, opacity = 0.55) => {
    const ao = new THREE.Mesh(
      new THREE.PlaneGeometry(w, d),
      new THREE.MeshBasicMaterial({ map: aoTex, transparent: true, depthWrite: false, opacity }),
    );
    ao.position.set(x, y, z + 0.0008);
    return ao;
  };

  // --- 1. SEAMLESS 28x28m FACTORY EPOXY FLOOR ---
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(28, 28), floorMat);
  floor.position.z = FLOOR_Z;
  floor.receiveShadow = true;
  root.add(floor);

  // Weathered matte yellow-black BHP hazard zone perimeter
  const hazardMat = new THREE.MeshStandardMaterial({
    map: hazardTex,
    roughness: 0.78,
    metalness: 0.04,
  });
  const hzW = 2.04, hzD = 1.76, hzCenterX = 0.24, hzThick = 0.068;
  const mkHazard = (w: number, d: number, x: number, y: number, rotZ = 0) => {
    const bar = new THREE.Mesh(new THREE.PlaneGeometry(w, d), hazardMat);
    bar.position.set(x, y, FLOOR_Z + 0.0014);
    bar.rotation.z = rotZ;
    bar.receiveShadow = true;
    return bar;
  };
  root.add(
    mkHazard(hzW, hzThick, hzCenterX, hzD / 2),
    mkHazard(hzW, hzThick, hzCenterX, -hzD / 2),
    mkHazard(hzD, hzThick, hzCenterX - hzW / 2, 0, Math.PI / 2),
    mkHazard(hzD, hzThick, hzCenterX + hzW / 2, 0, Math.PI / 2),
  );

  // --- 2. T-SLOT 40x40 EXTRUSION WORKBENCH (Top Z = 0) ---
  const tableGroup = new THREE.Group();
  const tW = 1360 * MM, tD = 1140 * MM, tThick = 28 * MM, tCenterX = 240 * MM;

  const topPlate = new THREE.Mesh(new THREE.BoxGeometry(tW, tD, tThick), tablePlateMat);
  topPlate.position.set(tCenterX, 0, -tThick / 2);
  topPlate.receiveShadow = true;
  topPlate.castShadow = true;
  tableGroup.add(topPlate);

  // Steel beveled edge trim around plate
  const trimXGeo = new THREE.BoxGeometry(tW + 6 * MM, 4 * MM, tThick);
  const trimYGeo = new THREE.BoxGeometry(4 * MM, tD + 6 * MM, tThick);
  for (const sy of [-1, 1]) {
    const tr = new THREE.Mesh(trimXGeo, darkSteelMat);
    tr.position.set(tCenterX, sy * (tD / 2 + 2 * MM), -tThick / 2);
    tableGroup.add(tr);
  }
  for (const sx of [-1, 1]) {
    const tr = new THREE.Mesh(trimYGeo, darkSteelMat);
    tr.position.set(tCenterX + sx * (tW / 2 + 2 * MM), 0, -tThick / 2);
    tableGroup.add(tr);
  }

  // Extruded legs with T-slot dark recessed grooves + gusset brackets + rubber leveling feet
  const legH = Math.abs(FLOOR_Z) - tThick - 14 * MM;
  const legGeo = new THREE.BoxGeometry(46 * MM, 46 * MM, legH);
  const slotVGeo = new THREE.BoxGeometry(8 * MM, 48 * MM, legH - 12 * MM);
  const slotHGeo = new THREE.BoxGeometry(48 * MM, 8 * MM, legH - 12 * MM);
  const footGeo = new THREE.CylinderGeometry(30 * MM, 36 * MM, 14 * MM, 18);
  footGeo.rotateX(Math.PI / 2);
  const legX = [tCenterX - tW / 2 + 52 * MM, tCenterX + tW / 2 - 52 * MM];
  const legY = [-tD / 2 + 52 * MM, tD / 2 - 52 * MM];

  for (const lx of legX) {
    for (const ly of legY) {
      const leg = new THREE.Mesh(legGeo, aluProfileMat);
      leg.position.set(lx, ly, -tThick - legH / 2);
      leg.castShadow = true;
      leg.receiveShadow = true;
      tableGroup.add(leg);

      // T-slot dark recess strips on outer faces
      const sv = new THREE.Mesh(slotVGeo, slotGrooveMat);
      sv.position.copy(leg.position);
      const sh = new THREE.Mesh(slotHGeo, slotGrooveMat);
      sh.position.copy(leg.position);
      tableGroup.add(sv, sh);

      const foot = new THREE.Mesh(footGeo, darkSteelMat);
      foot.position.set(lx, ly, FLOOR_Z + 7 * MM);
      tableGroup.add(foot);
      tableGroup.add(mkContactAO(0.18, 0.18, lx, ly, FLOOR_Z, 0.65));
    }
  }

  // Horizontal extrusion rails with T-slot grooves
  const railXGeo = new THREE.BoxGeometry(tW - 104 * MM, 40 * MM, 40 * MM);
  const railYGeo = new THREE.BoxGeometry(40 * MM, tD - 104 * MM, 40 * MM);
  const slotXGeo = new THREE.BoxGeometry(tW - 110 * MM, 42 * MM, 7 * MM);
  const slotYGeo = new THREE.BoxGeometry(42 * MM, tD - 110 * MM, 7 * MM);
  for (const rz of [-tThick - 24 * MM, FLOOR_Z + 96 * MM]) {
    for (const ly of legY) {
      const r = new THREE.Mesh(railXGeo, aluProfileMat); r.position.set(tCenterX, ly, rz);
      const s = new THREE.Mesh(slotXGeo, slotGrooveMat); s.position.copy(r.position);
      tableGroup.add(r, s);
    }
    for (const lx of legX) {
      const r = new THREE.Mesh(railYGeo, aluProfileMat); r.position.set(lx, 0, rz);
      const s = new THREE.Mesh(slotYGeo, slotGrooveMat); s.position.copy(r.position);
      tableGroup.add(r, s);
    }
  }
  // Soft large AO shadow under workbench
  tableGroup.add(mkContactAO(1.72, 1.48, tCenterX, 0, FLOOR_Z, 0.42));
  root.add(tableGroup);

  // Crisp subtle tabletop coordinate grid overlay
  const gridMinor = new THREE.GridHelper(1.1, 11, 0x94a3b8, 0xb8c4d0);
  gridMinor.rotation.x = Math.PI / 2;
  gridMinor.position.set(tCenterX, 0, 0.0005);
  (gridMinor.material as THREE.LineBasicMaterial).transparent = true;
  (gridMinor.material as THREE.LineBasicMaterial).opacity = 0.28;
  root.add(gridMinor);

  const gridMajor = new THREE.GridHelper(1.0, 2, 0x64748b, 0x64748b);
  gridMajor.rotation.x = Math.PI / 2;
  gridMajor.position.set(tCenterX, 0, 0.0007);
  (gridMajor.material as THREE.LineBasicMaterial).transparent = true;
  (gridMajor.material as THREE.LineBasicMaterial).opacity = 0.35;
  root.add(gridMajor);

  // --- 3. INDUSTRIAL CONTROL CABINET (Floor-mounted left-rear of cell) ---
  const cabGroup = new THREE.Group();
  cabGroup.position.set(-590 * MM, -150 * MM, 0);
  const cabW = 300 * MM, cabD = 380 * MM, cabH = 620 * MM;
  const cabBody = new THREE.Mesh(new THREE.BoxGeometry(cabW, cabD, cabH), aluProfileMat);
  cabBody.position.z = FLOOR_Z + cabH / 2 + 12 * MM;
  cabBody.castShadow = true;
  cabBody.receiveShadow = true;
  cabGroup.add(cabBody);
  cabGroup.add(mkContactAO(0.52, 0.58, 0, 0, FLOOR_Z, 0.62));

  // Louvered vent grilles
  for (let v = 0; v < 5; v++) {
    const louver = new THREE.Mesh(new THREE.BoxGeometry(6 * MM, 110 * MM, 10 * MM), slotGrooveMat);
    louver.position.set(cabW / 2 + 2 * MM, 0, FLOOR_Z + 120 * MM + v * 22 * MM);
    cabGroup.add(louver);
  }
  // Red-yellow rotary main disconnect switch
  const swPlate = new THREE.Mesh(new THREE.BoxGeometry(8 * MM, 54 * MM, 54 * MM), safetyYellowMat);
  swPlate.position.set(cabW / 2 + 4 * MM, -70 * MM, FLOOR_Z + cabH - 110 * MM);
  const swHandle = new THREE.Mesh(new THREE.BoxGeometry(16 * MM, 36 * MM, 12 * MM), new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.35 }));
  swHandle.position.set(cabW / 2 + 12 * MM, -70 * MM, FLOOR_Z + cabH - 110 * MM);
  swHandle.rotation.x = 0.45;
  cabGroup.add(swPlate, swHandle);

  const cabWarn = new THREE.Mesh(
    new THREE.PlaneGeometry(54 * MM, 54 * MM),
    new THREE.MeshBasicMaterial({ map: warnTex, transparent: true }),
  );
  cabWarn.position.set(cabW / 2 + 3 * MM, 68 * MM, FLOOR_Z + cabH - 120 * MM);
  cabWarn.rotation.set(Math.PI / 2, Math.PI / 2, 0);
  cabGroup.add(cabWarn);

  // Curved power conduit cable snaking from cabinet to robot base
  const conduitCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(cabW / 2, 80 * MM, FLOOR_Z + 140 * MM),
    new THREE.Vector3(340 * MM, 110 * MM, FLOOR_Z + 60 * MM),
    new THREE.Vector3(540 * MM, 150 * MM, -140 * MM),
    new THREE.Vector3(590 * MM, 150 * MM, 20 * MM),
  ]);
  const conduit = new THREE.Mesh(
    new THREE.TubeGeometry(conduitCurve, 22, 13 * MM, 10, false),
    slotGrooveMat,
  );
  conduit.castShadow = true;
  cabGroup.add(conduit);
  root.add(cabGroup);

  // --- 4. OPTIONAL SAFETY CAGE & LIGHT CURTAINS ---
  const cageGroup = new THREE.Group();
  const cageH = 1.24;
  const cageX0 = hzCenterX - 0.88, cageX1 = hzCenterX + 0.88;
  const cageY0 = -0.76, cageY1 = 0.76;
  const postGeo = new THREE.BoxGeometry(0.032, 0.032, cageH);
  for (const [cx, cy] of [[cageX0, cageY0], [cageX1, cageY0], [cageX1, cageY1], [cageX0, cageY1]] as Array<[number, number]>) {
    const post = new THREE.Mesh(postGeo, darkSteelMat);
    post.position.set(cx, cy, FLOOR_Z + cageH / 2);
    post.castShadow = true;
    cageGroup.add(post);
  }
  const panelMat = new THREE.MeshPhysicalMaterial({
    color: 0xdbeafe, transparent: true, opacity: 0.14, roughness: 0.16, side: THREE.DoubleSide, depthWrite: false,
  });
  const addFence = (w: number, h: number, x: number, y: number, rotZ: number) => {
    const panel = new THREE.Mesh(new THREE.PlaneGeometry(w, h), panelMat);
    panel.position.set(x, y, FLOOR_Z + cageH / 2 + 0.03);
    panel.rotation.x = Math.PI / 2;
    panel.rotation.y = rotZ;
    panel.add(new THREE.LineSegments(new THREE.EdgesGeometry(panel.geometry), new THREE.LineBasicMaterial({ color: 0x475569, transparent: true, opacity: 0.55 })));
    cageGroup.add(panel);
  };
  addFence(cageX1 - cageX0, cageH - 0.08, (cageX0 + cageX1) / 2, cageY0, 0);
  addFence(cageX1 - cageX0, cageH - 0.08, (cageX0 + cageX1) / 2, cageY1, 0);
  addFence(cageY1 - cageY0, cageH - 0.08, cageX0, 0, Math.PI / 2);

  // Yellow safety light curtains with dark recessed optical strip
  for (const cy of [cageY0 + 0.08, cageY1 - 0.08]) {
    const pillar = new THREE.Mesh(new THREE.BoxGeometry(0.034, 0.034, 1.04), safetyYellowMat);
    pillar.position.set(cageX1, cy, FLOOR_Z + 0.54);
    const optic = new THREE.Mesh(new THREE.BoxGeometry(0.036, 0.014, 0.96), slotGrooveMat);
    optic.position.set(cageX1, cy + (cy < 0 ? 0.012 : -0.012), FLOOR_Z + 0.54);
    cageGroup.add(pillar, optic);
  }
  const curtainBeamMat = new THREE.LineBasicMaterial({ color: 0xef4444, transparent: true, opacity: 0.35 });
  for (let b = 0; b < 6; b++) {
    const bz = FLOOR_Z + 0.16 + b * 0.16;
    cageGroup.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(cageX1, cageY0 + 0.09, bz),
      new THREE.Vector3(cageX1, cageY1 - 0.09, bz),
    ]), curtainBeamMat));
  }
  cageGroup.visible = false;
  root.add(cageGroup);

  // --- 5. INTERACTIVE CONVEYOR BELT + LASER DOT SENSOR ---
  const conveyorGroup = new THREE.Group();
  const cX = 330 * MM, cLen = 400 * MM, cCenterY = -340 * MM, cW = 120 * MM, cTopZ = 18 * MM;

  const beltMat = new THREE.MeshStandardMaterial({
    map: beltMaps.map,
    bumpMap: beltMaps.bumpMap,
    bumpScale: 0.0028,
    roughness: 0.86,
    metalness: 0.04,
  });
  const beltMesh = new THREE.Mesh(new THREE.BoxGeometry(cW, cLen, 10 * MM), beltMat);
  beltMesh.position.set(cX, cCenterY, cTopZ - 5 * MM);
  beltMesh.receiveShadow = true;
  beltMesh.castShadow = true;
  conveyorGroup.add(beltMesh);
  conveyorGroup.add(mkContactAO(0.22, 0.5, cX, cCenterY, 0, 0.5));

  for (const sx of [-1, 1]) {
    const side = new THREE.Mesh(new THREE.BoxGeometry(14 * MM, cLen + 20 * MM, 28 * MM), aluProfileMat);
    side.position.set(cX + sx * (cW / 2 + 8 * MM), cCenterY, 14 * MM);
    side.castShadow = true;
    conveyorGroup.add(side);
  }
  const rollerGeo = new THREE.CylinderGeometry(12 * MM, 12 * MM, cW + 8 * MM, 20);
  rollerGeo.rotateZ(Math.PI / 2);
  const rollerFront = new THREE.Mesh(rollerGeo, chromeRollerMat);
  rollerFront.position.set(cX, cCenterY + cLen / 2, 10 * MM);
  const rollerRear = new THREE.Mesh(rollerGeo, chromeRollerMat);
  rollerRear.position.set(cX, cCenterY - cLen / 2, 10 * MM);
  conveyorGroup.add(rollerFront, rollerRear);

  const driveBox = new THREE.Mesh(new THREE.BoxGeometry(44 * MM, 58 * MM, 38 * MM), darkSteelMat);
  driveBox.position.set(cX - cW / 2 - 36 * MM, cCenterY - cLen / 2 + 40 * MM, 19 * MM);
  driveBox.castShadow = true;
  conveyorGroup.add(driveBox);

  const sensorY = -170 * MM;
  const sensorLedMat = new THREE.MeshStandardMaterial({
    color: 0xef4444, emissive: 0xef4444, emissiveIntensity: 2.2, toneMapped: false,
  });
  const sensorBeamMat = new THREE.LineBasicMaterial({ color: 0xef4444, transparent: true, opacity: 0.72 });
  for (const sx of [-1, 1]) {
    const br = new THREE.Mesh(new THREE.BoxGeometry(16 * MM, 18 * MM, 64 * MM), darkSteelMat);
    br.position.set(cX + sx * (cW / 2 + 22 * MM), sensorY, 32 * MM);
    br.castShadow = true;
    conveyorGroup.add(br);
  }
  const sensorLed = new THREE.Mesh(new THREE.SphereGeometry(5 * MM, 12, 12), sensorLedMat);
  sensorLed.position.set(cX + cW / 2 + 22 * MM, sensorY, 68 * MM);
  const laserDot = new THREE.Mesh(new THREE.SphereGeometry(4 * MM, 10, 10), sensorLedMat);
  laserDot.position.set(cX - 25 * MM, sensorY, 44 * MM);
  const sensorBeam = new THREE.Line(
    new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(cX - cW / 2 - 14 * MM, sensorY, 44 * MM),
      new THREE.Vector3(cX + cW / 2 + 14 * MM, sensorY, 44 * MM),
    ]),
    sensorBeamMat,
  );
  const stopBar = new THREE.Mesh(new THREE.BoxGeometry(cW + 18 * MM, 10 * MM, 16 * MM), safetyYellowMat);
  stopBar.position.set(cX, sensorY + 34 * MM, 26 * MM);
  conveyorGroup.add(sensorLed, laserDot, sensorBeam, stopBar);
  root.add(conveyorGroup);

  // --- 6. PALLET 2x2 ---
  const palletGroup = new THREE.Group();
  const palletBase = new THREE.Mesh(new THREE.BoxGeometry(228 * MM, 228 * MM, 12 * MM), aluProfileMat);
  palletBase.position.set(385 * MM, 185 * MM, 6 * MM);
  palletBase.receiveShadow = true;
  palletBase.castShadow = true;
  palletGroup.add(palletBase);
  palletGroup.add(mkContactAO(0.32, 0.32, 385 * MM, 185 * MM, 0, 0.5));
  const slotMat = new THREE.LineBasicMaterial({ color: 0x2563eb, transparent: true, opacity: 0.85 });
  for (const px of [340, 430]) {
    for (const py of [140, 230]) {
      const h = 30 * MM;
      palletGroup.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints([
        new THREE.Vector3(px * MM - h, py * MM - h, 12.6 * MM),
        new THREE.Vector3(px * MM + h, py * MM - h, 12.6 * MM),
        new THREE.Vector3(px * MM + h, py * MM + h, 12.6 * MM),
        new THREE.Vector3(px * MM - h, py * MM + h, 12.6 * MM),
        new THREE.Vector3(px * MM - h, py * MM - h, 12.6 * MM),
      ]), slotMat));
    }
  }
  root.add(palletGroup);

  // --- 7. HOT-ROLLED DARK STEEL WELDING PLATE ---
  const weldingGroup = new THREE.Group();
  const weldBase = new THREE.Mesh(new THREE.BoxGeometry(222 * MM, 342 * MM, 20 * MM), hotSteelMat);
  weldBase.position.set(410 * MM, 0, 10 * MM);
  weldBase.receiveShadow = true;
  weldBase.castShadow = true;
  const seamFrame = new THREE.Mesh(new THREE.BoxGeometry(134 * MM, 254 * MM, 4 * MM), darkSteelMat);
  seamFrame.position.set(410 * MM, 0, 20.5 * MM);
  seamFrame.receiveShadow = true;
  const midRib = new THREE.Mesh(new THREE.BoxGeometry(8 * MM, 236 * MM, 6 * MM), aluProfileMat);
  midRib.position.set(410 * MM, 0, 22 * MM);
  weldingGroup.add(weldBase, seamFrame, midRib, mkContactAO(0.32, 0.44, 410 * MM, 0, 0, 0.55));
  weldingGroup.visible = false;
  root.add(weldingGroup);

  // --- 8. PLOTTER SHEET ---
  const plotterGroup = new THREE.Group();
  const backing = new THREE.Mesh(new THREE.BoxGeometry(240 * MM, 340 * MM, 6 * MM), darkSteelMat);
  backing.position.set(410 * MM, 0, 3 * MM);
  const sheet = new THREE.Mesh(new THREE.BoxGeometry(224 * MM, 324 * MM, 2 * MM), new THREE.MeshStandardMaterial({ color: 0xfafafa, roughness: 0.94 }));
  sheet.position.set(410 * MM, 0, 7 * MM);
  sheet.receiveShadow = true;
  plotterGroup.add(backing, sheet);
  plotterGroup.visible = false;
  root.add(plotterGroup);

  let lastLighting: LightingPreset | null = null;

  const update: CellEnvironmentRig['update'] = (overlays, conveyor, dtSec, lighting) => {
    if (lighting !== lastLighting) {
      lastLighting = lighting;
      const fm = lighting === 'dark' ? darkFloorMaps : lightFloorMaps;
      floorMat.map = fm.map;
      floorMat.roughnessMap = fm.roughnessMap;
      floorMat.color.setHex(lighting === 'studio' ? 0xf8fafc : 0xffffff);
      floorMat.needsUpdate = true;
    }

    gridMinor.visible = overlays.showGrid;
    gridMajor.visible = overlays.showGrid;
    cageGroup.visible = overlays.showSafetyCage;
    conveyorGroup.visible = overlays.showConveyor;
    palletGroup.visible = overlays.showPallet;
    weldingGroup.visible = overlays.showWeldingPlate;
    plotterGroup.visible = overlays.showPlotterSheet;

    if (overlays.showConveyor) {
      if (conveyor.running && !conveyor.sensorTriggered) {
        const scrollRate = (conveyor.speedMmPerSec / 140) * dtSec;
        beltMaps.map.offset.y -= scrollRate;
        beltMaps.bumpMap.offset.y -= scrollRate;
        rollerFront.rotation.x += scrollRate * 6;
        rollerRear.rotation.x += scrollRate * 6;
      }
      if (conveyor.sensorTriggered) {
        sensorLedMat.color.setHex(0x22c55e);
        sensorLedMat.emissive.setHex(0x22c55e);
        sensorBeamMat.color.setHex(0x22c55e);
        laserDot.visible = true;
      } else {
        sensorLedMat.color.setHex(0xef4444);
        sensorLedMat.emissive.setHex(0xef4444);
        sensorBeamMat.color.setHex(0xef4444);
        laserDot.visible = false;
      }
    }
  };

  const dispose = () => {
    tableMaps.dispose();
    beltMaps.dispose();
    brushedMaps.dispose();
    steelMaps.dispose();
    lightFloorMaps.dispose();
    darkFloorMaps.dispose();
    hazardTex.dispose();
    warnTex.dispose();
    aoTex.dispose();
    root.traverse((obj) => {
      if (obj instanceof THREE.Mesh || obj instanceof THREE.Line || obj instanceof THREE.LineSegments) {
        obj.geometry.dispose();
        const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
        for (const m of mats) m.dispose();
      }
    });
  };

  return { root, update, dispose };
}
