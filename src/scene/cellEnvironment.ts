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
  createPalletWoodTexture,
  createPolymerMaps,
  createSafetyZoneFloorTexture,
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

  const tableDarkMaps = createTablePlateMaps(true);
  const tableLightMaps = createTablePlateMaps(false);
  const beltMaps = createConveyorBeltMaps();
  const brushedMaps = createBrushedMetalMaps();
  const polymerMaps = createPolymerMaps();
  const steelMaps = createHotRolledSteelMaps();
  const hallFloorMaps = createEpoxyFloorMaps('hall');
  const studioFloorMaps = createEpoxyFloorMaps('studio');
  const darkFloorMaps = createEpoxyFloorMaps('dark');
  const safetyZoneTex = createSafetyZoneFloorTexture();
  const woodTex = createPalletWoodTexture();
  const hazardTex = createHazardStripeTexture();
  const warnTex = createWarningTriangleDecal();
  const aoTex = createContactShadowTexture();

  const floorMat = new THREE.MeshStandardMaterial({
    map: hallFloorMaps.map,
    roughnessMap: hallFloorMaps.roughnessMap,
    bumpMap: hallFloorMaps.bumpMap,
    bumpScale: 0.0022,
    roughness: 0.92,
    metalness: 0.04,
  });

  const aluProfileMat = new THREE.MeshStandardMaterial({
    color: 0xbac2cc,
    metalness: 0.85,
    roughness: 1.0,
    roughnessMap: brushedMaps.roughnessMap,
    bumpMap: brushedMaps.bumpMap,
    bumpScale: 0.0007,
  });
  const slotGrooveMat = new THREE.MeshStandardMaterial({
    color: 0x1b2028,
    metalness: 0.05,
    roughness: 0.85,
    roughnessMap: polymerMaps.roughnessMap,
    bumpMap: polymerMaps.bumpMap,
    bumpScale: 0.0004,
  });

  const tablePlateMat = new THREE.MeshStandardMaterial({
    map: tableDarkMaps.map,
    bumpMap: tableDarkMaps.bumpMap,
    bumpScale: 0.0024,
    roughnessMap: tableDarkMaps.roughnessMap,
    roughness: 1.0,
    metalness: 0.45,
  });

  const darkSteelMat = new THREE.MeshStandardMaterial({
    color: 0x1e2228,
    metalness: 0.62,
    roughness: 0.42,
    bumpMap: brushedMaps.bumpMap,
    bumpScale: 0.0004,
  });

  const cabinetBodyMat = new THREE.MeshStandardMaterial({
    color: 0x3b434e,
    metalness: 0.25,
    roughness: 0.48,
  });

  const chromeRollerMat = new THREE.MeshStandardMaterial({
    color: 0xdce2e9,
    metalness: 0.88,
    roughness: 0.24,
  });

  const hotSteelMat = new THREE.MeshStandardMaterial({
    map: steelMaps.map,
    roughnessMap: steelMaps.roughnessMap,
    roughness: 1.0,
    metalness: 0.78,
  });

  const safetyYellowMat = new THREE.MeshStandardMaterial({
    color: 0xc9921a,
    metalness: 0.08,
    roughness: 0.48,
  });

  const woodMat = new THREE.MeshStandardMaterial({
    map: woodTex,
    roughness: 0.88,
    metalness: 0.02,
  });

  const mkContactAO = (w: number, d: number, x: number, y: number, z: number, opacity = 0.55) => {
    const ao = new THREE.Mesh(
      new THREE.PlaneGeometry(w, d),
      new THREE.MeshBasicMaterial({ map: aoTex, transparent: true, depthWrite: false, opacity }),
    );
    ao.position.set(x, y, z + 0.0008);
    return ao;
  };

  // --- 1. SEAMLESS 28x28m FACTORY CONCRETE / EPOXY FLOOR ---
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(28, 28), floorMat);
  floor.position.z = FLOOR_Z;
  floor.receiveShadow = true;
  root.add(floor);

  // Painted circular safety reach zone + subtle metric markings centered under robot
  const safetyZone = new THREE.Mesh(
    new THREE.PlaneGeometry(3.6, 3.6),
    new THREE.MeshStandardMaterial({
      map: safetyZoneTex,
      transparent: true,
      roughness: 0.88,
      metalness: 0.02,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
    }),
  );
  safetyZone.position.set(0, 0, FLOOR_Z + 0.0012);
  safetyZone.receiveShadow = true;
  root.add(safetyZone);

  // Weathered matte amber-charcoal cell perimeter hazard striping
  const hazardMat = new THREE.MeshStandardMaterial({
    map: hazardTex,
    roughness: 0.84,
    metalness: 0.04,
  });
  const hzW = 2.12, hzD = 1.82, hzCenterX = 0.24, hzThick = 0.062;
  const mkHazard = (w: number, d: number, x: number, y: number, rotZ = 0) => {
    const bar = new THREE.Mesh(new THREE.PlaneGeometry(w, d), hazardMat);
    bar.position.set(x, y, FLOOR_Z + 0.0016);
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

  // Rear safety bollards on outer perimeter corners (unobstructed front camera sightline)
  const bollardGroup = new THREE.Group();
  const bolGeo = new THREE.CylinderGeometry(0.026, 0.026, 0.44, 16);
  bolGeo.rotateX(Math.PI / 2);
  const bolFootGeo = new THREE.CylinderGeometry(0.056, 0.058, 0.012, 16);
  bolFootGeo.rotateX(Math.PI / 2);
  const bolCapGeo = new THREE.CylinderGeometry(0.0265, 0.0265, 0.055, 16);
  bolCapGeo.rotateX(Math.PI / 2);
  for (const [bx, by] of [
    [hzCenterX - hzW / 2, hzD / 2],
    [hzCenterX + hzW / 2, hzD / 2],
    [hzCenterX - hzW / 2, -hzD / 2],
  ] as Array<[number, number]>) {
    const bFoot = new THREE.Mesh(bolFootGeo, darkSteelMat);
    bFoot.position.set(bx, by, FLOOR_Z + 0.006);
    const post = new THREE.Mesh(bolGeo, safetyYellowMat);
    post.position.set(bx, by, FLOOR_Z + 0.226);
    post.castShadow = true;
    post.receiveShadow = true;
    const band = new THREE.Mesh(bolCapGeo, darkSteelMat);
    band.position.set(bx, by, FLOOR_Z + 0.34);
    bollardGroup.add(bFoot, post, band, mkContactAO(0.18, 0.18, bx, by, FLOOR_Z, 0.5));
  }
  root.add(bollardGroup);

  // --- 2. T-SLOT 40x40 EXTRUSION WORKBENCH (Top Z = 0) ---
  const tableGroup = new THREE.Group();
  const tW = 1360 * MM, tD = 1140 * MM, tThick = 28 * MM, tCenterX = 240 * MM;

  const topPlate = new THREE.Mesh(new THREE.BoxGeometry(tW, tD, tThick), tablePlateMat);
  topPlate.position.set(tCenterX, 0, -tThick / 2);
  topPlate.receiveShadow = true;
  topPlate.castShadow = true;
  tableGroup.add(topPlate);

  // Chamfered steel edge trim around optical breadboard plate
  const trimXGeo = new THREE.BoxGeometry(tW + 6 * MM, 4 * MM, tThick + 2 * MM);
  const trimYGeo = new THREE.BoxGeometry(4 * MM, tD + 6 * MM, tThick + 2 * MM);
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

  // Extruded legs with dark T-slot grooves + corner gussets + leveling feet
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

      const sv = new THREE.Mesh(slotVGeo, slotGrooveMat);
      sv.position.copy(leg.position);
      const sh = new THREE.Mesh(slotHGeo, slotGrooveMat);
      sh.position.copy(leg.position);
      tableGroup.add(sv, sh);

      const foot = new THREE.Mesh(footGeo, slotGrooveMat);
      foot.position.set(lx, ly, FLOOR_Z + 7 * MM);
      tableGroup.add(foot, mkContactAO(0.18, 0.18, lx, ly, FLOOR_Z, 0.65));
    }
  }

  // Horizontal extrusion rails with recessed T-slots
  const railXGeo = new THREE.BoxGeometry(tW - 104 * MM, 40 * MM, 40 * MM);
  const railYGeo = new THREE.BoxGeometry(40 * MM, tD - 104 * MM, 40 * MM);
  const slotXGeo = new THREE.BoxGeometry(tW - 110 * MM, 42 * MM, 7 * MM);
  const slotYGeo = new THREE.BoxGeometry(42 * MM, tD - 110 * MM, 7 * MM);
  for (const rz of [-tThick - 24 * MM, FLOOR_Z + 96 * MM]) {
    for (const ly of legY) {
      const r = new THREE.Mesh(railXGeo, aluProfileMat);
      r.position.set(tCenterX, ly, rz);
      const s = new THREE.Mesh(slotXGeo, slotGrooveMat);
      s.position.copy(r.position);
      tableGroup.add(r, s);
    }
    for (const lx of legX) {
      const r = new THREE.Mesh(railYGeo, aluProfileMat);
      r.position.set(lx, 0, rz);
      const s = new THREE.Mesh(slotYGeo, slotGrooveMat);
      s.position.copy(r.position);
      tableGroup.add(r, s);
    }
  }
  tableGroup.add(mkContactAO(1.76, 1.52, tCenterX, 0, FLOOR_Z, 0.45));
  root.add(tableGroup);

  // Subtle etched tabletop coordinate grid overlay
  const gridMinor = new THREE.GridHelper(1.1, 11, 0x64748b, 0x475569);
  gridMinor.rotation.x = Math.PI / 2;
  gridMinor.position.set(tCenterX, 0, 0.0005);
  (gridMinor.material as THREE.LineBasicMaterial).transparent = true;
  (gridMinor.material as THREE.LineBasicMaterial).opacity = 0.22;
  root.add(gridMinor);

  const gridMajor = new THREE.GridHelper(1.0, 2, 0x94a3b8, 0x94a3b8);
  gridMajor.rotation.x = Math.PI / 2;
  gridMajor.position.set(tCenterX, 0, 0.0007);
  (gridMajor.material as THREE.LineBasicMaterial).transparent = true;
  (gridMajor.material as THREE.LineBasicMaterial).opacity = 0.28;
  root.add(gridMajor);

  // --- 3. INDUSTRIAL RITTAL-STYLE CONTROL CABINET ---
  const cabGroup = new THREE.Group();
  cabGroup.position.set(-590 * MM, -150 * MM, 0);
  const cabW = 300 * MM, cabD = 380 * MM, cabH = 620 * MM;
  const cabPlinth = new THREE.Mesh(new THREE.BoxGeometry(cabW - 14 * MM, cabD - 14 * MM, 28 * MM), darkSteelMat);
  cabPlinth.position.z = FLOOR_Z + 14 * MM;
  const cabBody = new THREE.Mesh(new THREE.BoxGeometry(cabW, cabD, cabH), cabinetBodyMat);
  cabBody.position.z = FLOOR_Z + 28 * MM + cabH / 2;
  cabBody.castShadow = true;
  cabBody.receiveShadow = true;
  const cabDoorSeam = new THREE.Mesh(new THREE.BoxGeometry(4 * MM, cabD - 36 * MM, cabH - 36 * MM), slotGrooveMat);
  cabDoorSeam.position.set(cabW / 2 - 1 * MM, 0, FLOOR_Z + 28 * MM + cabH / 2);
  const cabDoor = new THREE.Mesh(new THREE.BoxGeometry(6 * MM, cabD - 44 * MM, cabH - 44 * MM), cabinetBodyMat);
  cabDoor.position.set(cabW / 2 + 2 * MM, 0, FLOOR_Z + 28 * MM + cabH / 2);
  cabGroup.add(cabPlinth, cabBody, cabDoorSeam, cabDoor, mkContactAO(0.56, 0.62, 0, 0, FLOOR_Z, 0.64));

  // Louvered vent grilles
  for (let v = 0; v < 5; v++) {
    const louver = new THREE.Mesh(new THREE.BoxGeometry(6 * MM, 110 * MM, 9 * MM), slotGrooveMat);
    louver.position.set(cabW / 2 + 5 * MM, 0, FLOOR_Z + 135 * MM + v * 20 * MM);
    cabGroup.add(louver);
  }
  // Red-yellow rotary main disconnect switch
  const swPlate = new THREE.Mesh(new THREE.BoxGeometry(8 * MM, 54 * MM, 54 * MM), safetyYellowMat);
  swPlate.position.set(cabW / 2 + 7 * MM, -70 * MM, FLOOR_Z + cabH - 92 * MM);
  const swHandle = new THREE.Mesh(
    new THREE.BoxGeometry(16 * MM, 36 * MM, 12 * MM),
    new THREE.MeshStandardMaterial({ color: 0xc82626, roughness: 0.42 }),
  );
  swHandle.position.set(cabW / 2 + 15 * MM, -70 * MM, FLOOR_Z + cabH - 92 * MM);
  swHandle.rotation.x = 0.45;
  cabGroup.add(swPlate, swHandle);

  const cabWarn = new THREE.Mesh(
    new THREE.PlaneGeometry(54 * MM, 54 * MM),
    new THREE.MeshBasicMaterial({ map: warnTex, transparent: true }),
  );
  cabWarn.position.set(cabW / 2 + 6 * MM, 68 * MM, FLOOR_Z + cabH - 102 * MM);
  cabWarn.rotation.set(Math.PI / 2, Math.PI / 2, 0);
  cabGroup.add(cabWarn);

  // Curved corrugated power conduit snaking from cabinet to robot base
  const conduitCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(cabW / 2, 80 * MM, FLOOR_Z + 150 * MM),
    new THREE.Vector3(340 * MM, 110 * MM, FLOOR_Z + 62 * MM),
    new THREE.Vector3(540 * MM, 150 * MM, -140 * MM),
    new THREE.Vector3(590 * MM, 150 * MM, 20 * MM),
  ]);
  const conduit = new THREE.Mesh(new THREE.TubeGeometry(conduitCurve, 26, 13 * MM, 10, false), slotGrooveMat);
  conduit.castShadow = true;
  cabGroup.add(conduit);
  root.add(cabGroup);

  // --- 4. FLOOR EURO-PALLET & MACHINED BILLETS PROP (for authentic industrial scale) ---
  const euroPalletGroup = new THREE.Group();
  euroPalletGroup.position.set(-0.08, 1.18, FLOOR_Z);
  euroPalletGroup.rotation.z = -0.14;
  const epW = 0.62, epD = 0.44;
  // 3 bottom runner skids
  for (const sy of [-epD / 2 + 0.04, 0, epD / 2 - 0.04]) {
    const skid = new THREE.Mesh(new THREE.BoxGeometry(epW, 0.065, 0.018), woodMat);
    skid.position.set(0, sy, 0.009);
    skid.castShadow = true;
    skid.receiveShadow = true;
    euroPalletGroup.add(skid);
  }
  // 9 spacer blocks
  for (const sx of [-epW / 2 + 0.045, 0, epW / 2 - 0.045]) {
    for (const sy of [-epD / 2 + 0.04, 0, epD / 2 - 0.04]) {
      const blk = new THREE.Mesh(new THREE.BoxGeometry(0.068, 0.065, 0.062), woodMat);
      blk.position.set(sx, sy, 0.018 + 0.031);
      blk.castShadow = true;
      euroPalletGroup.add(blk);
    }
  }
  // 5 top deck planks
  for (let i = 0; i < 5; i++) {
    const py = -epD / 2 + 0.035 + i * ((epD - 0.07) / 4);
    const plank = new THREE.Mesh(new THREE.BoxGeometry(epW, 0.066, 0.018), woodMat);
    plank.position.set(0, py, 0.08 + 0.009);
    plank.castShadow = true;
    plank.receiveShadow = true;
    euroPalletGroup.add(plank);
  }
  // Industrial KLT crate (muted slate blue-gray) + stacked machined aluminum billet stock
  const crateMat = new THREE.MeshStandardMaterial({ color: 0x2f435a, roughness: 0.72, metalness: 0.08 });
  const crate1 = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.22, 0.17), crateMat);
  crate1.position.set(-0.13, -0.04, 0.098 + 0.085);
  crate1.castShadow = true;
  crate1.receiveShadow = true;
  const crateRim1 = new THREE.Mesh(new THREE.BoxGeometry(0.296, 0.236, 0.02), darkSteelMat);
  crateRim1.position.set(-0.13, -0.04, 0.098 + 0.16);
  const billet1 = new THREE.Mesh(new THREE.BoxGeometry(0.21, 0.15, 0.09), aluProfileMat);
  billet1.position.set(0.15, 0.05, 0.098 + 0.045);
  billet1.rotation.z = 0.08;
  billet1.castShadow = true;
  billet1.receiveShadow = true;
  const billet2 = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.12, 0.075), aluProfileMat);
  billet2.position.set(0.14, 0.05, 0.098 + 0.09 + 0.0375);
  billet2.rotation.z = -0.12;
  billet2.castShadow = true;
  euroPalletGroup.add(crate1, crateRim1, billet1, billet2, mkContactAO(0.78, 0.62, 0, 0, 0, 0.56));
  root.add(euroPalletGroup);

  // --- 5. OPTIONAL SAFETY CAGE & LIGHT CURTAINS ---
  const cageGroup = new THREE.Group();
  const cageH = 1.24;
  const cageX0 = hzCenterX - 0.9, cageX1 = hzCenterX + 0.9;
  const cageY0 = -0.78, cageY1 = 0.78;
  const postGeo = new THREE.BoxGeometry(0.032, 0.032, cageH);
  for (const [cx, cy] of [
    [cageX0, cageY0],
    [cageX1, cageY0],
    [cageX1, cageY1],
    [cageX0, cageY1],
  ] as Array<[number, number]>) {
    const post = new THREE.Mesh(postGeo, darkSteelMat);
    post.position.set(cx, cy, FLOOR_Z + cageH / 2);
    post.castShadow = true;
    cageGroup.add(post);
  }
  const panelMat = new THREE.MeshPhysicalMaterial({
    color: 0xdbeafe,
    transparent: true,
    opacity: 0.1,
    roughness: 0.18,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const addFence = (w: number, h: number, x: number, y: number, rotZ: number) => {
    const panel = new THREE.Mesh(new THREE.PlaneGeometry(w, h), panelMat);
    panel.position.set(x, y, FLOOR_Z + cageH / 2 + 0.03);
    panel.rotation.x = Math.PI / 2;
    panel.rotation.y = rotZ;
    panel.add(
      new THREE.LineSegments(
        new THREE.EdgesGeometry(panel.geometry),
        new THREE.LineBasicMaterial({ color: 0x64748b, transparent: true, opacity: 0.55 }),
      ),
    );
    cageGroup.add(panel);
  };
  addFence(cageX1 - cageX0, cageH - 0.08, (cageX0 + cageX1) / 2, cageY0, 0);
  addFence(cageX1 - cageX0, cageH - 0.08, (cageX0 + cageX1) / 2, cageY1, 0);
  addFence(cageY1 - cageY0, cageH - 0.08, cageX0, 0, Math.PI / 2);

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
    cageGroup.add(
      new THREE.Line(
        new THREE.BufferGeometry().setFromPoints([
          new THREE.Vector3(cageX1, cageY0 + 0.09, bz),
          new THREE.Vector3(cageX1, cageY1 - 0.09, bz),
        ]),
        curtainBeamMat,
      ),
    );
  }
  cageGroup.visible = false;
  root.add(cageGroup);

  // --- 6. INTERACTIVE CONVEYOR BELT + LASER DOT SENSOR ---
  const conveyorGroup = new THREE.Group();
  const cX = 330 * MM, cLen = 400 * MM, cCenterY = -340 * MM, cW = 120 * MM, cTopZ = 18 * MM;

  const beltMat = new THREE.MeshStandardMaterial({
    map: beltMaps.map,
    bumpMap: beltMaps.bumpMap,
    bumpScale: 0.0028,
    roughness: 0.85,
    metalness: 0.05,
  });
  const beltMesh = new THREE.Mesh(new THREE.BoxGeometry(cW, cLen, 10 * MM), beltMat);
  beltMesh.position.set(cX, cCenterY, cTopZ - 5 * MM);
  beltMesh.receiveShadow = true;
  beltMesh.castShadow = true;
  conveyorGroup.add(beltMesh, mkContactAO(0.24, 0.52, cX, cCenterY, 0, 0.55));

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
    color: 0xef4444,
    emissive: 0xef4444,
    emissiveIntensity: 2.0,
    toneMapped: false,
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

  // --- 7. PALLET 2x2 ---
  const palletGroup = new THREE.Group();
  const palletBase = new THREE.Mesh(new THREE.BoxGeometry(228 * MM, 228 * MM, 12 * MM), aluProfileMat);
  palletBase.position.set(385 * MM, 185 * MM, 6 * MM);
  palletBase.receiveShadow = true;
  palletBase.castShadow = true;
  palletGroup.add(palletBase, mkContactAO(0.32, 0.32, 385 * MM, 185 * MM, 0, 0.55));
  const slotMat = new THREE.LineBasicMaterial({ color: 0xea580c, transparent: true, opacity: 0.85 });
  for (const px of [340, 430]) {
    for (const py of [140, 230]) {
      const h = 30 * MM;
      palletGroup.add(
        new THREE.Line(
          new THREE.BufferGeometry().setFromPoints([
            new THREE.Vector3(px * MM - h, py * MM - h, 12.6 * MM),
            new THREE.Vector3(px * MM + h, py * MM - h, 12.6 * MM),
            new THREE.Vector3(px * MM + h, py * MM + h, 12.6 * MM),
            new THREE.Vector3(px * MM - h, py * MM + h, 12.6 * MM),
            new THREE.Vector3(px * MM - h, py * MM - h, 12.6 * MM),
          ]),
          slotMat,
        ),
      );
    }
  }
  root.add(palletGroup);

  // --- 8. HOT-ROLLED DARK STEEL WELDING PLATE ---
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

  // --- 9. PLOTTER SHEET ---
  const plotterGroup = new THREE.Group();
  const backing = new THREE.Mesh(new THREE.BoxGeometry(240 * MM, 340 * MM, 6 * MM), darkSteelMat);
  backing.position.set(410 * MM, 0, 3 * MM);
  const sheet = new THREE.Mesh(
    new THREE.BoxGeometry(224 * MM, 324 * MM, 2 * MM),
    new THREE.MeshStandardMaterial({ color: 0xe6e8eb, roughness: 0.94 }),
  );
  sheet.position.set(410 * MM, 0, 7 * MM);
  sheet.receiveShadow = true;
  plotterGroup.add(backing, sheet);
  plotterGroup.visible = false;
  root.add(plotterGroup);

  let lastLighting: LightingPreset | null = null;

  const update: CellEnvironmentRig['update'] = (overlays, conveyor, dtSec, lighting) => {
    if (lighting !== lastLighting) {
      lastLighting = lighting;
      const fm = lighting === 'dark' ? darkFloorMaps : lighting === 'studio' ? studioFloorMaps : hallFloorMaps;
      floorMat.map = fm.map;
      floorMat.roughnessMap = fm.roughnessMap;
      floorMat.bumpMap = fm.bumpMap;
      floorMat.needsUpdate = true;

      const tm = lighting === 'studio' ? tableLightMaps : tableDarkMaps;
      tablePlateMat.map = tm.map;
      tablePlateMat.bumpMap = tm.bumpMap;
      tablePlateMat.roughnessMap = tm.roughnessMap;
      tablePlateMat.needsUpdate = true;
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
    tableDarkMaps.dispose();
    tableLightMaps.dispose();
    beltMaps.dispose();
    brushedMaps.dispose();
    polymerMaps.dispose();
    steelMaps.dispose();
    hallFloorMaps.dispose();
    studioFloorMaps.dispose();
    darkFloorMaps.dispose();
    safetyZoneTex.dispose();
    woodTex.dispose();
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
