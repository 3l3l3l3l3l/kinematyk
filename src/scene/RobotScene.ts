import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { TransformControls } from 'three/examples/jsm/controls/TransformControls.js';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import {
  type Quat,
  type Vec3,
  type Vec6,
  MAX_TCP_REACH_MM,
  SHOULDER_HEIGHT_MM,
  TOOLS,
  buildBlendedPath,
  computeCIRCDurationSec,
  computeCircArc,
  computeForwardKinematics,
  computeLINDurationSec,
  computePTPDurationSec,
  degToRad,
  evaluateCircPoint,
  quatToRpy,
  radToDeg,
  rpyToQuat,
  sampleCIRCSegment,
  sampleLINSegment,
  samplePTPSegment,
  vec3Dist,
} from '../kinematics';
import { resolveStepJoints, useRobotStore } from '../store/useRobotStore';
import type { ProgramStep, ViewCameraPreset } from '../types/program';
import { createProCellAssets, type ProCellAssetsRig } from './cellAssetsPro';
import { createCellEnvironment, type CellEnvironmentRig } from './cellEnvironment';
import { disposeAllCustomGeometries, getCustomGeometry } from './customMeshRegistry';
import { buildIndustrialEnvRT, type LightingPreset } from './lightingEnv';
import { MM, createAxisTriad, createRobotMeshRig, type RobotMeshRig } from './robotMesh';
import { createWaypointLabelSprite } from './textures';
import { ProcessEffectsRig } from './weldingEffects';

export type GizmoMode = 'translate' | 'rotate';

interface ActiveSegmentRunner {
  stepIndex: number;
  type: ProgramStep['type'];
  elapsedSec: number;
  durationSec: number;
  startJoints: Vec6;
  endJoints: Vec6;
  startPosLocal: Vec3;
  viaPosLocal: Vec3;
  endPosLocal: Vec3;
  startQuat: Quat;
  endQuat: Quat;
  startE1: number;
  endE1: number;
  startE2: number;
  endE2: number;
  prevJoints: Vec6;
  singleStep: boolean;
  ioIndex?: number;
  ioValue?: 0 | 1;
}

const CAMERA_PRESETS: Record<'iso' | 'front' | 'side' | 'top', { pos: [number, number, number]; target: [number, number, number] }> = {
  iso: { pos: [1.46, -1.36, 0.96], target: [0.18, 0.08, 0.21] },
  front: { pos: [1.7, 0.1, 0.34], target: [0.22, 0.1, 0.26] },
  side: { pos: [0.28, -1.72, 0.34], target: [0.28, 0.15, 0.26] },
  top: { pos: [0.3, 0.1, 2.05], target: [0.3, 0.1, 0.1] },
};

export class RobotSceneController {
  private container: HTMLElement;
  private renderer: THREE.WebGLRenderer;
  private composer: EffectComposer;
  private bloomPass: UnrealBloomPass;
  private scene: THREE.Scene;
  private pmrem: THREE.PMREMGenerator;
  private envRT: THREE.WebGLRenderTarget;
  private hemiLight: THREE.HemisphereLight;
  private keyLight: THREE.DirectionalLight;
  private fillLight: THREE.DirectionalLight;
  private rimLight: THREE.DirectionalLight;
  private activeLighting: LightingPreset = 'hall';
  private activeQuality: 'high' | 'performance' = 'high';
  private camTween: {
    active: boolean;
    elapsed: number;
    duration: number;
    startPos: THREE.Vector3;
    endPos: THREE.Vector3;
    startTarget: THREE.Vector3;
    endTarget: THREE.Vector3;
  } | null = null;
  private camera: THREE.PerspectiveCamera;
  private pipCamera: THREE.PerspectiveCamera;
  private orbit: OrbitControls;
  private transform: TransformControls;
  private targetProxy: THREE.Object3D;
  private targetDot: THREE.Mesh;

  private cellEnv: CellEnvironmentRig;
  private proAssets: ProCellAssetsRig;
  private robot: RobotMeshRig;
  private ghostRobot: RobotMeshRig;
  private effects: ProcessEffectsRig;
  private baseAxes: THREE.Group;
  private workspaceGroup: THREE.Group;
  private trailGroup: THREE.Group;
  private programPathGroup: THREE.Group;
  private rrtGroup: THREE.Group;
  private workpiecesGroup: THREE.Group;
  private workpieceMeshes = new Map<string, { mesh: THREE.Mesh; shape: string; sizeKey: string }>();
  private obstaclesGroup: THREE.Group;
  private obstacleMeshes = new Map<string, { mesh: THREE.Mesh; sizeKey: string }>();

  private rafId: number | null = null;
  private lastTimestamp = 0;
  private lastTrailRef: unknown = null;
  private lastStepsRef: unknown = null;
  private lastRrtRef: unknown = null;
  private lastToolIdRef = '';
  private lastHoveredStep: number | null = null;
  private lastCameraSeq = 0;
  private lastStepForwardSeq = 0;
  private gizmoInternalUpdate = false;
  private activeGizmoTarget: 'tcp' | 'object' | null = null;
  private cameraMode: ViewCameraPreset = 'iso';
  private turntableAngle = -0.72;
  private runner: ActiveSegmentRunner | null = null;
  private loopStack: Array<{ startIdx: number; remaining: number }> = [];
  private resizeObserver: ResizeObserver;
  private raycaster = new THREE.Raycaster();
  private pointer = new THREE.Vector2();
  private keysPressed = new Set<string>();
  private prevGamepadButtons: boolean[] = [];
  private disposed = false;

  // WebM video recorder
  private mediaRecorder: MediaRecorder | null = null;
  private recordedChunks: Blob[] = [];
  private recordingListeners = new Set<(rec: boolean) => void>();

  // PiP distance readout listener
  private pipDistanceListeners = new Set<(distMm: number) => void>();
  private lastPipReportMs = 0;

  private gizmoMode: GizmoMode = 'translate';
  private onGizmoModeListeners = new Set<(m: GizmoMode) => void>();
  private onCameraModeListeners = new Set<(c: ViewCameraPreset) => void>();

  constructor(container: HTMLElement) {
    this.container = container;
    const width = Math.max(container.clientWidth, 1);
    const height = Math.max(container.clientHeight, 1);

    this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.setSize(width, height);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.05;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.autoClear = false;
    container.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x262c34);
    this.scene.fog = new THREE.Fog(0x262c34, 5.2, 13.5);

    this.pmrem = new THREE.PMREMGenerator(this.renderer);
    this.pmrem.compileEquirectangularShader();
    this.envRT = buildIndustrialEnvRT(this.pmrem, 'hall');
    this.scene.environment = this.envRT.texture;

    this.camera = new THREE.PerspectiveCamera(39, width / height, 0.02, 32);
    this.camera.up.set(0, 0, 1);
    this.camera.position.set(...CAMERA_PRESETS.iso.pos);

    this.pipCamera = new THREE.PerspectiveCamera(56, 212 / 136, 0.02, 10);

    // Restrained selective post-processing: blooms only HDR > 1.55 (welding arc & tiny LEDs)
    this.composer = new EffectComposer(this.renderer);
    this.composer.addPass(new RenderPass(this.scene, this.camera));
    this.bloomPass = new UnrealBloomPass(new THREE.Vector2(width, height), 0.14, 0.25, 1.55);
    this.composer.addPass(this.bloomPass);
    this.composer.addPass(new OutputPass());

