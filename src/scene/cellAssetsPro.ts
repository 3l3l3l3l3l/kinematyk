import * as THREE from 'three';
import { computeForwardKinematics, computeGeometricJacobian, computeManipulability } from '../kinematics';
import type { CycleStats, ProgramState, RobotStatusCode } from '../types/program';
import { MM } from './robotMesh';

export interface ProCellAssetsRig {
  root: THREE.Group;
  updateRailAndPositioner: (showRail: boolean, e1Mm: number, showPositioner: boolean, e2Deg: number) => void;
  updateAndon: (status: RobotStatusCode, programState: ProgramState, doGreen: boolean, doAmber: boolean) => void;
  updateHMI: (
    nowMs: number,
    data: {
      status: RobotStatusCode;
      programState: ProgramState;
      stats: CycleStats;
      di0: boolean;
      di1: boolean;
      eStopActive: boolean;
    },
  ) => void;
  updateHeatmap: (visible: boolean, toolOffsetZ: number, railOffsetY: number) => void;
  dispose: () => void;
}

const FLOOR_Z = -420 * MM;

export function createProCellAssets(): ProCellAssetsRig {
  const root = new THREE.Group();

  const aluMat = new THREE.MeshStandardMaterial({ color: 0xb6bec8, metalness: 0.85, roughness: 0.28 });
  const chromeMat = new THREE.MeshStandardMaterial({ color: 0xdce2e9, metalness: 0.92, roughness: 0.18 });
  const darkMat = new THREE.MeshStandardMaterial({ color: 0x1e2228, metalness: 0.55, roughness: 0.42 });
  const slateMat = new THREE.MeshStandardMaterial({ color: 0x3f4754, metalness: 0.65, roughness: 0.36 });

  // --- 1. 7TH AXIS LINEAR RAIL (E1: 0..1500 mm along World Y) ---
  const railGroup = new THREE.Group();
  const railLen = 1140 * MM; // covers Y = -180..+960 mm visually
  const railCenterY = 390 * MM;

  // Center bed rests strictly above tabletop Z = 0 (Z = +1..+10 mm -> ZERO Z-fighting!)
  const railBed = new THREE.Mesh(new THREE.BoxGeometry(280 * MM, railLen, 9 * MM), darkMat);
  railBed.position.set(0, railCenterY, 5.5 * MM);
  railBed.receiveShadow = true;
  railBed.castShadow = true;
  railGroup.add(railBed);

  // Raised side guide channels (Rexroth-style aluminum extrusion profiles)
  const guideSideGeo = new THREE.BoxGeometry(36 * MM, railLen, 16 * MM);
  for (const sx of [-122 * MM, 122 * MM]) {
    const side = new THREE.Mesh(guideSideGeo, slateMat);
    side.position.set(sx, railCenterY, 9 * MM);
    side.receiveShadow = true;
    side.castShadow = true;
    railGroup.add(side);
  }

  // Dual hardened chrome guideways on top of side channels
  const shaftGeo = new THREE.CylinderGeometry(8 * MM, 8 * MM, railLen - 20 * MM, 16);
  for (const sx of [-114 * MM, 114 * MM]) {
    const shaft = new THREE.Mesh(shaftGeo, chromeMat);
    shaft.position.set(sx, railCenterY, 20 * MM);
    railGroup.add(shaft);
  }

  // Floor support legs for extended +Y rail section beyond main table edge
  const extLegGeo = new THREE.BoxGeometry(64 * MM, 64 * MM, Math.abs(FLOOR_Z) - 10 * MM);
  const extLeg = new THREE.Mesh(extLegGeo, aluMat);
  extLeg.position.set(0, 840 * MM, FLOOR_Z / 2 - 5 * MM);
  extLeg.castShadow = true;
  railGroup.add(extLeg);

  // End servo drive housing
  const railMotor = new THREE.Mesh(new THREE.BoxGeometry(88 * MM, 102 * MM, 68 * MM), slateMat);
  railMotor.position.set(0, railCenterY + railLen / 2 + 50 * MM, 24 * MM);
  railMotor.castShadow = true;
  railGroup.add(railMotor);

  // Rolling carriage plate sliding smoothly underneath robot base flange
  const carriage = new THREE.Mesh(new THREE.BoxGeometry(274 * MM, 274 * MM, 14 * MM), aluMat);
  carriage.position.set(0, 0, 14 * MM);
  carriage.receiveShadow = true;
  carriage.castShadow = true;
  railGroup.add(carriage);

  railGroup.visible = false;
  root.add(railGroup);

  // --- 2. ROTARY POSITIONER (E2 centered at 380, 580, 0) ---
  const posGroup = new THREE.Group();
  posGroup.position.set(380 * MM, 580 * MM, 0);

  // Support table pedestal under positioner extending to floor Z=-420
  const posPedestal = new THREE.Mesh(
    new THREE.BoxGeometry(220 * MM, 220 * MM, Math.abs(FLOOR_Z)),
    aluMat,
  );
  posPedestal.position.set(0, 0, FLOOR_Z / 2);
  posPedestal.castShadow = true;
  posPedestal.receiveShadow = true;
  posGroup.add(posPedestal);

  const chuckBaseGeo = new THREE.CylinderGeometry(86 * MM, 96 * MM, 26 * MM, 28);
  chuckBaseGeo.rotateX(Math.PI / 2);
  const chuckBase = new THREE.Mesh(chuckBaseGeo, darkMat);
  chuckBase.position.z = 13 * MM;
  chuckBase.castShadow = true;
  posGroup.add(chuckBase);

  // Rotating aluminum platter (top surface at Z = 38 mm)
  const platterGroup = new THREE.Group();
  platterGroup.position.z = 32 * MM;
  const platterGeo = new THREE.CylinderGeometry(102 * MM, 102 * MM, 12 * MM, 36);
  platterGeo.rotateX(Math.PI / 2);
  const platter = new THREE.Mesh(platterGeo, chromeMat);
  platter.receiveShadow = true;
  platter.castShadow = true;
  platterGroup.add(platter);

  // Radial index tick marks so rotation is unmistakably readable
  const tickGeo = new THREE.BoxGeometry(4 * MM, 28 * MM, 2 * MM);
  const tickMat = new THREE.MeshBasicMaterial({ color: 0xea580c });
  const mainTick = new THREE.Mesh(tickGeo, tickMat);
  mainTick.position.set(0, 74 * MM, 6.8 * MM);
  platterGroup.add(mainTick);
  for (let i = 1; i < 4; i++) {
    const tk = new THREE.Mesh(new THREE.BoxGeometry(3 * MM, 16 * MM, 2 * MM), darkMat);
    const a = (i / 4) * Math.PI * 2;
    tk.position.set(Math.sin(a) * 76 * MM, Math.cos(a) * 76 * MM, 6.8 * MM);
    tk.rotation.z = -a;
    platterGroup.add(tk);
  }
  posGroup.add(platterGroup);
  posGroup.visible = false;
  root.add(posGroup);

  // --- 3. ANDON SIGNAL TOWER (floor mast beside table rear-left, clear of robot silhouette) ---
  const andonGroup = new THREE.Group();
  andonGroup.position.set(-560 * MM, 490 * MM, 0);

  const mastH = 880 * MM;
  const mastGeo = new THREE.CylinderGeometry(14 * MM, 14 * MM, mastH, 16);
  mastGeo.rotateX(Math.PI / 2);
  const mast = new THREE.Mesh(mastGeo, aluMat);
  mast.position.z = FLOOR_Z + mastH / 2;
  mast.castShadow = true;
  andonGroup.add(mast);

  const footGeo = new THREE.CylinderGeometry(52 * MM, 58 * MM, 16 * MM, 20);
  footGeo.rotateX(Math.PI / 2);
  const foot = new THREE.Mesh(footGeo, darkMat);
  foot.position.z = FLOOR_Z + 8 * MM;
  andonGroup.add(foot);

  const lensGeo = new THREE.CylinderGeometry(28 * MM, 28 * MM, 42 * MM, 24);
  lensGeo.rotateX(Math.PI / 2);
  const mkLens = (color: number, z: number) => {
    const mat = new THREE.MeshStandardMaterial({
      color,
      emissive: color,
      emissiveIntensity: 0.0,
      transparent: true,
      opacity: 0.35,
      roughness: 0.25,
      toneMapped: false,
    });
    const m = new THREE.Mesh(lensGeo, mat);
    m.position.z = z;
    andonGroup.add(m);
    return mat;
  };
  const baseLensZ = FLOOR_Z + mastH + 22 * MM;
  const greenLens = mkLens(0x16a34a, baseLensZ);
  const amberLens = mkLens(0xf59e0b, baseLensZ + 44 * MM);
  const redLens = mkLens(0xdc2626, baseLensZ + 88 * MM);

  const capGeo = new THREE.CylinderGeometry(28 * MM, 28 * MM, 14 * MM, 24);
  capGeo.rotateX(Math.PI / 2);
  const cap = new THREE.Mesh(capGeo, darkMat);
  cap.position.z = baseLensZ + 116 * MM;
  andonGroup.add(cap);
  root.add(andonGroup);

  // --- 4. HMI OPERATOR STAND WITH THROTTLED LIVE CanvasTexture ---
  const hmiGroup = new THREE.Group();
  hmiGroup.position.set(-290 * MM, -420 * MM, 0);
  hmiGroup.rotation.z = -0.62; // Angled toward default Iso camera

  const hmiMastH = 660 * MM;
  const hmiMast = new THREE.Mesh(new THREE.BoxGeometry(40 * MM, 40 * MM, hmiMastH), darkMat);
  hmiMast.position.z = FLOOR_Z + hmiMastH / 2;
  hmiMast.castShadow = true;
  hmiGroup.add(hmiMast);

  const hmiFoot = new THREE.Mesh(new THREE.BoxGeometry(160 * MM, 160 * MM, 16 * MM), slateMat);
  hmiFoot.position.z = FLOOR_Z + 8 * MM;
  hmiGroup.add(hmiFoot);

  const bezel = new THREE.Mesh(new THREE.BoxGeometry(22 * MM, 260 * MM, 175 * MM), darkMat);
  bezel.position.set(16 * MM, 0, FLOOR_Z + hmiMastH + 35 * MM);
  bezel.rotation.y = -0.35;
  bezel.castShadow = true;
  hmiGroup.add(bezel);

  const hmiCanvas = document.createElement('canvas');
  hmiCanvas.width = 320;
  hmiCanvas.height = 210;
  const hmiCtx = hmiCanvas.getContext('2d')!;
  const hmiTex = new THREE.CanvasTexture(hmiCanvas);
  hmiTex.colorSpace = THREE.SRGBColorSpace;
  const screenMat = new THREE.MeshBasicMaterial({ map: hmiTex });
  const screen = new THREE.Mesh(new THREE.PlaneGeometry(236 * MM, 152 * MM), screenMat);
  screen.position.set(12 * MM, 0, 0);
  screen.rotation.y = Math.PI / 2;
  screen.rotation.x = Math.PI / 2;
  bezel.add(screen);
  root.add(hmiGroup);

  let lastHmiUpdateMs = 0;

  // --- 5. MANIPULABILITY HEATMAP (XZ slice at Y = 0) ---
  const hmPositions: Array<{ x: number; z: number }> = [];
  for (let x = 140; x <= 740; x += 65) {
    for (let z = 40; z <= 700; z += 65) {
      if (Math.hypot(x - 50, z - 290) <= 680) {
        hmPositions.push({ x, z });
      }
    }
  }
  const hmGeo = new THREE.SphereGeometry(0.014, 6, 6);
  const hmMat = new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.72 });
  const hmMesh = new THREE.InstancedMesh(hmGeo, hmMat, hmPositions.length);
  hmMesh.visible = false;
  hmMesh.frustumCulled = false;
  root.add(hmMesh);
  let lastHmKey = '';

  const updateRailAndPositioner: ProCellAssetsRig['updateRailAndPositioner'] = (showRail, e1Mm, showPos, e2Deg) => {
    railGroup.visible = showRail;
    if (showRail) carriage.position.y = e1Mm * MM;
    posGroup.visible = showPos;
    if (showPos) platterGroup.rotation.z = (e2Deg * Math.PI) / 180;
  };

  const updateAndon: ProCellAssetsRig['updateAndon'] = (status, programState, doGreen, doAmber) => {
    const isErr = status === 'E-STOP' || status === 'KOLIZJA';
    const isWarn = status === 'LIMIT OSI' || status === 'OSOBLIWOŚĆ' || programState === 'paused';
    const isRun = programState === 'playing' || (!isErr && !isWarn && doGreen);

    redLens.emissiveIntensity = isErr ? 2.8 : 0.0;
    redLens.opacity = isErr ? 1.0 : 0.35;
    amberLens.emissiveIntensity = (isWarn && !isErr) || doAmber ? 2.2 : 0.0;
    amberLens.opacity = (isWarn && !isErr) || doAmber ? 1.0 : 0.35;
    greenLens.emissiveIntensity = isRun && !isErr ? 2.0 : 0.0;
    greenLens.opacity = isRun && !isErr ? 1.0 : 0.35;
  };

  const updateHMI: ProCellAssetsRig['updateHMI'] = (nowMs, data) => {
    if (nowMs - lastHmiUpdateMs < 160) return;
    lastHmiUpdateMs = nowMs;

    const c = hmiCtx;
    c.fillStyle = data.eStopActive ? '#450a0a' : '#111418';
    c.fillRect(0, 0, 320, 210);

    // Top bar
    c.fillStyle = data.eStopActive ? '#dc2626' : '#ea580c';
    c.fillRect(0, 0, 320, 34);
    c.fillStyle = '#f8fafc';
    c.font = 'bold 15px monospace';
    c.fillText('KINEMATYK  //  HMI', 12, 22);

    // Status
    c.fillStyle =
      data.status === 'E-STOP' || data.status === 'KOLIZJA'
        ? '#f87171'
        : data.status === 'OSOBLIWOŚĆ' || data.status === 'LIMIT OSI'
          ? '#fbbf24'
          : '#4ade80';
    c.font = 'bold 20px monospace';
    c.fillText(`STAN: ${data.status}`, 12, 64);

    c.fillStyle = '#e6ebf2';
    c.font = 'bold 14px monospace';
    const throughput =
      data.stats.lastCycleTimeSec > 0.2 ? Math.round(3600 / data.stats.lastCycleTimeSec) : 0;
    c.fillText(`CYKLE:   ${data.stats.cycleCount}`, 12, 96);
    c.fillText(`T CYKLU: ${data.stats.lastCycleTimeSec.toFixed(1)} s`, 12, 118);
    c.fillText(`WYDAJN.: ${throughput} szt./h`, 12, 140);
    c.fillText(`DROGA:   ${data.stats.totalTcpDistanceM.toFixed(2)} m`, 12, 162);
    c.fillText(`ENERGIA: ${data.stats.totalEnergyWh.toFixed(3)} Wh`, 12, 184);

    c.fillStyle = data.di0 ? '#4ade80' : '#64748b';
    c.fillText(`DI0:${data.di0 ? '1' : '0'}`, 200, 96);
    c.fillStyle = data.di1 ? '#f87171' : '#64748b';
    c.fillText(`DI1:${data.di1 ? '1' : '0'}`, 200, 118);

    hmiTex.needsUpdate = true;
  };

  const dummy = new THREE.Object3D();
  const color = new THREE.Color();

  const updateHeatmap: ProCellAssetsRig['updateHeatmap'] = (visible, toolOffsetZ, railOffsetY) => {
    hmMesh.visible = visible;
    if (!visible) return;
    const key = `${toolOffsetZ}_${Math.round(railOffsetY / 10)}`;
    if (key === lastHmKey) return;
    lastHmKey = key;

    // Sample joint space smoothly to color XZ plane by Yoshikawa manipulability
    const count = hmPositions.length;
    for (let i = 0; i < count; i++) {
      const pt = hmPositions[i]!;
      dummy.position.set(pt.x * MM, railOffsetY * MM, pt.z * MM);
      dummy.updateMatrix();
      hmMesh.setMatrixAt(i, dummy.matrix);

      // Fast geometric manipulability proxy across radial reach + height
      const r = Math.hypot(pt.x - 50, pt.z - 290);
      const q2 = Math.atan2(pt.x - 50, pt.z - 290) * 0.65;
      const q3 = Math.max(-0.5, Math.min(1.6, 1.4 - (r / 620) * 1.4));
      const q5 = 0.25 + (1 - Math.abs(r - 360) / 380) * 1.0;
      const fk = computeForwardKinematics([0, q2, q3, 0, q5, 0], toolOffsetZ);
      const m = computeManipulability(computeGeometricJacobian(fk));

      if (m.index >= 0.014) color.setHex(0x16a34a);
      else if (m.index >= 0.006) color.setHex(0xf59e0b);
      else color.setHex(0xdc2626);
      hmMesh.setColorAt(i, color);
    }
    hmMesh.instanceMatrix.needsUpdate = true;
    if (hmMesh.instanceColor) hmMesh.instanceColor.needsUpdate = true;
  };

  const dispose = () => {
    hmiTex.dispose();
    root.traverse((o) => {
      if (o instanceof THREE.Mesh || o instanceof THREE.InstancedMesh) {
        o.geometry.dispose();
        const mats = Array.isArray(o.material) ? o.material : [o.material];
        for (const m of mats) m.dispose();
      }
    });
  };

  return { root, updateRailAndPositioner, updateAndon, updateHMI, updateHeatmap, dispose };
}
