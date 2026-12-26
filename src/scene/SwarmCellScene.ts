import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { TOOLS, computeForwardKinematics } from '../kinematics';
import { SwarmEngine, type SwarmEngineSnapshot } from '../engine/swarmEngine';
import { getSwarmScenario } from '../engine/swarmScenarios';
import { pushSwarmTelemetry, useSwarmStore } from '../store/useSwarmStore';
import type {
  SwarmCameraPreset,
  SwarmRobotId,
  SwarmScenarioId,
} from '../types/robotics';
import { buildIndustrialEnvRT } from './lightingEnv';
import {
  MM,
  createRobotMeshRig,
  createSharedRobotAssets,
  type RobotMeshRig,
  type SharedRobotAssets,
} from './robotMesh';
import {
  createBrushedMetalMaps,
  createContactShadowTexture,
  createConveyorBeltMaps,
  createEpoxyFloorMaps,
  createHazardStripeTexture,
  createHotRolledSteelMaps,
  createPalletWoodTexture,
  createPolymerMaps,
  createWaypointLabelSprite,
} from './textures';
import { ProcessEffectsRig } from './weldingEffects';

const FLOOR_Z = -420 * MM;

const OVERVIEW_CAM = { pos: new THREE.Vector3(0.64, -2.78, 1.74), target: new THREE.Vector3(0.04, 0.04, 0.14) };

export class SwarmCellSceneController {
  private container: HTMLElement;
  private renderer: THREE.WebGLRenderer;
  private composer: EffectComposer;
  private bloomPass: UnrealBloomPass;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private orbit: OrbitControls;
  private pmrem: THREE.PMREMGenerator;
  private envRT: THREE.WebGLRenderTarget;
  private resizeObserver: ResizeObserver;

  private sharedAssets: SharedRobotAssets;
  private engine: SwarmEngine;
  private activeScenarioId: SwarmScenarioId;
  private onSnapshot: (snap: SwarmEngineSnapshot) => void;

  private robots: Record<SwarmRobotId, { holder: THREE.Group; rig: RobotMeshRig; fx: ProcessEffectsRig }>;
  private pathLinesGroup = new THREE.Group();
  private zonesGroup = new THREE.Group();
  private zoneMeshes = new Map<string, { fill: THREE.Mesh; ring: THREE.LineLoop; cyl: THREE.Mesh }>();

  // Cell props
  private conveyorGroup = new THREE.Group();
  private beltMaps: ReturnType<typeof createConveyorBeltMaps>;
  private rollersInst!: THREE.InstancedMesh;
  private rollerAngles = 0;
  private sensorLedMat!: THREE.MeshStandardMaterial;
  private sensorBeamMat!: THREE.LineBasicMaterial;
  private rotaryGroup = new THREE.Group();
  private rotaryPlatter!: THREE.Group;
  private weldFixtureGroup = new THREE.Group();
  private palletOutGroup = new THREE.Group();
  private safetyFenceGroup = new THREE.Group();
  private workpiecesGroup = new THREE.Group();
  private wpPool: THREE.Mesh[] = [];

  // Andon tower lights
  private andonGreen!: THREE.MeshStandardMaterial;
  private andonAmber!: THREE.MeshStandardMaterial;
  private andonRed!: THREE.MeshStandardMaterial;

  // Texture packs to dispose cleanly
  private floorMaps: ReturnType<typeof createEpoxyFloorMaps>;
  private brushedMaps: ReturnType<typeof createBrushedMetalMaps>;
  private polymerMaps: ReturnType<typeof createPolymerMaps>;
  private steelMaps: ReturnType<typeof createHotRolledSteelMaps>;
  private hazardTex: THREE.CanvasTexture;
  private woodTex: THREE.CanvasTexture;
  private aoTex: THREE.CanvasTexture;

  // Camera transitions
  private cameraPreset: SwarmCameraPreset = 'overview';
  private lastCamSeq = 0;
  private camTween: {
    startPos: THREE.Vector3;
    endPos: THREE.Vector3;
    startTarget: THREE.Vector3;
    endTarget: THREE.Vector3;
    elapsed: number;
    duration: number;
  } | null = null;

  // Frame loop & FPS meter
  private rafId: number | null = null;
  private lastTs = 0;
  private fpsAccum = 0;
  private fpsFrames = 0;
  private currentFps = 60;
  private lastUiReportMs = 0;
  private lastTelemetryMs = 0;
  private disposed = false;

  constructor(container: HTMLElement, onSnapshot: (snap: SwarmEngineSnapshot) => void) {
    this.container = container;
    this.onSnapshot = onSnapshot;
    const width = Math.max(container.clientWidth, 1);
    const height = Math.max(container.clientHeight, 1);

    this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.setSize(width, height);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    container.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x1f242c);
    this.scene.fog = new THREE.Fog(0x1f242c, 6.5, 16.5);

    this.pmrem = new THREE.PMREMGenerator(this.renderer);
    this.pmrem.compileEquirectangularShader();
    this.envRT = buildIndustrialEnvRT(this.pmrem, 'hall');
    this.scene.environment = this.envRT.texture;

    this.camera = new THREE.PerspectiveCamera(38, width / height, 0.03, 40);
    this.camera.up.set(0, 0, 1);
    this.camera.position.copy(OVERVIEW_CAM.pos);