    this.orbit = new OrbitControls(this.camera, this.renderer.domElement);
    this.orbit.target.set(...CAMERA_PRESETS.iso.target);
    this.orbit.enableDamping = true;
    this.orbit.dampingFactor = 0.06;
    this.orbit.minDistance = 0.35;
    this.orbit.maxDistance = 5.4;
    this.orbit.maxPolarAngle = Math.PI * 0.54;
    this.orbit.mouseButtons = { LEFT: THREE.MOUSE.ROTATE, MIDDLE: THREE.MOUSE.PAN, RIGHT: THREE.MOUSE.ROTATE };
    this.orbit.addEventListener('start', () => {
      if (this.camTween) this.camTween = null;
    });
    this.orbit.update();

    this.hemiLight = new THREE.HemisphereLight(0xdce6f2, 0x262c34, 0.62);
    this.hemiLight.position.set(0, 0, 3.5);
    this.scene.add(this.hemiLight);

    this.keyLight = new THREE.DirectionalLight(0xfff5e6, 2.05);
    this.keyLight.position.set(2.05, -1.75, 3.15);
    this.keyLight.castShadow = true;
    this.keyLight.shadow.mapSize.set(2048, 2048);
    this.keyLight.shadow.camera.near = 0.4;
    this.keyLight.shadow.camera.far = 8.4;
    this.keyLight.shadow.camera.left = -1.6;
    this.keyLight.shadow.camera.right = 1.7;
    this.keyLight.shadow.camera.top = 1.75;
    this.keyLight.shadow.camera.bottom = -1.5;
    this.keyLight.shadow.bias = -0.0003;
    this.keyLight.shadow.normalBias = 0.018;
    this.scene.add(this.keyLight);

    this.fillLight = new THREE.DirectionalLight(0xb8cde8, 0.58);
    this.fillLight.position.set(1.6, 2.2, 1.45);
    this.scene.add(this.fillLight);

    this.rimLight = new THREE.DirectionalLight(0xd6e6ff, 0.92);
    this.rimLight.position.set(-1.95, 1.75, 1.85);
    this.scene.add(this.rimLight);

    this.cellEnv = createCellEnvironment();
    this.scene.add(this.cellEnv.root);

    this.proAssets = createProCellAssets();
    this.scene.add(this.proAssets.root);

    this.baseAxes = createAxisTriad(0.16, 0.0036);
    this.baseAxes.position.set(0, 0, 0.002);
    this.scene.add(this.baseAxes);

    this.robot = createRobotMeshRig({ isGhost: false });
    this.scene.add(this.robot.root);

    this.ghostRobot = createRobotMeshRig({ isGhost: true });
    this.ghostRobot.root.visible = false;
    this.scene.add(this.ghostRobot.root);

    this.effects = new ProcessEffectsRig();
    this.scene.add(this.effects.root);

    this.workspaceGroup = new THREE.Group();
    const outerRadius = (MAX_TCP_REACH_MM - 50) * MM;
    const sphereGeo = new THREE.SphereGeometry(outerRadius, 36, 20, 0, Math.PI * 2, 0, Math.PI * 0.65);
    sphereGeo.rotateX(Math.PI / 2);
    this.workspaceGroup.add(
      new THREE.Mesh(
        sphereGeo,
        new THREE.MeshBasicMaterial({ color: 0xea580c, transparent: true, opacity: 0.04, side: THREE.DoubleSide, depthWrite: false }),
      ),
      new THREE.LineSegments(
        new THREE.WireframeGeometry(sphereGeo),
        new THREE.LineBasicMaterial({ color: 0xea580c, transparent: true, opacity: 0.14 }),
      ),
    );
    this.workspaceGroup.position.set(0.05, 0, SHOULDER_HEIGHT_MM * MM);
    this.workspaceGroup.visible = false;
    this.scene.add(this.workspaceGroup);

    this.trailGroup = new THREE.Group();
    this.programPathGroup = new THREE.Group();
    this.rrtGroup = new THREE.Group();
    this.workpiecesGroup = new THREE.Group();
    this.obstaclesGroup = new THREE.Group();
    this.scene.add(this.trailGroup, this.programPathGroup, this.rrtGroup, this.workpiecesGroup, this.obstaclesGroup);

    this.targetProxy = new THREE.Object3D();
    this.targetDot = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.015, 0),
      new THREE.MeshBasicMaterial({ color: 0xea580c, wireframe: true }),
    );
    this.targetProxy.add(this.targetDot);
    this.scene.add(this.targetProxy);

    this.transform = new TransformControls(this.camera, this.renderer.domElement);
    this.transform.setSize(0.7);
    this.transform.setMode(this.gizmoMode);
    this.transform.setSpace('world');
    this.transform.attach(this.targetProxy);
    this.scene.add(this.transform.getHelper());

    this.transform.addEventListener('dragging-changed', (event) => {
      const dragging = Boolean(event.value);
      this.orbit.enabled = !dragging;
      useRobotStore.getState().setGizmoDragging(dragging);
      if (dragging && this.activeGizmoTarget === 'tcp') {
        const st = useRobotStore.getState();
        if (st.programState === 'playing') {
          this.runner = null;
          st.setProgramState('paused');
        }
      }
    });

    this.transform.addEventListener('objectChange', () => {
      if (this.gizmoInternalUpdate) return;
      const store = useRobotStore.getState();
      if (!store.gizmoDragging) return;
      const p = this.targetProxy.position;

      if (this.activeGizmoTarget === 'tcp') {
        const q = this.targetProxy.quaternion;
        const rpy = quatToRpy([q.x, q.y, q.z, q.w]);
        store.applyCartesianTarget(
          { x: p.x / MM, y: p.y / MM, z: Math.max(-40, p.z / MM), roll: radToDeg(rpy.roll), pitch: radToDeg(rpy.pitch), yaw: radToDeg(rpy.yaw) },
          { fromGizmo: true, allowRestarts: false },
        );
      } else if (this.activeGizmoTarget === 'object' && store.selectedObject) {
        if (store.selectedObject.kind === 'workpiece') {
          const euler = new THREE.Euler().setFromQuaternion(this.targetProxy.quaternion, 'ZYX');
          store.updateWorkpieceTransform(store.selectedObject.id, [p.x / MM, p.y / MM, p.z / MM], euler.z);
        } else {
          store.updateObstaclePosition(store.selectedObject.id, [p.x / MM, p.y / MM, p.z / MM]);
        }
      }
    });

    this.renderer.domElement.addEventListener('pointerdown', this.handlePointerDown);
    window.addEventListener('keydown', this.handleKeyDown);
    window.addEventListener('keyup', this.handleKeyUp);

    this.syncFromStore(1 / 60, performance.now());

    this.resizeObserver = new ResizeObserver(() => this.handleResize());
    this.resizeObserver.observe(this.container);

    this.lastTimestamp = performance.now();
    this.tick(this.lastTimestamp);
  }

  public startRecording(): void {
    if (this.mediaRecorder) return;
    try {
      const stream = this.renderer.domElement.captureStream(60);
      const mime = MediaRecorder.isTypeSupported('video/webm;codecs=vp9')
        ? 'video/webm;codecs=vp9'
        : 'video/webm';
      const mr = new MediaRecorder(stream, { mimeType: mime });
      this.recordedChunks = [];
      mr.ondataavailable = (ev) => {
        if (ev.data.size > 0) this.recordedChunks.push(ev.data);
      };
      mr.onstop = () => {
        const blob = new Blob(this.recordedChunks, { type: mime });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `kinematyk-demo-${Date.now()}.webm`;
        a.click();
        URL.revokeObjectURL(url);
        this.mediaRecorder = null;
        this.recordingListeners.forEach((cb) => cb(false));
      };
      mr.start();
      this.mediaRecorder = mr;
      this.recordingListeners.forEach((cb) => cb(true));
    } catch {
      this.mediaRecorder = null;
      this.recordingListeners.forEach((cb) => cb(false));
    }
  }

  public stopRecording(): void {
    if (this.mediaRecorder && this.mediaRecorder.state !== 'inactive') {
      this.mediaRecorder.stop();
    }
  }

  public subscribeRecording(cb: (rec: boolean) => void): () => void {
    this.recordingListeners.add(cb);
    return () => this.recordingListeners.delete(cb);
  }

  public subscribePipDistance(cb: (d: number) => void): () => void {
    this.pipDistanceListeners.add(cb);
    return () => this.pipDistanceListeners.delete(cb);
  }

  private handlePointerDown = (e: PointerEvent): void => {
    const store = useRobotStore.getState();
    if (store.activeTab !== 'scene' || e.button !== 0 || store.gizmoDragging) return;
    const rect = this.renderer.domElement.getBoundingClientRect();
    this.pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    this.pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
    this.raycaster.setFromCamera(this.pointer, this.camera);
    const wpEntries = Array.from(this.workpieceMeshes.values()).map((v) => v.mesh);
    const obsEntries = store.overlays.showObstacles ? Array.from(this.obstacleMeshes.values()).map((v) => v.mesh) : [];
    const hits = this.raycaster.intersectObjects([...wpEntries, ...obsEntries], false);
    if (hits.length === 0) return;
    const hitMesh = hits[0]!.object;
    if (hitMesh.userData.workpieceId) store.setSelectedObject({ kind: 'workpiece', id: hitMesh.userData.workpieceId as string });
    else if (hitMesh.userData.obstacleId) store.setSelectedObject({ kind: 'obstacle', id: hitMesh.userData.obstacleId as string });
  };

  private handleKeyDown = (e: KeyboardEvent): void => {
    const tag = (e.target as HTMLElement | null)?.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
    this.keysPressed.add(e.key.toLowerCase());
  };

  private handleKeyUp = (e: KeyboardEvent): void => {
    this.keysPressed.delete(e.key.toLowerCase());
  };

  private pollKeyboardAndGamepad(dtSec: number): void {
    const store = useRobotStore.getState();
    if (store.programState === 'playing' || store.eStopActive) return;

    let dx = 0, dy = 0, dz = 0, dYaw = 0;
    const stepMm = 175 * dtSec;
    if (this.keysPressed.has('w')) dx += stepMm;
    if (this.keysPressed.has('s')) dx -= stepMm;
    if (this.keysPressed.has('a')) dy += stepMm;
    if (this.keysPressed.has('d')) dy -= stepMm;
    if (this.keysPressed.has('q')) dz += stepMm;
    if (this.keysPressed.has('e')) dz -= stepMm;

    const pads = navigator.getGamepads ? navigator.getGamepads() : [];
    const pad = pads ? Array.from(pads).find((p) => p && p.connected) : undefined;
    if (pad) {
      store.setGamepadStatus(true, pad.id.slice(0, 28));
      const dzAxis = (v: number) => (Math.abs(v) < 0.14 ? 0 : v);
      dy -= dzAxis(pad.axes[0] ?? 0) * 210 * dtSec;
      dx -= dzAxis(pad.axes[1] ?? 0) * 210 * dtSec;
      dz -= dzAxis(pad.axes[3] ?? 0) * 180 * dtSec;
      dYaw -= dzAxis(pad.axes[2] ?? 0) * 70 * dtSec;
      const rt = Boolean(pad.buttons[7]?.pressed);
      const lt = Boolean(pad.buttons[6]?.pressed);
      if (rt && !this.prevGamepadButtons[7]) {
        if (store.activeToolId === 'welder' || store.activeToolId === 'plotter') store.setToolOn(true);
        else store.setGripper('close');
      }
      if (lt && !this.prevGamepadButtons[6]) {
        if (store.activeToolId === 'welder' || store.activeToolId === 'plotter') store.setToolOn(false);
        else store.setGripper('open');
      }
      this.prevGamepadButtons[7] = rt;
      this.prevGamepadButtons[6] = lt;
    } else if (store.gamepadConnected) {
      store.setGamepadStatus(false);
    }

    if (dx !== 0 || dy !== 0 || dz !== 0 || dYaw !== 0) {
      const tp = store.targetPose;
      store.applyCartesianTarget(
        { x: tp.x + dx, y: tp.y + dy, z: Math.max(-20, tp.z + dz), roll: tp.roll, pitch: tp.pitch, yaw: tp.yaw + dYaw },
        { allowRestarts: false, fromGizmo: false, dtSec },
      );
    }
  }

  public getGizmoMode(): GizmoMode { return this.gizmoMode; }
  public setGizmoMode(mode: GizmoMode): void {
    this.gizmoMode = mode;
    this.transform.setMode(mode);
    this.transform.setSpace(mode === 'rotate' ? 'local' : 'world');
    this.onGizmoModeListeners.forEach((cb) => cb(mode));
  }
  public subscribeGizmoMode(cb: (m: GizmoMode) => void): () => void {
    this.onGizmoModeListeners.add(cb);
    return () => this.onGizmoModeListeners.delete(cb);
  }
  public subscribeCameraMode(cb: (c: ViewCameraPreset) => void): () => void {
    this.onCameraModeListeners.add(cb);
    return () => this.onCameraModeListeners.delete(cb);
  }

  public setCameraPreset(preset: ViewCameraPreset): void {
    this.cameraMode = preset;
    this.onCameraModeListeners.forEach((cb) => cb(preset));
    if (preset === 'iso' || preset === 'front' || preset === 'side' || preset === 'top') {
      const cfg = CAMERA_PRESETS[preset];
      this.orbit.enabled = true;
      this.camTween = {
        active: true,
        elapsed: 0,
        duration: 0.55,
        startPos: this.camera.position.clone(),
        endPos: new THREE.Vector3(...cfg.pos),
        startTarget: this.orbit.target.clone(),
        endTarget: new THREE.Vector3(...cfg.target),
      };
    } else if (preset === 'orbit') {
      this.orbit.enabled = true;
      this.camTween = null;
    } else if (preset === 'tcp') {
      this.orbit.enabled = false;
      this.camTween = null;
    } else if (preset === 'turntable') {
      this.orbit.enabled = false;
      this.camTween = null;
      this.turntableAngle = Math.atan2(this.camera.position.y, this.camera.position.x - 0.24);
    }
  }

  private applyLightingPreset(preset: LightingPreset): void {
    this.activeLighting = preset;
    this.envRT.dispose();
    this.envRT = buildIndustrialEnvRT(this.pmrem, preset);
    this.scene.environment = this.envRT.texture;

    if (preset === 'dark') {
      this.scene.background = new THREE.Color(0x11151b);
      this.scene.fog = new THREE.Fog(0x11151b, 4.4, 11.2);
      this.hemiLight.intensity = 0.28;
      this.keyLight.intensity = 1.05;
      this.fillLight.intensity = 0.28;
      this.rimLight.intensity = 0.85;
      this.rimLight.color.setHex(0x93c5fd);
      this.renderer.toneMappingExposure = 1.02;
      this.bloomPass.strength = 0.22;
    } else if (preset === 'studio') {
      this.scene.background = new THREE.Color(0xc8d0da);
      this.scene.fog = new THREE.Fog(0xc8d0da, 5.2, 13.5);
      this.hemiLight.intensity = 0.82;
      this.keyLight.intensity = 1.45;
      this.fillLight.intensity = 0.52;
      this.rimLight.intensity = 0.62;
      this.rimLight.color.setHex(0xe2e8f0);
      this.renderer.toneMappingExposure = 1.04;
      this.bloomPass.strength = 0.12;
    } else {
      this.scene.background = new THREE.Color(0x262c34);
      this.scene.fog = new THREE.Fog(0x262c34, 5.2, 13.5);
      this.hemiLight.intensity = 0.62;
      this.keyLight.intensity = 2.05;
      this.fillLight.intensity = 0.58;
      this.rimLight.intensity = 0.92;
      this.rimLight.color.setHex(0xd6e6ff);
      this.renderer.toneMappingExposure = 1.05;
      this.bloomPass.strength = 0.14;
    }
  }

  private applyQuality(quality: 'high' | 'performance'): void {
    this.activeQuality = quality;
    const mapSize = quality === 'high' ? 2048 : 1024;
    if (this.keyLight.shadow.mapSize.x !== mapSize) {
      this.keyLight.shadow.mapSize.set(mapSize, mapSize);
      this.keyLight.shadow.map?.dispose();
      this.keyLight.shadow.map = null;
    }
    this.renderer.setPixelRatio(quality === 'high' ? Math.min(window.devicePixelRatio, 2) : 1);
    this.handleResize();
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

  private startSegment(stepIndex: number, singleStep: boolean): boolean {
    const store = useRobotStore.getState();
    const step = store.steps[stepIndex];
    if (!step) return false;

    store.setActiveStepIndex(stepIndex);
    store.setStepProgress(0);
    store.setProgramError(null);

    const toolOffsetZ = TOOLS[store.activeToolId].tcpOffsetZ;
    const startJoints: Vec6 = [...store.jointsRad] as Vec6;
    const startE1 = store.overlays.showLinearRail ? store.railE1Mm : 0;
    const startE2 = store.positionerE2Deg;
    const endE1 = store.overlays.showLinearRail && step.e1Mm !== undefined ? step.e1Mm : startE1;
    const endE2 = step.e2Deg !== undefined ? step.e2Deg : startE2;

    const fkLocalStart = computeForwardKinematics(startJoints, toolOffsetZ);
    const startPosLocal = fkLocalStart.tcpPosition;
    const startQuat = fkLocalStart.tcpQuaternion;

    const makeInstant = (type: ProgramStep['type'], durationSec = 0.05): ActiveSegmentRunner => ({
      stepIndex, type, elapsedSec: 0, durationSec,
      startJoints, endJoints: startJoints,
      startPosLocal, viaPosLocal: startPosLocal, endPosLocal: startPosLocal,
      startQuat, endQuat: startQuat, startE1, endE1, startE2, endE2,
      prevJoints: startJoints, singleStep, ioIndex: step.ioIndex, ioValue: step.ioValue,
    });

    if (step.type === 'WAIT') return (this.runner = makeInstant('WAIT', Math.max(0.05, (step.waitMs ?? 300) / 1000))), true;
    if (step.type === 'WAIT_SENSOR') return (this.runner = makeInstant('WAIT_SENSOR')), true;
    if (step.type === 'WAIT_DI') return (this.runner = makeInstant('WAIT_DI')), true;
    if (step.type === 'SET_DO') {
      store.setDO(step.ioIndex ?? 0, Boolean(step.ioValue));
      return (this.runner = makeInstant('SET_DO', 0.04)), true;
    }
    if (step.type === 'TOOL') {
      store.setToolOn(Boolean(step.toolOn));
      return (this.runner = makeInstant('TOOL', 0.06)), true;
    }
    if (step.type === 'GRIPPER') {
      store.setGripper(step.gripper ?? 'open', false);
      return (this.runner = makeInstant('GRIPPER', 0.28)), true;
    }
    if (step.type === 'IF_GOTO') {
      const val = store.di[step.ioIndex ?? 0] ? 1 : 0;
      if (val === (step.ioValue ?? 1)) {
        const dest = Math.max(0, Math.min(store.steps.length - 1, (step.gotoStep ?? 1) - 1));
        return this.startSegment(dest, singleStep);
      }
      return (this.runner = makeInstant('IF_GOTO', 0.02)), true;
    }
    if (step.type === 'LOOP') {
      this.loopStack.push({ startIdx: stepIndex + 1, remaining: Math.max(0, (step.loopCount ?? 2) - 1) });
      return (this.runner = makeInstant('LOOP', 0.02)), true;
    }
    if (step.type === 'ENDLOOP') {
      const top = this.loopStack[this.loopStack.length - 1];
      if (top && top.remaining > 0) {
        top.remaining -= 1;
        return this.startSegment(top.startIdx, singleStep);
      }
      if (top) this.loopStack.pop();
      return (this.runner = makeInstant('ENDLOOP', 0.02)), true;
    }
    if (step.type === 'CALL') {
      return (this.runner = makeInstant('CALL', 0.12)), true;
    }

    const stepSpeed = step.speed ?? 60;
    const resolved = resolveStepJoints(step, startJoints, store.activeToolId, endE1, store.posture);
    if (resolved.status !== 'reached') {
      store.setProgramError(`Krok ${stepIndex + 1} (${step.type}): punkt poza zasięgiem lub na limicie osi.`);
      store.setProgramState('paused');
      this.runner = null;
      return false;
    }

    const endJoints = resolved.joints;
    const endFkLocal = computeForwardKinematics(endJoints, toolOffsetZ);
    const endPosLocal: Vec3 = step.pose ? [step.pose.x, step.pose.y - endE1, step.pose.z] : endFkLocal.tcpPosition;
    const viaPosLocal: Vec3 = step.viaPose ? [step.viaPose.x, step.viaPose.y - endE1, step.viaPose.z] : endPosLocal;
    const endQuat: Quat = step.pose
      ? rpyToQuat({ roll: degToRad(step.pose.roll), pitch: degToRad(step.pose.pitch), yaw: degToRad(step.pose.yaw) })
      : endFkLocal.tcpQuaternion;

    const railMoveTime = Math.abs(endE1 - startE1) / (380 * Math.max(0.1, stepSpeed / 100));
    let motionTime = 0.3;
    if (step.type === 'CIRC') {
      motionTime = computeCIRCDurationSec(startPosLocal, viaPosLocal, endPosLocal, stepSpeed);
    } else if (step.type === 'LIN') {
      motionTime = computeLINDurationSec(startPosLocal, endPosLocal, stepSpeed);
    } else {
      motionTime = computePTPDurationSec(startJoints, endJoints, stepSpeed);
    }
    const durationSec = Math.max(motionTime, railMoveTime, 0.25);

    store.appendTrailPoint(step.type, [startPosLocal[0], startPosLocal[1] + startE1, startPosLocal[2]]);

    this.runner = {
      stepIndex, type: step.type, elapsedSec: 0, durationSec,
      startJoints, endJoints, startPosLocal, viaPosLocal, endPosLocal,
      startQuat, endQuat, startE1, endE1, startE2, endE2,
      prevJoints: startJoints, singleStep,
    };
    return true;
  }

  private advanceProgram(dtSec: number): void {
    const store = useRobotStore.getState();
    store.stepConveyor(dtSec);

    if (store.stepForwardRequest !== this.lastStepForwardSeq) {
      this.lastStepForwardSeq = store.stepForwardRequest;
      if (store.steps.length > 0 && !store.eStopActive) {
        const nextIdx = store.activeStepIndex < store.steps.length ? store.activeStepIndex : 0;
        store.setProgramState('playing');
        this.startSegment(nextIdx, true);
      }
    }

    const gripTarget = store.gripperTarget === 'open' ? 1 : 0;
    const curGrip = store.gripperOpenFactor;
    if (Math.abs(gripTarget - curGrip) > 0.005) {
      const rate = 4.2 * dtSec;
      store.setGripperOpenFactor(curGrip < gripTarget ? Math.min(gripTarget, curGrip + rate) : Math.max(gripTarget, curGrip - rate));
    }

    if (store.eStopActive || store.programState !== 'playing') {
      if (store.programState === 'idle') {
        this.runner = null;
        this.loopStack = [];
      }
      return;
    }

    if (store.steps.length === 0) {
      store.setProgramState('idle');
      this.runner = null;
      return;
    }

    store.tickCycleTimer(dtSec);

    if (!this.runner) {
      const idx = store.activeStepIndex < store.steps.length ? store.activeStepIndex : 0;
      if (idx === 0 && store.stepProgress === 0) store.clearTrail();
      if (!this.startSegment(idx, false)) return;
    }

    const r = this.runner!;
    if (r.type === 'WAIT_SENSOR') {
      if (!store.conveyor.sensorTriggered && store.overlays.showConveyor) return;
      r.elapsedSec = r.durationSec;
    } else if (r.type === 'WAIT_DI') {
      const cur = store.di[r.ioIndex ?? 0] ? 1 : 0;
      if (cur !== (r.ioValue ?? 1)) return;
      r.elapsedSec = r.durationSec;
    } else {
      r.elapsedSec += dtSec * (store.speedPercent / 100);
    }

    const u = Math.min(1, r.elapsedSec / Math.max(r.durationSec, 0.01));
    store.setStepProgress(u);

    const e1Cur = r.startE1 + (r.endE1 - r.startE1) * u;
    const e2Cur = r.startE2 + (r.endE2 - r.startE2) * u;

    if (r.type === 'PTP') {
      const q = samplePTPSegment(r.startJoints, r.endJoints, u, 0.22);
      store.setJointsRad(q, { syncTarget: true, trailType: 'PTP', dtSec, e1Mm: e1Cur, e2Deg: e2Cur });
    } else if (r.type === 'LIN') {
      const sample = sampleLINSegment(r.startPosLocal, r.startQuat, r.endPosLocal, r.endQuat, r.prevJoints, u, 0.22, TOOLS[store.activeToolId].tcpOffsetZ);
      r.prevJoints = sample.joints;
      store.setJointsRad(sample.joints, { syncTarget: true, trailType: 'LIN', dtSec, e1Mm: e1Cur, e2Deg: e2Cur });
    } else if (r.type === 'CIRC') {
      const sample = sampleCIRCSegment(r.startPosLocal, r.viaPosLocal, r.endPosLocal, r.startQuat, r.endQuat, r.prevJoints, u, TOOLS[store.activeToolId].tcpOffsetZ);
      r.prevJoints = sample.joints;
      store.setJointsRad(sample.joints, { syncTarget: true, trailType: 'CIRC', dtSec, e1Mm: e1Cur, e2Deg: e2Cur });
    }

    const updated = useRobotStore.getState();
    if (updated.toolOn) {
      const tcp = updated.fk.tcpPosition;
      if (updated.activeToolId === 'welder') updated.appendWeldBead([tcp[0], tcp[1], Math.max(22.8, tcp[2])]);
      else if (updated.activeToolId === 'plotter') updated.appendPlotterPoint([tcp[0], tcp[1], Math.max(8.5, tcp[2])], false);
    }

    if (u >= 1) {
      const nextIndex = r.stepIndex + 1;
      const wasSingle = r.singleStep;
      this.runner = null;
      if (wasSingle) {
        store.setActiveStepIndex(nextIndex < store.steps.length ? nextIndex : 0);
        store.setStepProgress(0);
        store.setProgramState('paused');
        return;
      }
      if (nextIndex < store.steps.length) {
        this.startSegment(nextIndex, false);
      } else {
        store.recordCycleComplete();
        store.setActiveStepIndex(0);
        store.setStepProgress(0);
        store.setProgramState('idle');
      }
    }
  }

  private rebuildProgramPath(steps: readonly ProgramStep[], toolId: string): void {
    while (this.programPathGroup.children.length > 0) {
      const c = this.programPathGroup.children[0]!;
      this.programPathGroup.remove(c);
      if (c instanceof THREE.Line || c instanceof THREE.Mesh) {
        c.geometry.dispose();
        (c.material as THREE.Material).dispose();
      } else if (c instanceof THREE.Sprite) {
        c.material.map?.dispose();
        c.material.dispose();
      }
    }

    const seed = useRobotStore.getState().jointsRad;
    const blendPts: Array<{ pos: Vec3; zoneMm: number }> = [];
    let prevPos: Vec3 | null = null;
    let markerNum = 0;

    const dotGeo = new THREE.SphereGeometry(0.006, 8, 8);
    const circMat = new THREE.LineBasicMaterial({ color: 0x14b8a6, transparent: true, opacity: 0.9 });
    const linMat = new THREE.LineBasicMaterial({ color: 0x3b82f6, transparent: true, opacity: 0.72 });
    const ptpMat = new THREE.LineDashedMaterial({ color: 0x94a3b8, dashSize: 0.025, gapSize: 0.018, transparent: true, opacity: 0.6 });

    for (const s of steps) {
      if (s.type !== 'PTP' && s.type !== 'LIN' && s.type !== 'CIRC') continue;
      let pt: Vec3 | null = null;
      if (s.pose) pt = [s.pose.x, s.pose.y, s.pose.z];
      else if (s.jointsDeg) {
        const res = resolveStepJoints(s, seed, toolId as keyof typeof TOOLS, s.e1Mm ?? 0);
        const f = computeForwardKinematics(res.joints, TOOLS[toolId as keyof typeof TOOLS].tcpOffsetZ).tcpPosition;
        pt = [f[0], f[1] + (s.e1Mm ?? 0), f[2]];
      }
      if (!pt) continue;

      markerNum += 1;
      const vCurr = new THREE.Vector3(pt[0] * MM, pt[1] * MM, pt[2] * MM);

      if (s.type === 'CIRC' && prevPos && s.viaPose) {
        const via: Vec3 = [s.viaPose.x, s.viaPose.y, s.viaPose.z];
        const arc = computeCircArc(prevPos, via, pt);
        const arcVecs: THREE.Vector3[] = [];
        for (let k = 0; k <= 28; k++) {
          const ap = evaluateCircPoint(arc, prevPos, pt, k / 28);
          arcVecs.push(new THREE.Vector3(ap[0] * MM, ap[1] * MM, ap[2] * MM));
        }
        this.programPathGroup.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(arcVecs), circMat));
      } else if (prevPos) {
        const vPrev = new THREE.Vector3(prevPos[0] * MM, prevPos[1] * MM, prevPos[2] * MM);
        const geo = new THREE.BufferGeometry().setFromPoints([vPrev, vCurr]);
        if (s.type === 'LIN') this.programPathGroup.add(new THREE.Line(geo, linMat));
        else {
          const line = new THREE.Line(geo, ptpMat);
          line.computeLineDistances();
          this.programPathGroup.add(line);
        }
      }

      if (s.zoneMm && s.zoneMm > 0) blendPts.push({ pos: pt, zoneMm: s.zoneMm });
      else blendPts.push({ pos: pt, zoneMm: 0 });

      const colorHex = s.type === 'CIRC' ? '#14b8a6' : s.type === 'LIN' ? '#3b82f6' : '#94a3b8';
      const dot = new THREE.Mesh(dotGeo, new THREE.MeshBasicMaterial({ color: colorHex }));
      dot.position.copy(vCurr);
      this.programPathGroup.add(dot);

      if (markerNum <= 24) {
        const sprite = createWaypointLabelSprite(`P${markerNum}`, colorHex);
        sprite.position.set(vCurr.x, vCurr.y, vCurr.z + 0.042);
        this.programPathGroup.add(sprite);
      }
      prevPos = pt;
    }

    // Subtle zone-blended CNT corner preview curve when any step uses zoneMm > 0
    if (blendPts.some((b) => b.zoneMm > 0) && blendPts.length >= 3) {
      const blended = buildBlendedPath(blendPts, 8);
      const bVecs = blended.map((p) => new THREE.Vector3(p[0] * MM, p[1] * MM, p[2] * MM));
      const bLine = new THREE.Line(
        new THREE.BufferGeometry().setFromPoints(bVecs),
        new THREE.LineBasicMaterial({ color: 0xf97316, transparent: true, opacity: 0.45 }),
      );
      this.programPathGroup.add(bLine);
    }
  }

  private syncFromStore(dtSec: number, nowMs: number): void {
    const store = useRobotStore.getState();

    if (store.cameraRequest && store.cameraRequest.seq !== this.lastCameraSeq) {
      this.lastCameraSeq = store.cameraRequest.seq;
      this.setCameraPreset(store.cameraRequest.preset);
    }

    if (this.cameraMode === 'tcp') {
      const m = store.fk.tcpMatrix;
      const pos = new THREE.Vector3(m[3] * MM, m[7] * MM, m[11] * MM);
      const zAxis = new THREE.Vector3(m[2], m[6], m[10]).normalize();
      const xAxis = new THREE.Vector3(m[0], m[4], m[8]).normalize();
      this.camera.position.copy(pos).addScaledVector(zAxis, -0.18).addScaledVector(xAxis, -0.05);
      this.camera.up.copy(xAxis).negate();
      this.camera.lookAt(pos.clone().addScaledVector(zAxis, 0.28));
    } else if (this.cameraMode === 'turntable') {
      this.turntableAngle += 0.22 * dtSec;
      this.camera.up.set(0, 0, 1);
      this.camera.position.set(0.24 + Math.cos(this.turntableAngle) * 1.75, Math.sin(this.turntableAngle) * 1.75, 0.88);
      this.camera.lookAt(0.24, 0.1, 0.22);
    } else {
      this.camera.up.set(0, 0, 1);
    }

    // Sync lighting mode & quality
    if (store.lightingMode !== this.activeLighting) {
      this.applyLightingPreset(store.lightingMode);
    }
    if (store.graphicsQuality !== this.activeQuality) {
      this.applyQuality(store.graphicsQuality);
    }

    // Smooth camera preset transition (easeOutCubic)
    if (this.camTween?.active) {
      this.camTween.elapsed += dtSec;
      const t = Math.min(1, this.camTween.elapsed / this.camTween.duration);
      const ease = 1 - Math.pow(1 - t, 3);
      this.camera.position.lerpVectors(this.camTween.startPos, this.camTween.endPos, ease);
      this.orbit.target.lerpVectors(this.camTween.startTarget, this.camTween.endTarget, ease);
      if (t >= 1) this.camTween = null;
    }

    const railOffsetY = store.overlays.showLinearRail ? store.railE1Mm : 0;

    this.cellEnv.update(store.overlays, store.conveyor, dtSec, store.lightingMode);
    this.proAssets.updateRailAndPositioner(store.overlays.showLinearRail, store.railE1Mm, store.overlays.showPositioner, store.positionerE2Deg);
    this.proAssets.updateAndon(store.statusCode, store.programState, Boolean(store.doOutputs[2]), Boolean(store.doOutputs[3]));
    this.proAssets.updateHMI(nowMs, {
      status: store.statusCode,
      programState: store.programState,
      stats: store.cycleStats,
      di0: Boolean(store.di[0]),
      di1: Boolean(store.di[1]),
      eStopActive: store.eStopActive,
    });
    this.proAssets.updateHeatmap(store.overlays.showHeatmap, TOOLS[store.activeToolId].tcpOffsetZ, railOffsetY);

    // Update main robot rig (translated along rail Y directly via DH fk.frames which already include railOffsetY!)
    const collidingLinks = new Set<string>();
    for (const ev of store.collision.events) collidingLinks.add(ev.linkName);
    this.robot.root.position.set(0, 0, 0);
    // Position static base pedestal directly at railY
    this.robot.root.children[0]!.position.set(0, railOffsetY * MM, 0);
    this.robot.root.children[1]!.position.set(0, railOffsetY * MM, 0);

    this.robot.updateFromFK(store.fk, store.jointsRad[0], {
      gripperOpenFactor: store.gripperOpenFactor,
      activeToolId: store.activeToolId,
      toolOn: store.toolOn,
      statusCode: store.statusCode,
      isMoving: store.programState === 'playing' || store.gizmoDragging,
      theme: store.robotTheme,
      collidingLinks,
    });

    // Ghost Arm preview
    if (store.hoveredStepIndex !== this.lastHoveredStep) {
      this.lastHoveredStep = store.hoveredStepIndex;
      if (store.hoveredStepIndex !== null) {
        const step = store.steps[store.hoveredStepIndex];
        if (step && (step.type === 'PTP' || step.type === 'LIN' || step.type === 'CIRC')) {
          const targetE1 = store.overlays.showLinearRail && step.e1Mm !== undefined ? step.e1Mm : railOffsetY;
          const resolved = resolveStepJoints(step, store.jointsRad, store.activeToolId, targetE1, store.posture);
          const fkLocal = computeForwardKinematics(resolved.joints, TOOLS[store.activeToolId].tcpOffsetZ);
          const shiftFrame = (m: typeof fkLocal.tcpMatrix): typeof fkLocal.tcpMatrix => [
            m[0], m[1], m[2], m[3],
            m[4], m[5], m[6], m[7] + targetE1,
            m[8], m[9], m[10], m[11],
            m[12], m[13], m[14], m[15],
          ];
          const fkGhost = {
            ...fkLocal,
            frames: [shiftFrame(fkLocal.frames[0]), shiftFrame(fkLocal.frames[1]), shiftFrame(fkLocal.frames[2]), shiftFrame(fkLocal.frames[3]), shiftFrame(fkLocal.frames[4]), shiftFrame(fkLocal.frames[5]), shiftFrame(fkLocal.frames[6]), shiftFrame(fkLocal.frames[7])] as typeof fkLocal.frames,
            tcpMatrix: shiftFrame(fkLocal.tcpMatrix),
          };
          this.ghostRobot.root.children[0]!.position.set(0, targetE1 * MM, 0);
          this.ghostRobot.root.children[1]!.position.set(0, targetE1 * MM, 0);
          this.ghostRobot.updateFromFK(fkGhost, resolved.joints[0], {
            gripperOpenFactor: store.gripperOpenFactor, activeToolId: store.activeToolId, toolOn: false, statusCode: 'OK', isMoving: false, theme: store.robotTheme, collidingLinks: new Set(),
          });
          this.ghostRobot.root.visible = true;
        } else {
          this.ghostRobot.root.visible = false;
        }
      } else {
        this.ghostRobot.root.visible = false;
      }
    }

    this.effects.updateSparks(dtSec, store.toolOn && store.activeToolId === 'welder', store.fk.tcpPosition);
    this.effects.syncWeldBeads(store.weldBeads, nowMs);
    this.effects.syncPlotterStrokes(store.plotterStrokes);

    this.baseAxes.visible = store.overlays.showAxes;
    this.workspaceGroup.position.set(0.05, railOffsetY * MM, SHOULDER_HEIGHT_MM * MM);
    this.workspaceGroup.visible = store.overlays.showWorkspace;
    this.trailGroup.visible = store.overlays.showTrail;
    this.programPathGroup.visible = store.overlays.showProgramPath;

    if (store.steps !== this.lastStepsRef || store.activeToolId !== this.lastToolIdRef) {
      this.lastStepsRef = store.steps;
      this.lastToolIdRef = store.activeToolId;
      this.rebuildProgramPath(store.steps, store.activeToolId);
    }

    // RRT explored tree visualization
    if (store.rrtExploredPoints !== this.lastRrtRef) {
      this.lastRrtRef = store.rrtExploredPoints;
      while (this.rrtGroup.children.length > 0) {
        const c = this.rrtGroup.children[0]!;
        this.rrtGroup.remove(c);
        if (c instanceof THREE.Points) { c.geometry.dispose(); (c.material as THREE.Material).dispose(); }
      }
      if (store.rrtExploredPoints.length > 0) {
        const pts = new Float32Array(store.rrtExploredPoints.length * 3);
        for (let i = 0; i < store.rrtExploredPoints.length; i++) {
          const p = store.rrtExploredPoints[i]!;
          pts[i * 3] = p[0] * MM;
          pts[i * 3 + 1] = p[1] * MM;
          pts[i * 3 + 2] = p[2] * MM;
        }
        const geo = new THREE.BufferGeometry();
        geo.setAttribute('position', new THREE.BufferAttribute(pts, 3));
        this.rrtGroup.add(new THREE.Points(geo, new THREE.PointsMaterial({ color: 0x0d9488, size: 0.012, transparent: true, opacity: 0.7 })));
      }
    }

    // Gizmo target routing
    const showTcpGizmo = store.activeTab === 'jog' && store.jogMode === 'cartesian';
    const showObjGizmo = store.activeTab === 'scene' && store.selectedObject !== null;
    this.robot.tcpAxes.visible = store.overlays.showAxes && !showTcpGizmo;

    if (showTcpGizmo) {
      this.activeGizmoTarget = 'tcp';
      this.transform.enabled = true;
      this.transform.getHelper().visible = true;
      this.targetDot.visible = true;
      if (!store.gizmoDragging) {
        this.gizmoInternalUpdate = true;
        const tp = store.targetPose;
        this.targetProxy.position.set(tp.x * MM, tp.y * MM, tp.z * MM);
        const tq = rpyToQuat({ roll: degToRad(tp.roll), pitch: degToRad(tp.pitch), yaw: degToRad(tp.yaw) });
        this.targetProxy.quaternion.set(tq[0], tq[1], tq[2], tq[3]);
        this.gizmoInternalUpdate = false;
      }
    } else if (showObjGizmo && store.selectedObject) {
      this.activeGizmoTarget = 'object';
      this.transform.enabled = true;
      this.transform.getHelper().visible = true;
      this.targetDot.visible = false;
      if (!store.gizmoDragging) {
        this.gizmoInternalUpdate = true;
        if (store.selectedObject.kind === 'workpiece') {
          const wp = store.workpieces.find((w) => w.id === store.selectedObject!.id);
          if (wp) {
            this.targetProxy.position.set(wp.position[0] * MM, wp.position[1] * MM, wp.position[2] * MM);
            this.targetProxy.rotation.set(0, 0, wp.rotationZ);
          }
        } else {
          const obs = store.obstacles.find((o) => o.id === store.selectedObject!.id);
          if (obs) {
            this.targetProxy.position.set(((obs.min[0] + obs.max[0]) / 2) * MM, ((obs.min[1] + obs.max[1]) / 2) * MM, ((obs.min[2] + obs.max[2]) / 2) * MM);
            this.targetProxy.rotation.set(0, 0, 0);
          }
        }
        this.gizmoInternalUpdate = false;
      }
    } else {
      this.activeGizmoTarget = null;
      this.transform.enabled = false;
      this.transform.getHelper().visible = false;
      this.targetDot.visible = false;
    }

    // Workpieces (including custom STL/OBJ!)
    const liveWpIds = new Set<string>();
    for (const wp of store.workpieces) {
      liveWpIds.add(wp.id);
      const sizeKey = `${wp.size[0]}_${wp.size[1]}_${wp.size[2]}_${wp.customMeshId ?? ''}`;
      let entry = this.workpieceMeshes.get(wp.id);
      if (!entry || entry.shape !== wp.shape || entry.sizeKey !== sizeKey) {
        if (entry) { this.workpiecesGroup.remove(entry.mesh); entry.mesh.geometry.dispose(); (entry.mesh.material as THREE.Material).dispose(); }
        let geo: THREE.BufferGeometry;
        const customGeo = wp.customMeshId ? getCustomGeometry(wp.customMeshId) : undefined;
        if (wp.shape === 'custom' && customGeo) {
          geo = customGeo.clone();
          geo.scale(MM, MM, MM);
        } else if (wp.shape === 'cylinder') {
          geo = new THREE.CylinderGeometry((wp.size[0] / 2) * MM, (wp.size[0] / 2) * MM, wp.size[2] * MM, 28);
          geo.rotateX(Math.PI / 2);
        } else {
          geo = new THREE.BoxGeometry(wp.size[0] * MM, wp.size[1] * MM, wp.size[2] * MM);
        }
        const mat = new THREE.MeshStandardMaterial({ color: new THREE.Color(wp.color), metalness: wp.shape === 'plate' ? 0.65 : 0.3, roughness: wp.shape === 'plate' ? 0.34 : 0.42 });
        const mesh = new THREE.Mesh(geo, mat);
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        mesh.userData.workpieceId = wp.id;
        mesh.add(new THREE.LineSegments(new THREE.EdgesGeometry(geo, 30), new THREE.LineBasicMaterial({ color: 0x0f172a, transparent: true, opacity: 0.35 })));
        this.workpiecesGroup.add(mesh);
        entry = { mesh, shape: wp.shape, sizeKey };
        this.workpieceMeshes.set(wp.id, entry);
      }
      entry.mesh.position.set(wp.position[0] * MM, wp.position[1] * MM, wp.position[2] * MM);
      if (wp.attached) entry.mesh.quaternion.set(store.fk.tcpQuaternion[0], store.fk.tcpQuaternion[1], store.fk.tcpQuaternion[2], store.fk.tcpQuaternion[3]);
      else entry.mesh.rotation.set(0, 0, wp.rotationZ);
      const isSelected = store.selectedObject?.kind === 'workpiece' && store.selectedObject.id === wp.id;
      const edgeLine = entry.mesh.children[0] as THREE.LineSegments | undefined;
      if (edgeLine) {
        (edgeLine.material as THREE.LineBasicMaterial).color.setHex(isSelected ? 0x2563eb : 0x0f172a);
        (edgeLine.material as THREE.LineBasicMaterial).opacity = isSelected ? 0.95 : 0.35;
      }
    }
    this.workpieceMeshes.forEach((entry, id) => {
      if (!liveWpIds.has(id)) {
        this.workpiecesGroup.remove(entry.mesh); entry.mesh.geometry.dispose(); (entry.mesh.material as THREE.Material).dispose();
        this.workpieceMeshes.delete(id);
      }
    });

    // Obstacles
    this.obstaclesGroup.visible = store.overlays.showObstacles;
    const hitObsIds = new Set<string>();
    for (const ev of store.collision.events) if (ev.obstacleId) hitObsIds.add(ev.obstacleId);
    const liveObsIds = new Set<string>();
    for (const obs of store.obstacles) {
      liveObsIds.add(obs.id);
      const sx = obs.max[0] - obs.min[0], sy = obs.max[1] - obs.min[1], sz = obs.max[2] - obs.min[2];
      const sizeKey = `${sx}_${sy}_${sz}_${obs.customMeshId ?? ''}`;
      let entry = this.obstacleMeshes.get(obs.id);
      if (!entry || entry.sizeKey !== sizeKey) {
        if (entry) { this.obstaclesGroup.remove(entry.mesh); entry.mesh.geometry.dispose(); (entry.mesh.material as THREE.Material).dispose(); }
        const customGeo = obs.customMeshId ? getCustomGeometry(obs.customMeshId) : undefined;
        let geo: THREE.BufferGeometry;
        if (obs.kind === 'custom' && customGeo) {
          geo = customGeo.clone();
          geo.scale(MM, MM, MM);
        } else {
          geo = new THREE.BoxGeometry(sx * MM, sy * MM, sz * MM);
        }
        const mat = new THREE.MeshStandardMaterial({ color: 0xf59e0b, transparent: true, opacity: 0.48, roughness: 0.55, metalness: 0.15 });
        const mesh = new THREE.Mesh(geo, mat);
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        mesh.userData.obstacleId = obs.id;
        mesh.add(new THREE.LineSegments(new THREE.EdgesGeometry(geo), new THREE.LineBasicMaterial({ color: 0xb45309 })));
        this.obstaclesGroup.add(mesh);
        entry = { mesh, sizeKey };
        this.obstacleMeshes.set(obs.id, entry);
      }
      entry.mesh.position.set(((obs.min[0] + obs.max[0]) / 2) * MM, ((obs.min[1] + obs.max[1]) / 2) * MM, ((obs.min[2] + obs.max[2]) / 2) * MM);
      const isHit = hitObsIds.has(obs.id);
      const isSelected = store.selectedObject?.kind === 'obstacle' && store.selectedObject.id === obs.id;
      const mat = entry.mesh.material as THREE.MeshStandardMaterial;
      mat.color.setHex(isHit ? 0xdc2626 : obs.kind === 'gate' ? 0xeab308 : 0xf59e0b);
      mat.opacity = isHit ? 0.72 : 0.44;
      const edgeObj = entry.mesh.children[0] as THREE.LineSegments | undefined;
      if (edgeObj) (edgeObj.material as THREE.LineBasicMaterial).color.setHex(isHit ? 0x991b1b : isSelected ? 0x2563eb : 0x92400e);
    }
    this.obstacleMeshes.forEach((entry, id) => {
      if (!liveObsIds.has(id)) {
        this.obstaclesGroup.remove(entry.mesh); entry.mesh.geometry.dispose(); (entry.mesh.material as THREE.Material).dispose();
        this.obstacleMeshes.delete(id);
      }
    });

    // Live trail (PTP gray, LIN blue, CIRC teal)
    if (store.trailSegments !== this.lastTrailRef) {
      this.lastTrailRef = store.trailSegments;
      this.clearTrailMeshes();
      for (const seg of store.trailSegments) {
        if (seg.points.length < 2) continue;
        const positions = new Float32Array(seg.points.length * 3);
        for (let i = 0; i < seg.points.length; i++) {
          const p = seg.points[i]!;
          positions[i * 3] = p[0] * MM;
          positions[i * 3 + 1] = p[1] * MM;
          positions[i * 3 + 2] = p[2] * MM;
        }
        const geo = new THREE.BufferGeometry();
        geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
        const col = seg.type === 'CIRC' ? 0x14b8a6 : seg.type === 'LIN' ? 0x3b82f6 : 0x94a3b8;
        this.trailGroup.add(new THREE.Line(geo, new THREE.LineBasicMaterial({ color: col, transparent: true, opacity: seg.type === 'PTP' ? 0.65 : 0.96 })));
      }
    }

    // Throttled PiP nearest-object distance calculation
    if (store.overlays.showPiP && nowMs - this.lastPipReportMs > 120) {
      this.lastPipReportMs = nowMs;
      let nearest = store.fk.tcpPosition[2]; // distance to table Z=0
      for (const w of store.workpieces) {
        if (w.attached) continue;
        const d = vec3Dist(store.fk.tcpPosition, w.position);
        if (d < nearest) nearest = d;
      }
      this.pipDistanceListeners.forEach((cb) => cb(Math.max(0, nearest)));
    }
  }

  private renderWithOptionalPiP(): void {
    const store = useRobotStore.getState();
    const w = this.container.clientWidth;
    const h = this.container.clientHeight;
    if (w <= 0 || h <= 0) return;

    this.renderer.setScissorTest(false);
    this.renderer.setViewport(0, 0, w, h);
    if (this.activeQuality === 'high') {
      this.composer.render();
    } else {
      this.renderer.clear();
      this.renderer.render(this.scene, this.camera);
    }

    // Secondary PiP Wrist Camera rendered in same WebGL context via scissor test!
    if (store.overlays.showPiP && w > 320 && h > 220) {
      const m = store.fk.tcpMatrix;
      const pos = new THREE.Vector3(m[3] * MM, m[7] * MM, m[11] * MM);
      const zAxis = new THREE.Vector3(m[2], m[6], m[10]).normalize();
      const xAxis = new THREE.Vector3(m[0], m[4], m[8]).normalize();
      // Mount wrist vision camera externally on gripper bracket (+X side) for unobstructed TCP sightline
      this.pipCamera.position.copy(pos).addScaledVector(xAxis, 0.072).addScaledVector(zAxis, -0.075);
      this.pipCamera.up.copy(xAxis).negate();
      this.pipCamera.lookAt(pos.clone().addScaledVector(zAxis, 0.14));

      const pw = 212;
      const ph = 136;
      const px = 12;
      const py = 44; // bottom-left above trail legend strip

      this.renderer.setScissorTest(true);
      this.renderer.setScissor(px, py, pw, ph);
      this.renderer.setViewport(px, py, pw, ph);
      this.renderer.clearDepth();
      this.renderer.render(this.scene, this.pipCamera);
      this.renderer.setScissorTest(false);
    }
  }

  private clearTrailMeshes(): void {
    while (this.trailGroup.children.length > 0) {
      const child = this.trailGroup.children[0]!;
      this.trailGroup.remove(child);
      if (child instanceof THREE.Line) { child.geometry.dispose(); (child.material as THREE.Material).dispose(); }
    }
  }

  private tick = (now: number): void => {
    if (this.disposed) return;
    this.rafId = requestAnimationFrame(this.tick);
    const dt = Math.min(0.05, Math.max(0.001, (now - this.lastTimestamp) / 1000));
    this.lastTimestamp = now;

    this.pollKeyboardAndGamepad(dt);
    this.advanceProgram(dt);
    this.syncFromStore(dt, now);
    if (this.cameraMode !== 'tcp' && this.cameraMode !== 'turntable') {
      this.orbit.update();
    }
    this.renderWithOptionalPiP();
  };

  public dispose(): void {
    this.disposed = true;
    this.stopRecording();
    if (this.rafId !== null) cancelAnimationFrame(this.rafId);
    this.resizeObserver.disconnect();
    this.renderer.domElement.removeEventListener('pointerdown', this.handlePointerDown);
    window.removeEventListener('keydown', this.handleKeyDown);
    window.removeEventListener('keyup', this.handleKeyUp);

    this.transform.dispose();
    this.orbit.dispose();
    this.clearTrailMeshes();
    this.programPathGroup.traverse((o) => {
      if (o instanceof THREE.Line || o instanceof THREE.Mesh) { o.geometry.dispose(); (o.material as THREE.Material).dispose(); }
      else if (o instanceof THREE.Sprite) { o.material.map?.dispose(); o.material.dispose(); }
    });
    this.rrtGroup.traverse((o) => {
      if (o instanceof THREE.Points) { o.geometry.dispose(); (o.material as THREE.Material).dispose(); }
    });
    this.workpieceMeshes.forEach((e) => { e.mesh.geometry.dispose(); (e.mesh.material as THREE.Material).dispose(); });
    this.obstacleMeshes.forEach((e) => { e.mesh.geometry.dispose(); (e.mesh.material as THREE.Material).dispose(); });
    disposeAllCustomGeometries();
    this.cellEnv.dispose();
    this.proAssets.dispose();
    this.effects.dispose();
    this.robot.dispose();
    this.ghostRobot.dispose();
    this.envRT.dispose();
    this.pmrem.dispose();
    this.composer.dispose();
    this.renderer.dispose();
    if (this.renderer.domElement.parentElement === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}