    // Subtle selective bloom (arc core & Andon lenses only, zero glare wash)
    this.composer = new EffectComposer(this.renderer);
    this.composer.addPass(new RenderPass(this.scene, this.camera));
    this.bloomPass = new UnrealBloomPass(new THREE.Vector2(width, height), 0.14, 0.24, 1.55);
    this.composer.addPass(this.bloomPass);
    this.composer.addPass(new OutputPass());

    this.orbit = new OrbitControls(this.camera, this.renderer.domElement);
    this.orbit.target.copy(OVERVIEW_CAM.target);
    this.orbit.enableDamping = true;
    this.orbit.dampingFactor = 0.065;
    this.orbit.minDistance = 0.45;
    this.orbit.maxDistance = 7.2;
    this.orbit.maxPolarAngle = Math.PI * 0.495;
    this.orbit.addEventListener('start', () => {
      this.camTween = null;
      if (this.cameraPreset !== 'orbit') {
        this.cameraPreset = 'orbit';
      }
    });
    this.orbit.update();

    // Industrial hall lighting: overhead key + cool fill + warm rim light
    const hemi = new THREE.HemisphereLight(0xdce6f2, 0x1e232a, 0.58);
    hemi.position.set(0, 0, 4.5);
    this.scene.add(hemi);

    const key = new THREE.DirectionalLight(0xfff6ea, 2.05);
    key.position.set(2.4, -2.1, 4.1);
    key.castShadow = true;
    key.shadow.mapSize.set(2048, 2048);
    key.shadow.camera.near = 0.6;
    key.shadow.camera.far = 11.5;
    key.shadow.camera.left = -2.2;
    key.shadow.camera.right = 2.2;
    key.shadow.camera.top = 2.0;
    key.shadow.camera.bottom = -2.0;
    key.shadow.bias = -0.0003;
    key.shadow.normalBias = 0.02;
    this.scene.add(key);

    const fill = new THREE.DirectionalLight(0xa3c6f0, 0.62);
    fill.position.set(-2.5, 2.4, 2.1);
    this.scene.add(fill);

    const rim = new THREE.DirectionalLight(0xffd7b0, 0.86);
    rim.position.set(-2.2, -1.8, 2.3);
    this.scene.add(rim);

    // Shared procedural PBR texture assets across all 4 robots & cell!
    this.sharedAssets = createSharedRobotAssets();
    this.floorMaps = createEpoxyFloorMaps('hall');
    this.brushedMaps = createBrushedMetalMaps();
    this.polymerMaps = createPolymerMaps();
    this.steelMaps = createHotRolledSteelMaps();
    this.beltMaps = createConveyorBeltMaps();
    this.hazardTex = createHazardStripeTexture();
    this.woodTex = createPalletWoodTexture();
    this.aoTex = createContactShadowTexture();

    const store = useSwarmStore.getState();
    this.activeScenarioId = store.scenarioId;
    const scenario = getSwarmScenario(this.activeScenarioId);
    this.engine = new SwarmEngine(scenario);

    this.buildFloorAndPerimeter();
    this.buildConveyor();
    this.buildRotaryTable();
    this.buildWeldFixture();
    this.buildOutfeedPalletAndScaleProps();
    this.buildSafetyFence();
    this.buildAndonTower();

    // Build shared workpiece pool (up to 16 parts)
    const wpGeo = new THREE.BoxGeometry(1, 1, 1);
    for (let i = 0; i < 16; i++) {
      const m = new THREE.Mesh(
        wpGeo,
        new THREE.MeshStandardMaterial({ color: 0x94a3b8, metalness: 0.72, roughness: 0.34 }),
      );
      m.castShadow = true;
      m.receiveShadow = true;
      m.visible = false;
      this.workpiecesGroup.add(m);
      this.wpPool.push(m);
    }
    this.scene.add(this.workpiecesGroup);

    // Build all 4 synchronized KR-6 robots sharing textures/assets!
    this.robots = {} as SwarmCellSceneController['robots'];
    const riserGeo = new THREE.BoxGeometry(0.35, 0.35, Math.abs(FLOOR_Z));
    const flangeGeo = new THREE.BoxGeometry(0.44, 0.44, 0.022);
    const riserMat = new THREE.MeshStandardMaterial({
      color: 0x1e232b,
      metalness: 0.42,
      roughness: 0.46,
      bumpMap: this.brushedMaps.bumpMap,
      bumpScale: 0.0004,
    });
    const trimMatBase = new THREE.MeshStandardMaterial({
      color: 0xe85d04,
      metalness: 0.15,
      roughness: 0.4,
    });

    for (const base of scenario.robots) {
      const holder = new THREE.Group();
      holder.position.set(base.basePositionMm[0] * MM, base.basePositionMm[1] * MM, base.basePositionMm[2] * MM);
      holder.rotation.z = base.baseYawRad;

      // Steel floor-mounted pedestal riser (top strictly flush at Z = 0)
      const riser = new THREE.Mesh(riserGeo, riserMat);
      riser.position.z = FLOOR_Z / 2;
      riser.castShadow = true;
      riser.receiveShadow = true;
      const flange = new THREE.Mesh(flangeGeo, riserMat);
      flange.position.z = FLOOR_Z + 0.011;
      const accentBand = new THREE.Mesh(
        new THREE.BoxGeometry(0.358, 0.358, 0.018),
        trimMatBase.clone(),
      );
      (accentBand.material as THREE.MeshStandardMaterial).color.set(base.accentHex);
      accentBand.position.z = -0.04;
      const ao = new THREE.Mesh(
        new THREE.PlaneGeometry(0.68, 0.68),
        new THREE.MeshBasicMaterial({ map: this.aoTex, transparent: true, depthWrite: false, opacity: 0.62 }),
      );
      ao.position.z = FLOOR_Z + 0.001;

      // Station badge sprite pinned cleanly on pedestal riser
      const badge = createWaypointLabelSprite(base.id, base.accentHex);
      badge.position.set(0, 0, -0.15);
      badge.scale.set(0.11, 0.11, 1);

      const rig = createRobotMeshRig({ isGhost: false, sharedAssets: this.sharedAssets });
      const fx = new ProcessEffectsRig();
      this.scene.add(fx.root);

      holder.add(riser, flange, accentBand, ao, rig.root, badge);
      this.scene.add(holder);
      this.robots[base.id] = { holder, rig, fx };
    }

    this.scene.add(this.pathLinesGroup, this.zonesGroup);
    this.rebuildScenarioOverlays(scenario);

    const initSnap = this.engine.getSnapshot();
    this.onSnapshot(initSnap);

    this.resizeObserver = new ResizeObserver(() => this.handleResize());
    this.resizeObserver.observe(this.container);
    this.lastTs = performance.now();
    this.tick(this.lastTs);
  }

  public getEngine(): SwarmEngine {
    return this.engine;
  }

  public setManualJointDeg(id: SwarmRobotId, index: number, deg: number): void {
    this.engine.setManualJointDeg(id, index, deg);
    this.onSnapshot(this.engine.getSnapshot());
  }

  public resetCycle(): void {
    this.engine.reset();
    this.onSnapshot(this.engine.getSnapshot());
  }

  private buildFloorAndPerimeter(): void {
    const floorMat = new THREE.MeshStandardMaterial({
      map: this.floorMaps.map,
      roughnessMap: this.floorMaps.roughnessMap,
      bumpMap: this.floorMaps.bumpMap,
      bumpScale: 0.0022,
      roughness: 0.92,
      metalness: 0.05,
    });
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(32, 32), floorMat);
    floor.position.z = FLOOR_Z;
    floor.receiveShadow = true;
    this.scene.add(floor);

    // Painted yellow-black hazard zone perimeter enclosing the 4-robot cell
    const hazardMat = new THREE.MeshStandardMaterial({
      map: this.hazardTex,
      roughness: 0.84,
      metalness: 0.04,
    });
    const hzW = 2.94, hzD = 2.16, hzThick = 0.072;
    const mkBar = (w: number, d: number, x: number, y: number, rz = 0) => {
      const b = new THREE.Mesh(new THREE.PlaneGeometry(w, d), hazardMat);
      b.position.set(x, y, FLOOR_Z + 0.0014);
      b.rotation.z = rz;
      b.receiveShadow = true;
      return b;
    };
    this.scene.add(
      mkBar(hzW, hzThick, 0.04, hzD / 2),
      mkBar(hzW, hzThick, 0.04, -hzD / 2),
      mkBar(hzD, hzThick, 0.04 - hzW / 2, 0, Math.PI / 2),
      mkBar(hzD, hzThick, 0.04 + hzW / 2, 0, Math.PI / 2),
    );
  }

  private buildConveyor(): void {
    const frameMat = new THREE.MeshStandardMaterial({
      color: 0xaab3bf,
      metalness: 0.86,
      roughness: 1.0,
      roughnessMap: this.brushedMaps.roughnessMap,
      bumpMap: this.brushedMaps.bumpMap,
      bumpScale: 0.0005,
    });
    const darkMat = new THREE.MeshStandardMaterial({ color: 0x1a1e24, metalness: 0.65, roughness: 0.42 });
    const beltMat = new THREE.MeshStandardMaterial({
      map: this.beltMaps.map,
      bumpMap: this.beltMaps.bumpMap,
      bumpScale: 0.0028,
      roughness: 0.85,
      metalness: 0.05,
    });

    const len = 2.48, w = 0.24, beltTopZ = 0.018;
    // Rotate belt texture so traction cleats run across conveyor X travel
    this.beltMaps.map.rotation = Math.PI / 2;
    this.beltMaps.map.repeat.set(1, 7);
    this.beltMaps.bumpMap.rotation = Math.PI / 2;
    this.beltMaps.bumpMap.repeat.set(1, 7);

    const belt = new THREE.Mesh(new THREE.BoxGeometry(len, w, 0.012), beltMat);
    belt.position.set(0, 0, beltTopZ - 0.006);
    belt.receiveShadow = true;
    belt.castShadow = true;
    this.conveyorGroup.add(belt);

    // Side extrusion rails
    for (const sy of [-1, 1]) {
      const rail = new THREE.Mesh(new THREE.BoxGeometry(len + 0.04, 0.022, 0.058), frameMat);
      rail.position.set(0, sy * (w / 2 + 0.012), 0.005);
      rail.castShadow = true;
      rail.receiveShadow = true;
      this.conveyorGroup.add(rail);
    }

    // Instanced chrome support rollers (14x along belt underside/ends)
    const rGeo = new THREE.CylinderGeometry(0.016, 0.016, w + 0.01, 16);
    const chromeMat = new THREE.MeshStandardMaterial({ color: 0xdce2e9, metalness: 0.9, roughness: 0.2 });
    this.rollersInst = new THREE.InstancedMesh(rGeo, chromeMat, 14);
    this.conveyorGroup.add(this.rollersInst);
    this.updateRollers(0);

    // Floor support legs (4 pairs)
    const legGeo = new THREE.BoxGeometry(0.044, 0.044, Math.abs(FLOOR_Z) - 0.016);
    for (const lx of [-1.05, -0.35, 0.35, 1.05]) {
      for (const sy of [-1, 1]) {
        const leg = new THREE.Mesh(legGeo, darkMat);
        leg.position.set(lx, sy * (w / 2 + 0.012), FLOOR_Z / 2 - 0.008);
        leg.castShadow = true;
        this.conveyorGroup.add(leg);
      }
    }

    // Photoelectric sensor arch near infeed pick point X = -0.48 m
    const archX = -0.48;
    for (const sy of [-1, 1]) {
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.02, 0.11), darkMat);
      post.position.set(archX, sy * (w / 2 + 0.026), 0.055);
      this.conveyorGroup.add(post);
    }
    this.sensorLedMat = new THREE.MeshStandardMaterial({
      color: 0xef4444,
      emissive: 0xef4444,
      emissiveIntensity: 2.0,
      toneMapped: false,
    });
    this.sensorBeamMat = new THREE.LineBasicMaterial({ color: 0xef4444, transparent: true, opacity: 0.65 });
    const led = new THREE.Mesh(new THREE.SphereGeometry(0.007, 10, 10), this.sensorLedMat);
    led.position.set(archX, -(w / 2 + 0.026), 0.112);
    const beam = new THREE.Line(
      new THREE.BufferGeometry().setFromPoints([
        new THREE.Vector3(archX, -(w / 2 + 0.02), 0.068),
        new THREE.Vector3(archX, w / 2 + 0.02, 0.068),
      ]),
      this.sensorBeamMat,
    );
    this.conveyorGroup.add(led, beam);

    // AO shadow under conveyor
    const cAo = new THREE.Mesh(
      new THREE.PlaneGeometry(2.7, 0.56),
      new THREE.MeshBasicMaterial({ map: this.aoTex, transparent: true, depthWrite: false, opacity: 0.48 }),
    );
    cAo.position.set(0, 0, FLOOR_Z + 0.001);
    this.conveyorGroup.add(cAo);
    this.scene.add(this.conveyorGroup);
  }

  private updateRollers(rotRad: number): void {
    const dummy = new THREE.Object3D();
    for (let i = 0; i < 14; i++) {
      const x = -1.24 + (i / 13) * 2.48;
      dummy.position.set(x, 0, 0.002);
      dummy.rotation.set(0, rotRad, 0);
      dummy.updateMatrix();
      this.rollersInst.setMatrixAt(i, dummy.matrix);
    }
    this.rollersInst.instanceMatrix.needsUpdate = true;
  }

  private buildRotaryTable(): void {
    const baseMat = new THREE.MeshStandardMaterial({ color: 0x1e2228, metalness: 0.58, roughness: 0.42 });
    const topMat = new THREE.MeshStandardMaterial({
      color: 0x67717e,
      metalness: 0.82,
      roughness: 1.0,
      roughnessMap: this.brushedMaps.roughnessMap,
    });
    const colGeo = new THREE.CylinderGeometry(0.11, 0.13, Math.abs(FLOOR_Z) + 0.02, 28);
    colGeo.rotateX(Math.PI / 2);
    const col = new THREE.Mesh(colGeo, baseMat);
    col.position.z = FLOOR_Z / 2 + 0.01;
    col.castShadow = true;
    this.rotaryGroup.add(col);

    this.rotaryPlatter = new THREE.Group();
    this.rotaryPlatter.position.z = 0.028;
    const platGeo = new THREE.CylinderGeometry(0.165, 0.172, 0.02, 36);
    platGeo.rotateX(Math.PI / 2);
    const platter = new THREE.Mesh(platGeo, topMat);
    platter.castShadow = true;
    platter.receiveShadow = true;
    this.rotaryPlatter.add(platter);

    const tickMat = new THREE.MeshBasicMaterial({ color: 0xe85d04 });
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2;
      const tk = new THREE.Mesh(new THREE.BoxGeometry(0.036, 0.008, 0.003), i === 0 ? tickMat : baseMat);
      tk.position.set(Math.cos(a) * 0.13, Math.sin(a) * 0.13, 0.011);
      tk.rotation.z = a;
      this.rotaryPlatter.add(tk);
    }
    this.rotaryGroup.add(this.rotaryPlatter);
    this.scene.add(this.rotaryGroup);
  }

  private buildWeldFixture(): void {
    const steelMat = new THREE.MeshStandardMaterial({
      map: this.steelMaps.map,
      roughnessMap: this.steelMaps.roughnessMap,
      roughness: 1.0,
      metalness: 0.78,
    });
    const darkMat = new THREE.MeshStandardMaterial({ color: 0x1e2228, metalness: 0.65, roughness: 0.42 });
    const ped = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.36, Math.abs(FLOOR_Z)), darkMat);
    ped.position.z = FLOOR_Z / 2;
    ped.castShadow = true;
    ped.receiveShadow = true;
    const plate = new THREE.Mesh(new THREE.BoxGeometry(0.64, 0.42, 0.028), steelMat);
    plate.position.z = 0.014;
    plate.receiveShadow = true;
    plate.castShadow = true;

    // Automotive chassis frame rails sub-assembly being welded by R1–R4
    const chassisMat = new THREE.MeshStandardMaterial({ color: 0x525b66, metalness: 0.82, roughness: 0.34 });
    for (const sy of [-0.11, 0.11]) {
      const beam = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.036, 0.09), chassisMat);
      beam.position.set(0, sy, 0.074);
      beam.castShadow = true;
      beam.receiveShadow = true;
      this.weldFixtureGroup.add(beam);
    }
    for (const sx of [-0.19, 0, 0.19]) {
      const cross = new THREE.Mesh(new THREE.BoxGeometry(0.034, 0.24, 0.075), chassisMat);
      cross.position.set(sx, 0, 0.068);
      cross.castShadow = true;
      this.weldFixtureGroup.add(cross);
    }
    this.weldFixtureGroup.add(ped, plate);
    this.weldFixtureGroup.visible = false;
    this.scene.add(this.weldFixtureGroup);
  }

  private buildOutfeedPalletAndScaleProps(): void {
    const darkMat = new THREE.MeshStandardMaterial({ color: 0x1e2228, metalness: 0.55, roughness: 0.44 });
    const aluMat = new THREE.MeshStandardMaterial({ color: 0xbac2cc, metalness: 0.85, roughness: 0.28 });
    const woodMat = new THREE.MeshStandardMaterial({ map: this.woodTex, roughness: 0.88, metalness: 0.02 });

    // Outfeed station stand under pallet plate at (+0.85, -0.34, 0)
    const stand = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.28, Math.abs(FLOOR_Z)), darkMat);
    stand.position.set(0.85, -0.34, FLOOR_Z / 2);
    stand.castShadow = true;
    const plate = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.32, 0.014), aluMat);
    plate.position.set(0.85, -0.34, 0.007);
    plate.receiveShadow = true;
    this.palletOutGroup.add(stand, plate);
    this.scene.add(this.palletOutGroup);

    // Background wooden Euro pallet + KLT crate for factory scale
    const ep = new THREE.Group();
    ep.position.set(1.06, 0.72, FLOOR_Z);
    ep.rotation.z = -0.18;
    for (const sy of [-0.18, 0, 0.18]) {
      const skid = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.06, 0.02), woodMat);
      skid.position.set(0, sy, 0.01);
      ep.add(skid);
    }
    for (let i = 0; i < 4; i++) {
      const plank = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.08, 0.018), woodMat);
      plank.position.set(0, -0.165 + i * 0.11, 0.08);
      plank.receiveShadow = true;
      ep.add(plank);
    }
    const crate = new THREE.Mesh(
      new THREE.BoxGeometry(0.28, 0.22, 0.18),
      new THREE.MeshStandardMaterial({ color: 0x2c3f55, roughness: 0.72, metalness: 0.08 }),
    );
    crate.position.set(-0.08, 0, 0.178);
    crate.castShadow = true;
    const crate2 = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.15, 0.1), aluMat);
    crate2.position.set(0.16, 0.04, 0.138);
    crate2.castShadow = true;
    ep.add(crate, crate2);
    this.scene.add(ep);
  }

  private buildSafetyFence(): void {
    const postMat = new THREE.MeshStandardMaterial({ color: 0x262c34, metalness: 0.6, roughness: 0.44 });
    const panelMat = new THREE.MeshPhysicalMaterial({
      color: 0xcbd5e1,
      transparent: true,
      opacity: 0.08,
      roughness: 0.2,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const edgeMat = new THREE.LineBasicMaterial({ color: 0x64748b, transparent: true, opacity: 0.42 });

    const h = 1.18;
    const x0 = -1.42, x1 = 1.5, y0 = -1.04, y1 = 1.04;
    const postGeo = new THREE.BoxGeometry(0.036, 0.036, h);

    // Posts along rear (+Y), left (-X), right (+X) — FRONT (-Y) intentionally OPEN!
    const postCoords: Array<[number, number]> = [
      [x0, y0], [x0, 0], [x0, y1],
      [-0.45, y1], [0.52, y1],
      [x1, y1], [x1, 0], [x1, y0],
    ];
    for (const [px, py] of postCoords) {
      const p = new THREE.Mesh(postGeo, postMat);
      p.position.set(px, py, FLOOR_Z + h / 2);
      p.castShadow = true;
      this.safetyFenceGroup.add(p);
    }

    const addPanel = (w: number, cx: number, cy: number, rz: number) => {
      const geo = new THREE.PlaneGeometry(w, h - 0.12);
      const mesh = new THREE.Mesh(geo, panelMat);
      mesh.position.set(cx, cy, FLOOR_Z + h / 2 + 0.04);
      mesh.rotation.x = Math.PI / 2;
      mesh.rotation.y = rz;
      mesh.add(new THREE.LineSegments(new THREE.EdgesGeometry(geo), edgeMat));
      this.safetyFenceGroup.add(mesh);
    };

    // Rear 3 bays
    addPanel(x1 - x0, (x0 + x1) / 2, y1, 0);
    // Left & right side bays
    addPanel(y1 - y0, x0, 0, Math.PI / 2);
    addPanel(y1 - y0, x1, 0, Math.PI / 2);
    this.scene.add(this.safetyFenceGroup);
  }

  private buildAndonTower(): void {
    const group = new THREE.Group();
    group.position.set(-1.38, 0.98, FLOOR_Z);
    const mastMat = new THREE.MeshStandardMaterial({ color: 0x94a3b8, metalness: 0.85, roughness: 0.28 });
    const darkMat = new THREE.MeshStandardMaterial({ color: 0x1e2228, metalness: 0.55, roughness: 0.4 });
    const mastGeo = new THREE.CylinderGeometry(0.018, 0.018, 0.96, 16);
    mastGeo.rotateX(Math.PI / 2);
    const mast = new THREE.Mesh(mastGeo, mastMat);
    mast.position.z = 0.48;
    mast.castShadow = true;
    const baseGeo = new THREE.CylinderGeometry(0.068, 0.075, 0.02, 20);
    baseGeo.rotateX(Math.PI / 2);
    const base = new THREE.Mesh(baseGeo, darkMat);
    base.position.z = 0.01;

    const mkLens = (col: number, z: number) => {
      const mat = new THREE.MeshStandardMaterial({
        color: col,
        emissive: col,
        emissiveIntensity: 0.0,
        transparent: true,
        opacity: 0.35,
        roughness: 0.25,
        toneMapped: false,
      });
      const g = new THREE.CylinderGeometry(0.036, 0.036, 0.056, 24);
      g.rotateX(Math.PI / 2);
      const m = new THREE.Mesh(g, mat);
      m.position.z = z;
      group.add(m);
      return mat;
    };
    this.andonGreen = mkLens(0x22c55e, 0.99);
    this.andonAmber = mkLens(0xf59e0b, 1.05);
    this.andonRed = mkLens(0xef4444, 1.11);
    const capGeo = new THREE.CylinderGeometry(0.036, 0.036, 0.018, 24);
    capGeo.rotateX(Math.PI / 2);
    const cap = new THREE.Mesh(capGeo, darkMat);
    cap.position.z = 1.15;

    group.add(mast, base, cap);
    this.scene.add(group);
  }

  private rebuildScenarioOverlays(scenario: ReturnType<typeof getSwarmScenario>): void {
    // Clear previous trajectory loops
    while (this.pathLinesGroup.children.length > 0) {
      const c = this.pathLinesGroup.children[0]!;
      this.pathLinesGroup.remove(c);
      if (c instanceof THREE.Line) {
        c.geometry.dispose();
        (c.material as THREE.Material).dispose();
      }
    }
    for (const base of scenario.robots) {
      const pts = this.engine.sampleWorldCyclePath(base.id, 56);
      const vecs = pts.map((p) => new THREE.Vector3(p[0] * MM, p[1] * MM, p[2] * MM));
      const geo = new THREE.BufferGeometry().setFromPoints(vecs);
      const mat = new THREE.LineBasicMaterial({ color: base.accentHex, transparent: true, opacity: 0.55 });
      this.pathLinesGroup.add(new THREE.Line(geo, mat));
    }

    // Clear previous collision zone rings
    this.zoneMeshes.clear();
    while (this.zonesGroup.children.length > 0) {
      const c = this.zonesGroup.children[0]!;
      this.zonesGroup.remove(c);
      c.traverse((o) => {
        if (o instanceof THREE.Mesh || o instanceof THREE.LineLoop) {
          o.geometry.dispose();
          (o.material as THREE.Material).dispose();
        }
      });
    }
    for (const z of scenario.sharedZones) {
      const rM = z.radiusMm * MM;
      const fillGeo = new THREE.CircleGeometry(rM, 40);
      const fill = new THREE.Mesh(
        fillGeo,
        new THREE.MeshBasicMaterial({ color: 0x22c55e, transparent: true, opacity: 0.1, depthWrite: false }),
      );
      fill.position.set(z.centerMm[0] * MM, z.centerMm[1] * MM, 0.004);

      const segs = 48;
      const ringPts: THREE.Vector3[] = [];
      for (let i = 0; i < segs; i++) {
        const a = (i / segs) * Math.PI * 2;
        ringPts.push(new THREE.Vector3(Math.cos(a) * rM, Math.sin(a) * rM, 0));
      }
      const ring = new THREE.LineLoop(
        new THREE.BufferGeometry().setFromPoints(ringPts),
        new THREE.LineBasicMaterial({ color: 0x22c55e, transparent: true, opacity: 0.72 }),
      );
      ring.position.set(z.centerMm[0] * MM, z.centerMm[1] * MM, 0.006);

      const cylGeo = new THREE.CylinderGeometry(rM, rM, 0.14, 32, 1, true);
      cylGeo.rotateX(Math.PI / 2);
      const cyl = new THREE.Mesh(
        cylGeo,
        new THREE.MeshBasicMaterial({ color: 0x22c55e, transparent: true, opacity: 0.06, side: THREE.DoubleSide, depthWrite: false }),
      );
      cyl.position.set(z.centerMm[0] * MM, z.centerMm[1] * MM, 0.07);

      this.zonesGroup.add(fill, ring, cyl);
      this.zoneMeshes.set(z.id, { fill, ring, cyl });
    }
  }

  private handleResize(): void {
    if (this.disposed) return;
    const w = Math.max(this.container.clientWidth, 1);
    const h = Math.max(this.container.clientHeight, 1);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
    this.composer.setSize(w, h);
    this.bloomPass.resolution.set(w, h);
  }

  private updateCamera(dtSec: number, snap: SwarmEngineSnapshot): void {
    const store = useSwarmStore.getState();
    if (store.cameraSeq !== this.lastCamSeq) {
      this.lastCamSeq = store.cameraSeq;
      this.cameraPreset = store.cameraPreset;
      if (this.cameraPreset === 'overview') {
        this.camTween = {
          startPos: this.camera.position.clone(),
          endPos: OVERVIEW_CAM.pos.clone(),
          startTarget: this.orbit.target.clone(),
          endTarget: OVERVIEW_CAM.target.clone(),
          elapsed: 0,
          duration: 0.6,
        };
      } else if (this.cameraPreset === 'tcp') {
        const active = snap.robots[store.activeRobotId];
        const tPos = new THREE.Vector3(
          active.worldTcpPosMm[0] * MM,
          active.worldTcpPosMm[1] * MM,
          active.worldTcpPosMm[2] * MM,
        );
        this.camTween = {
          startPos: this.camera.position.clone(),
          endPos: tPos.clone().add(new THREE.Vector3(0.46, -0.52, 0.34)),
          startTarget: this.orbit.target.clone(),
          endTarget: tPos,
          elapsed: 0,
          duration: 0.55,
        };
      } else if (this.cameraPreset === 'follow-r1') {
        this.camTween = null;
      }
    }

    if (this.cameraPreset === 'follow-r1') {
      const r1 = snap.robots.R1;
      const target = new THREE.Vector3(r1.worldTcpPosMm[0] * MM, r1.worldTcpPosMm[1] * MM, r1.worldTcpPosMm[2] * MM);
      const desiredPos = target.clone().add(new THREE.Vector3(0.68, -0.78, 0.52));
      const k = Math.min(1, dtSec * 4.2);
      this.camera.position.lerp(desiredPos, k);
      this.orbit.target.lerp(target, k);
    } else if (this.camTween) {
      this.camTween.elapsed += dtSec;
      const t = Math.min(1, this.camTween.elapsed / this.camTween.duration);
      const ease = 1 - Math.pow(1 - t, 3);
      this.camera.position.lerpVectors(this.camTween.startPos, this.camTween.endPos, ease);
      this.orbit.target.lerpVectors(this.camTween.startTarget, this.camTween.endTarget, ease);
      if (t >= 1) this.camTween = null;
    }
    this.orbit.update();
  }

  private tick = (nowMs: number): void => {
    if (this.disposed) return;
    this.rafId = requestAnimationFrame(this.tick);
    const dt = Math.min(0.05, Math.max(0.001, (nowMs - this.lastTs) / 1000));
    this.lastTs = nowMs;

    // FPS tracking
    this.fpsAccum += dt;
    this.fpsFrames += 1;
    if (this.fpsAccum >= 0.4) {
      this.currentFps = Math.round(this.fpsFrames / this.fpsAccum);
      this.fpsAccum = 0;
      this.fpsFrames = 0;
    }

    const store = useSwarmStore.getState();
    if (store.scenarioId !== this.activeScenarioId) {
      this.activeScenarioId = store.scenarioId;
      const sc = getSwarmScenario(this.activeScenarioId);
      this.engine.setScenario(sc);
      this.rebuildScenarioOverlays(sc);
    }

    const scenario = getSwarmScenario(this.activeScenarioId);
    const snap = this.engine.step(dt, store.speedPercent, !store.playing, store.eStopActive);

    // Update visibility toggles
    this.conveyorGroup.visible = scenario.showConveyor;
    this.rotaryGroup.visible = scenario.showRotaryTable;
    this.weldFixtureGroup.visible = scenario.showWeldFixture;
    this.palletOutGroup.visible = scenario.showPalletOut;
    this.safetyFenceGroup.visible = store.showSafetyFence;
    this.pathLinesGroup.visible = store.showTrajectoryPaths;
    this.zonesGroup.visible = store.showCollisionZones;

    // Animate conveyor & rollers & sensor LED
    if (scenario.showConveyor && store.playing && !store.eStopActive) {
      const rate = dt * 0.42 * (store.speedPercent / 100);
      this.beltMaps.map.offset.y -= rate * 2.1;
      this.beltMaps.bumpMap.offset.y -= rate * 2.1;
      this.rollerAngles += rate * 10;
      this.updateRollers(this.rollerAngles);
    }
    if (scenario.showConveyor) {
      const col = snap.sensorTriggered ? 0x22c55e : 0xef4444;
      this.sensorLedMat.color.setHex(col);
      this.sensorLedMat.emissive.setHex(col);
      this.sensorBeamMat.color.setHex(col);
    }
    if (scenario.showRotaryTable) {
      this.rotaryPlatter.rotation.z = snap.rotaryAngleRad;
    }

    // Update Andon tower stack lights (green RUN / amber INTERLOCK or PAUSED / red E-STOP)
    const isErr = snap.cellStatus === 'E-STOP';
    const isWarn = snap.cellStatus === 'INTERLOCK' || snap.cellStatus === 'PAUSED';
    const isRun = snap.cellStatus === 'RUNNING';
    this.andonRed.emissiveIntensity = isErr ? 2.6 : 0.0;
    this.andonRed.opacity = isErr ? 1.0 : 0.32;
    this.andonAmber.emissiveIntensity = isWarn ? 2.3 : 0.0;
    this.andonAmber.opacity = isWarn ? 1.0 : 0.32;
    this.andonGreen.emissiveIntensity = isRun ? 2.1 : 0.0;
    this.andonGreen.opacity = isRun ? 1.0 : 0.32;

    // Update shared collision zone overlay colors (green / amber / red)
    for (const z of snap.sharedZones) {
      const zm = this.zoneMeshes.get(z.id);
      if (!zm) continue;
      const col = z.state === 'interlock' ? 0xef4444 : z.state === 'occupied' ? 0xf59e0b : 0x22c55e;
      (zm.fill.material as THREE.MeshBasicMaterial).color.setHex(col);
      (zm.fill.material as THREE.MeshBasicMaterial).opacity = z.state === 'interlock' ? 0.2 : z.state === 'occupied' ? 0.14 : 0.07;
      (zm.ring.material as THREE.LineBasicMaterial).color.setHex(col);
      (zm.cyl.material as THREE.MeshBasicMaterial).color.setHex(col);
      (zm.cyl.material as THREE.MeshBasicMaterial).opacity = z.state === 'interlock' ? 0.12 : 0.05;
    }

    // Update all 4 synchronized KR-6 robots
    const emptySet = new Set<string>();
    for (const id of ['R1', 'R2', 'R3', 'R4'] as SwarmRobotId[]) {
      const rState = snap.robots[id];
      const entry = this.robots[id];
      const fk = computeForwardKinematics(rState.jointsRad, TOOLS[rState.toolId].tcpOffsetZ);
      entry.holder.updateMatrixWorld(true);
      entry.rig.tcpAxes.visible = store.activeRobotId === id;
      entry.rig.updateFromFK(fk, rState.jointsRad[0], {
        gripperOpenFactor: rState.gripperOpenFactor,
        activeToolId: rState.toolId,
        toolOn: rState.toolOn,
        statusCode: rState.statusCode,
        isMoving: rState.status === 'RUNNING',
        theme: id === 'R2' || id === 'R3' ? 'graphite' : 'orange',
        collidingLinks: emptySet,
      });
      entry.fx.updateSparks(dt, rState.toolOn && rState.toolId === 'welder', rState.worldTcpPosMm);
    }

    // Update pooled workpieces
    for (let i = 0; i < this.wpPool.length; i++) {
      const mesh = this.wpPool[i]!;
      const wp = snap.workpieces[i];
      if (!wp) {
        mesh.visible = false;
        continue;
      }
      mesh.visible = true;
      mesh.position.set(wp.positionMm[0] * MM, wp.positionMm[1] * MM, wp.positionMm[2] * MM);
      mesh.scale.set(wp.sizeMm[0] * MM, wp.sizeMm[1] * MM, wp.sizeMm[2] * MM);
      mesh.rotation.set(0, 0, wp.rotationZ);
      (mesh.material as THREE.MeshStandardMaterial).color.set(wp.color);
    }

    this.updateCamera(dt, snap);
    this.composer.render();

    // Push telemetry buffer (~10 Hz)
    if (nowMs - this.lastTelemetryMs >= 100) {
      this.lastTelemetryMs = nowMs;
      pushSwarmTelemetry(
        {
          tcpSpeeds: {
            R1: snap.robots.R1.tcpSpeedMmPerSec,
            R2: snap.robots.R2.tcpSpeedMmPerSec,
            R3: snap.robots.R3.tcpSpeedMmPerSec,
            R4: snap.robots.R4.tcpSpeedMmPerSec,
          },
          peakLoads: {
            R1: snap.robots.R1.peakLoadPercent,
            R2: snap.robots.R2.peakLoadPercent,
            R3: snap.robots.R3.peakLoadPercent,
            R4: snap.robots.R4.peakLoadPercent,
          },
        },
        0.1,
      );
    }

    // Push throttled snapshot to React UI (~10 Hz)
    if (nowMs - this.lastUiReportMs >= 100) {
      this.lastUiReportMs = nowMs;
      store.setRuntimeStats(snap.cellStatus, snap.cycleTimeSec, this.currentFps);
      this.onSnapshot(snap);
    }
  };

  public dispose(): void {
    this.disposed = true;
    if (this.rafId !== null) cancelAnimationFrame(this.rafId);
    this.resizeObserver.disconnect();
    this.orbit.dispose();
    for (const id of ['R1', 'R2', 'R3', 'R4'] as SwarmRobotId[]) {
      this.robots[id].rig.dispose();
      this.robots[id].fx.dispose();
    }
    this.sharedAssets.dispose();
    this.floorMaps.dispose();
    this.brushedMaps.dispose();
    this.polymerMaps.dispose();
    this.steelMaps.dispose();
    this.beltMaps.dispose();
    this.hazardTex.dispose();
    this.woodTex.dispose();
    this.aoTex.dispose();
    this.envRT.dispose();
    this.pmrem.dispose();
    this.composer.dispose();
    this.renderer.dispose();
    if (this.renderer.domElement.parentElement === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}
