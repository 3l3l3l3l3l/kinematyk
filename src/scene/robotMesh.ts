import * as THREE from 'three';
import { JOINTS, TOOLS, type FKResult, type Mat4, type ToolId } from '../kinematics';
import type { RobotStatusCode, RobotThemeId } from '../types/program';
import {
  createAxisLabelDecal,
  createBrushedMetalMaps,
  createContactShadowTexture,
  createNameplateDecal,
  createPolymerMaps,
  createPowderCoatMaps,
  createVernierScaleTexture,
  createWarningTriangleDecal,
} from './textures';

export const MM = 0.001;

interface ThemePalette {
  body: number;
  secondary: number;
  accent: number;
  metalness: number;
  clearcoat: number;
}

const ROBOT_THEMES: Record<RobotThemeId, ThemePalette> = {
  orange: { body: 0xe85d04, secondary: 0x1e2228, accent: 0xea580c, metalness: 0.15, clearcoat: 0.28 },
  white: { body: 0xd9dee5, secondary: 0x242a33, accent: 0x3b82f6, metalness: 0.14, clearcoat: 0.32 },
  graphite: { body: 0x262c35, secondary: 0x4b5563, accent: 0xea580c, metalness: 0.38, clearcoat: 0.3 },
};

export interface RobotMeshRig {
  root: THREE.Group;
  tcpAxes: THREE.Group;
  updateFromFK: (
    fk: FKResult,
    q1Rad: number,
    options: {
      gripperOpenFactor: number;
      activeToolId: ToolId;
      toolOn: boolean;
      statusCode: RobotStatusCode;
      isMoving: boolean;
      theme: RobotThemeId;
      collidingLinks: Set<string>;
    },
  ) => void;
  dispose: () => void;
}

export function createAxisTriad(lengthM: number, radiusM: number): THREE.Group {
  const g = new THREE.Group();
  const coneLen = lengthM * 0.24;
  const shaftLen = lengthM - coneLen;
  const coneR = radiusM * 2.1;

  const makeAxis = (color: number, rot: THREE.Euler) => {
    const axis = new THREE.Group();
    const mat = new THREE.MeshBasicMaterial({ color });
    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(radiusM, radiusM, shaftLen, 12), mat);
    shaft.position.y = shaftLen / 2;
    const cone = new THREE.Mesh(new THREE.ConeGeometry(coneR, coneLen, 16), mat);
    cone.position.y = shaftLen + coneLen / 2;
    axis.add(shaft, cone);
    axis.rotation.copy(rot);
    return axis;
  };

  g.add(makeAxis(0xdc2626, new THREE.Euler(0, 0, -Math.PI / 2)));
  g.add(makeAxis(0x16a34a, new THREE.Euler(0, 0, 0)));
  g.add(makeAxis(0x2563eb, new THREE.Euler(Math.PI / 2, 0, 0)));
  return g;
}

function setMatrixFromMat4(obj: THREE.Object3D, m: Mat4): void {
  obj.matrixAutoUpdate = false;
  obj.matrix.set(
    m[0], m[1], m[2], m[3] * MM,
    m[4], m[5], m[6], m[7] * MM,
    m[8], m[9], m[10], m[11] * MM,
    m[12], m[13], m[14], m[15],
  );
  obj.matrixWorldNeedsUpdate = true;
}

/**
 * In-place CatmullRom TubeGeometry updater (zero per-frame allocations / zero GC).
 */
class DynamicCableTube {
  public readonly mesh: THREE.Mesh;
  private readonly tubularSegs: number;
  private readonly radialSegs = 10;
  private readonly radius: number;
  private readonly ribbed: boolean;
  private readonly positions: Float32Array;
  private readonly normals: Float32Array;
  private readonly p = new THREE.Vector3();
  private readonly t = new THREE.Vector3();
  private readonly n = new THREE.Vector3();
  private readonly b = new THREE.Vector3();
  private readonly upRef = new THREE.Vector3(0, 0, 1);
  private readonly altRef = new THREE.Vector3(1, 0, 0);

  constructor(material: THREE.Material, radiusM: number, ribbed: boolean, tubularSegs = 40) {
    this.radius = radiusM;
    this.ribbed = ribbed;
    this.tubularSegs = tubularSegs;
    const vertCount = (tubularSegs + 1) * (this.radialSegs + 1);
    this.positions = new Float32Array(vertCount * 3);
    this.normals = new Float32Array(vertCount * 3);
    const indices: number[] = [];

    for (let i = 0; i < tubularSegs; i++) {
      for (let j = 0; j < this.radialSegs; j++) {
        const a = i * (this.radialSegs + 1) + j;
        const b = (i + 1) * (this.radialSegs + 1) + j;
        const c = (i + 1) * (this.radialSegs + 1) + (j + 1);
        const d = i * (this.radialSegs + 1) + (j + 1);
        indices.push(a, b, d, b, c, d);
      }
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(this.positions, 3));
    geo.setAttribute('normal', new THREE.BufferAttribute(this.normals, 3));
    geo.setIndex(indices);

    this.mesh = new THREE.Mesh(geo, material);
    this.mesh.castShadow = true;
    this.mesh.frustumCulled = false;
  }

  public update(controlPoints: THREE.Vector3[]): void {
    const curve = new THREE.CatmullRomCurve3(controlPoints, false, 'catmullrom', 0.5);
    const posAttr = this.mesh.geometry.getAttribute('position') as THREE.BufferAttribute;
    const normAttr = this.mesh.geometry.getAttribute('normal') as THREE.BufferAttribute;
    let ptr = 0;
    for (let i = 0; i <= this.tubularSegs; i++) {
      const u = i / this.tubularSegs;
      curve.getPointAt(u, this.p);
      curve.getTangentAt(u, this.t).normalize();
      const ref = Math.abs(this.t.dot(this.upRef)) > 0.9 ? this.altRef : this.upRef;
      this.n.crossVectors(this.t, ref).normalize();
      this.b.crossVectors(this.t, this.n).normalize();
      const r = this.ribbed ? this.radius * (1.0 + 0.16 * Math.sin(u * Math.PI * 44)) : this.radius;

      for (let j = 0; j <= this.radialSegs; j++) {
        const th = (j / this.radialSegs) * Math.PI * 2;
        const ct = Math.cos(th), st = Math.sin(th);
        const nx = ct * this.n.x + st * this.b.x;
        const ny = ct * this.n.y + st * this.b.y;
        const nz = ct * this.n.z + st * this.b.z;
        this.normals[ptr] = nx;
        this.normals[ptr + 1] = ny;
        this.normals[ptr + 2] = nz;
        this.positions[ptr] = this.p.x + r * nx;
        this.positions[ptr + 1] = this.p.y + r * ny;
        this.positions[ptr + 2] = this.p.z + r * nz;
        ptr += 3;
      }
    }
    posAttr.needsUpdate = true;
    normAttr.needsUpdate = true;
  }

  public dispose(): void {
    this.mesh.geometry.dispose();
  }
}

function buildFinnedServo(radiusMm: number, lengthMm: number, axis: 'y' | 'z', darkMat: THREE.Material, aluMat: THREE.Material): THREE.Group {
  const g = new THREE.Group();
  const r = radiusMm * MM, l = lengthMm * MM;
  const coreGeo = new THREE.CylinderGeometry(r * 0.86, r * 0.86, l, 24);
  if (axis === 'z') coreGeo.rotateX(Math.PI / 2);
  const core = new THREE.Mesh(coreGeo, darkMat);
  core.castShadow = true;
  g.add(core);

  for (let i = 0; i < 6; i++) {
    const off = (i / 5 - 0.5) * l * 0.74;
    const finGeo = new THREE.CylinderGeometry(r, r, l * 0.055, 24);
    if (axis === 'z') finGeo.rotateX(Math.PI / 2);
    const fin = new THREE.Mesh(finGeo, aluMat);
    if (axis === 'z') fin.position.z = off;
    else fin.position.y = off;
    g.add(fin);
  }
  // End encoder cap + M12 industrial connector plug
  const capGeo = new THREE.CylinderGeometry(r * 0.65, r * 0.78, l * 0.14, 20);
  if (axis === 'z') capGeo.rotateX(Math.PI / 2);
  const cap = new THREE.Mesh(capGeo, aluMat);
  if (axis === 'z') cap.position.z = -l * 0.54;
  else cap.position.y = -l * 0.54;
  g.add(cap);
  return g;
}

export interface SharedRobotAssets {
  powderMaps: ReturnType<typeof createPowderCoatMaps>;
  brushedMaps: ReturnType<typeof createBrushedMetalMaps>;
  polymerMaps: ReturnType<typeof createPolymerMaps>;
  vernierTex: THREE.CanvasTexture;
  warnTex: THREE.CanvasTexture;
  plateTex: THREE.CanvasTexture;
  aoTex: THREE.CanvasTexture;
  axisDecalTextures: Map<string, THREE.CanvasTexture>;
  dispose: () => void;
}

export function createSharedRobotAssets(): SharedRobotAssets {
  const axisDecalTextures = new Map<string, THREE.CanvasTexture>();
  for (const label of ['J1', 'J2', 'J3', 'J4', 'J5', 'J6']) {
    axisDecalTextures.set(label, createAxisLabelDecal(label));
  }
  const powderMaps = createPowderCoatMaps();
  const brushedMaps = createBrushedMetalMaps();
  const polymerMaps = createPolymerMaps();
  const vernierTex = createVernierScaleTexture();
  const warnTex = createWarningTriangleDecal();
  const plateTex = createNameplateDecal();
  const aoTex = createContactShadowTexture();
  return {
    powderMaps,
    brushedMaps,
    polymerMaps,
    vernierTex,
    warnTex,
    plateTex,
    aoTex,
    axisDecalTextures,
    dispose: () => {
      powderMaps.dispose();
      brushedMaps.dispose();
      polymerMaps.dispose();
      vernierTex.dispose();
      warnTex.dispose();
      plateTex.dispose();
      aoTex.dispose();
      axisDecalTextures.forEach((t) => t.dispose());
    },
  };
}

export interface CreateRobotOptions {
  isGhost?: boolean;
  sharedAssets?: SharedRobotAssets;
}

export function createRobotMeshRig(options: CreateRobotOptions = {}): RobotMeshRig {
  const isGhost = options.isGhost ?? false;
  const ownsAssets = !isGhost && !options.sharedAssets;
  const root = new THREE.Group();

  // Shared or owned procedural PBR texture sets (disposed cleanly on unmount!)
  const assets = isGhost ? null : options.sharedAssets ?? createSharedRobotAssets();
  const powderMaps = assets ? assets.powderMaps : null;
  const brushedMaps = assets ? assets.brushedMaps : null;
  const polymerMaps = assets ? assets.polymerMaps : null;
  const vernierTex = assets ? assets.vernierTex : null;
  const warnTex = assets ? assets.warnTex : null;
  const plateTex = assets ? assets.plateTex : null;
  const aoTex = assets ? assets.aoTex : null;

  const mkAxisDecal = (label: string, wMm: number, hMm: number): THREE.Mesh => {
    const tex = assets!.axisDecalTextures.get(label) ?? createAxisLabelDecal(label);
    const mat = new THREE.MeshBasicMaterial({ map: tex, transparent: true, polygonOffset: true, polygonOffsetFactor: -2 });
    return new THREE.Mesh(new THREE.PlaneGeometry(wMm * MM, hMm * MM), mat);
  };

  const ghostMat = new THREE.MeshBasicMaterial({ color: 0xea580c, transparent: true, opacity: 0.22, depthWrite: false });

  // Physical PBR materials calibrated to industrial spec:
  // Powder-coat: roughness 0.35–0.42 (via map * 1.0), metalness 0.15
  const bodyPaintMat = isGhost
    ? ghostMat
    : new THREE.MeshPhysicalMaterial({
        color: ROBOT_THEMES.orange.body,
        metalness: ROBOT_THEMES.orange.metalness,
        roughness: 1.0,
        roughnessMap: powderMaps!.roughnessMap,
        bumpMap: powderMaps!.bumpMap,
        bumpScale: 0.00065,
        clearcoat: ROBOT_THEMES.orange.clearcoat,
        clearcoatRoughness: 0.34,
      });

  const secondaryMat = isGhost
    ? ghostMat
    : new THREE.MeshPhysicalMaterial({
        color: ROBOT_THEMES.orange.secondary,
        metalness: 0.18,
        roughness: 1.0,
        roughnessMap: powderMaps!.roughnessMap,
        bumpMap: powderMaps!.bumpMap,
        bumpScale: 0.0005,
        clearcoat: 0.12,
      });

  const accentRingMat = isGhost
    ? ghostMat
    : new THREE.MeshPhysicalMaterial({
        color: ROBOT_THEMES.orange.accent,
        metalness: 0.15,
        roughness: 0.38,
        clearcoat: 0.22,
      });

  // Brushed steel / anodized aluminum: metalness 0.85, roughness 0.25–0.32
  const brushedAluMat = isGhost
    ? ghostMat
    : new THREE.MeshStandardMaterial({
        color: 0xcbd3dc,
        metalness: 0.85,
        roughness: 1.0,
        roughnessMap: brushedMaps!.roughnessMap,
        bumpMap: brushedMaps!.bumpMap,
        bumpScale: 0.0008,
      });

  const darkAnodizedMat = isGhost
    ? ghostMat
    : new THREE.MeshStandardMaterial({
        color: 0x1e2228,
        metalness: 0.82,
        roughness: 0.3,
        bumpMap: brushedMaps!.bumpMap,
        bumpScale: 0.00045,
      });

  // Matte black polymer / elastomer seals, motor covers & corrugated conduit: roughness 0.85, metalness 0.05
  const rubberMat = isGhost
    ? ghostMat
    : new THREE.MeshStandardMaterial({
        color: 0x15181d,
        metalness: 0.05,
        roughness: 1.0,
        roughnessMap: polymerMaps!.roughnessMap,
        bumpMap: polymerMaps!.bumpMap,
        bumpScale: 0.0005,
      });

  const copperMat = isGhost
    ? ghostMat
    : new THREE.MeshStandardMaterial({ color: 0xc86d3b, metalness: 0.92, roughness: 0.22 });

  const blueTubeMat = isGhost
    ? ghostMat
    : new THREE.MeshStandardMaterial({ color: 0x2563eb, metalness: 0.06, roughness: 0.42 });

  const cableMat = isGhost
    ? ghostMat
    : new THREE.MeshStandardMaterial({
        color: 0x171a1f,
        metalness: 0.05,
        roughness: 1.0,
        roughnessMap: polymerMaps!.roughnessMap,
        bumpMap: polymerMaps!.bumpMap,
        bumpScale: 0.0005,
      });

  const collisionMat = new THREE.MeshStandardMaterial({ color: 0xdc2626, metalness: 0.18, roughness: 0.4 });

  // HDR emissive materials (> 1.2 triggers selective UnrealBloomPass!)
  const statusLedMat = isGhost
    ? ghostMat
    : new THREE.MeshStandardMaterial({
        color: 0x22c55e,
        emissive: 0x22c55e,
        emissiveIntensity: 1.9,
        roughness: 0.2,
        toneMapped: false,
      });

  const vacuumLedMat = isGhost
    ? ghostMat
    : new THREE.MeshStandardMaterial({
        color: 0x06b6d4,
        emissive: 0x06b6d4,
        emissiveIntensity: 0.0,
        roughness: 0.2,
        toneMapped: false,
      });

  const linkMeshGroups = new Map<string, THREE.Mesh[]>();
  const registerBody = (name: string, mesh: THREE.Mesh) => {
    mesh.castShadow = !isGhost;
    mesh.receiveShadow = !isGhost;
    const arr = linkMeshGroups.get(name) ?? [];
    arr.push(mesh);
    linkMeshGroups.set(name, arr);
  };

  const cylZ = (rTop: number, rBot: number, len: number, segs = 32) => {
    const geo = new THREE.CylinderGeometry(rTop * MM, rBot * MM, len * MM, segs);
    geo.rotateX(Math.PI / 2);
    return geo;
  };
  const cylY = (rTop: number, rBot: number, len: number, segs = 32) =>
    new THREE.CylinderGeometry(rTop * MM, rBot * MM, len * MM, segs);

  // Reusable helper for circular instanced socket-head hex cap bolt rings
  const addBoltCircle = (
    parent: THREE.Object3D,
    circleRadiusMm: number,
    count: number,
    boltRadiusMm: number,
    boltLenMm: number,
    axis: 'y' | 'z',
    mat: THREE.Material,
    offset: [number, number, number],
  ) => {
    if (isGhost) return;
    const bGeo = axis === 'z' ? cylZ(boltRadiusMm, boltRadiusMm, boltLenMm, 6) : cylY(boltRadiusMm, boltRadiusMm, boltLenMm, 6);
    const inst = new THREE.InstancedMesh(bGeo, mat, count);
    const dummy = new THREE.Object3D();
    for (let i = 0; i < count; i++) {
      const ang = (i / count) * Math.PI * 2;
      if (axis === 'z') {
        dummy.position.set(offset[0] * MM + Math.cos(ang) * circleRadiusMm * MM, offset[1] * MM + Math.sin(ang) * circleRadiusMm * MM, offset[2] * MM);
        dummy.rotation.set(0, 0, ang);
      } else {
        dummy.position.set(offset[0] * MM + Math.cos(ang) * circleRadiusMm * MM, offset[1] * MM, offset[2] * MM + Math.sin(ang) * circleRadiusMm * MM);
        dummy.rotation.set(0, ang, 0);
      }
      dummy.updateMatrix();
      inst.setMatrixAt(i, dummy.matrix);
    }
    inst.instanceMatrix.needsUpdate = true;
    parent.add(inst);
  };

  // --- 0. STATIC BASE PEDESTAL (Square mounting plate + Lathe pedestal + InstancedMesh bolts + decals) ---
  const baseGroup = new THREE.Group();

  // Heavy chamfered square steel mounting plate bolted to workbench
  if (!isGhost) {
    const mpShape = new THREE.Shape();
    const mpHalf = 148 * MM, mpCh = 18 * MM;
    mpShape.moveTo(-mpHalf + mpCh, -mpHalf);
    mpShape.lineTo(mpHalf - mpCh, -mpHalf);
    mpShape.lineTo(mpHalf, -mpHalf + mpCh);
    mpShape.lineTo(mpHalf, mpHalf - mpCh);
    mpShape.lineTo(mpHalf - mpCh, mpHalf);
    mpShape.lineTo(-mpHalf + mpCh, mpHalf);
    mpShape.lineTo(-mpHalf, mpHalf - mpCh);
    mpShape.lineTo(-mpHalf, -mpHalf + mpCh);
    mpShape.closePath();
    const mpGeo = new THREE.ExtrudeGeometry(mpShape, {
      depth: 10 * MM,
      bevelEnabled: true,
      bevelThickness: 2 * MM,
      bevelSize: 2 * MM,
      bevelSegments: 2,
    });
    const mountPlate = new THREE.Mesh(mpGeo, darkAnodizedMat);
    mountPlate.position.z = 1 * MM;
    mountPlate.castShadow = true;
    mountPlate.receiveShadow = true;
    baseGroup.add(mountPlate);

    // 4x corner anchor M12 hex bolts + washers
    const ancInst = new THREE.InstancedMesh(cylZ(9, 9, 12, 6), brushedAluMat, 4);
    const ancWash = new THREE.InstancedMesh(cylZ(13, 13, 3, 20), brushedAluMat, 4);
    const dummy = new THREE.Object3D();
    let ai = 0;
    for (const sx of [-1, 1]) {
      for (const sy of [-1, 1]) {
        dummy.position.set(sx * 118 * MM, sy * 118 * MM, 17 * MM);
        dummy.rotation.set(0, 0, Math.PI / 6);
        dummy.updateMatrix();
        ancInst.setMatrixAt(ai, dummy.matrix);
        dummy.position.z = 12.5 * MM;
        dummy.updateMatrix();
        ancWash.setMatrixAt(ai, dummy.matrix);
        ai += 1;
      }
    }
    ancInst.instanceMatrix.needsUpdate = true;
    ancWash.instanceMatrix.needsUpdate = true;
    baseGroup.add(ancInst, ancWash);
  }

  const baseProfile = [
    new THREE.Vector2(0.0, 12 * MM),
    new THREE.Vector2(134 * MM, 12 * MM),
    new THREE.Vector2(134 * MM, 24 * MM),
    new THREE.Vector2(126 * MM, 32 * MM),
    new THREE.Vector2(104 * MM, 36 * MM),
    new THREE.Vector2(94 * MM, 62 * MM),
    new THREE.Vector2(82 * MM, 178 * MM),
    new THREE.Vector2(86 * MM, 184 * MM),
    new THREE.Vector2(86 * MM, 192 * MM),
    new THREE.Vector2(0.0, 192 * MM),
  ];
  const baseLatheGeo = new THREE.LatheGeometry(baseProfile, 44);
  baseLatheGeo.rotateX(Math.PI / 2);
  const pedestal = new THREE.Mesh(baseLatheGeo, secondaryMat);
  if (!isGhost) {
    pedestal.castShadow = true;
    pedestal.receiveShadow = true;
  }
  baseGroup.add(pedestal);

  // Matte black elastomer bearing seal between pedestal and rotating turret
  if (!isGhost) {
    const j1Seal = new THREE.Mesh(new THREE.TorusGeometry(84 * MM, 4.5 * MM, 10, 44), rubberMat);
    j1Seal.position.z = 192 * MM;
    baseGroup.add(j1Seal);
  }

  // Contact AO shadow grounded right below mounting plate
  if (!isGhost && aoTex) {
    const ao = new THREE.Mesh(
      new THREE.PlaneGeometry(0.46, 0.46),
      new THREE.MeshBasicMaterial({ map: aoTex, transparent: true, depthWrite: false, opacity: 0.78 }),
    );
    ao.position.z = 0.0009;
    baseGroup.add(ao);
  }

  // Instanced socket-head hex cap bolts (8x) + washers around pedestal flange
  addBoltCircle(baseGroup, 114, 8, 6.8, 12, 'z', brushedAluMat, [0, 0, 32]);

  // 8x chamfered cast strengthening gusset ribs radiating around pedestal base
  if (!isGhost) {
    const ribShape = new THREE.Shape();
    ribShape.moveTo(0, 0);
    ribShape.lineTo(36 * MM, 0);
    ribShape.lineTo(14 * MM, 64 * MM);
    ribShape.lineTo(0, 74 * MM);
    ribShape.closePath();
    const ribGeo = new THREE.ExtrudeGeometry(ribShape, { depth: 8 * MM, bevelEnabled: true, bevelSize: 1 * MM, bevelThickness: 1 * MM, bevelSegments: 1 });
    ribGeo.rotateX(Math.PI / 2);
    ribGeo.translate(0, 4 * MM, 0);
    const ribInst = new THREE.InstancedMesh(ribGeo, secondaryMat, 8);
    const dummy = new THREE.Object3D();
    for (let i = 0; i < 8; i++) {
      const ang = ((i + 0.5) / 8) * Math.PI * 2;
      dummy.position.set(Math.cos(ang) * 88 * MM, Math.sin(ang) * 88 * MM, 28 * MM);
      dummy.rotation.set(0, 0, ang);
      dummy.updateMatrix();
      ribInst.setMatrixAt(i, dummy.matrix);
    }
    ribInst.instanceMatrix.needsUpdate = true;
    ribInst.castShadow = true;
    baseGroup.add(ribInst);
  }

  if (!isGhost) {
    // Nameplate & BHP Warning Triangle decals flush with tapered pedestal surface
    const plate = new THREE.Mesh(
      new THREE.PlaneGeometry(80 * MM, 30 * MM),
      new THREE.MeshBasicMaterial({ map: plateTex }),
    );
    plate.position.set(68 * MM, -62 * MM, 102 * MM);
    plate.rotation.set(Math.PI / 2, 0.83, 0);
    plate.rotateX(-0.08);
    baseGroup.add(plate);

    const warn = new THREE.Mesh(
      new THREE.PlaneGeometry(34 * MM, 34 * MM),
      new THREE.MeshBasicMaterial({ map: warnTex, transparent: true }),
    );
    warn.position.set(-40 * MM, -82.5 * MM, 118 * MM);
    warn.rotation.set(Math.PI / 2, -0.45, 0);
    warn.rotateX(-0.08);
    baseGroup.add(warn);

    // Vernier degree scale ring on J1 seam
    const scaleGeo = new THREE.CylinderGeometry(84.5 * MM, 84.5 * MM, 11 * MM, 44, 1, true);
    scaleGeo.rotateX(Math.PI / 2);
    const vernier = new THREE.Mesh(scaleGeo, new THREE.MeshBasicMaterial({ map: vernierTex }));
    vernier.position.z = 199 * MM;
    baseGroup.add(vernier);

    const j1Decal = mkAxisDecal('J1', 36, 18);
    j1Decal.position.set(0, -86 * MM, 168 * MM);
    j1Decal.rotation.x = Math.PI / 2;
    baseGroup.add(j1Decal);
  }

  // Slim crisp LED status ring on base (selective bloom)
  const baseLedRing = new THREE.Mesh(new THREE.TorusGeometry(84.5 * MM, 3.2 * MM, 12, 48), statusLedMat);
  baseLedRing.position.z = 188 * MM;
  baseGroup.add(baseLedRing);
  root.add(baseGroup);

  // --- 1. LINK 1: ROTATING TURRET & SHOULDER ---
  const link1Group = new THREE.Group();
  const turret = new THREE.Mesh(cylZ(76, 80, 82, 36), bodyPaintMat);
  turret.position.z = (204 + 41) * MM;
  registerBody('Kolumna bazy (J1)', turret);
  link1Group.add(turret);

  const shoulderShape = new THREE.Shape();
  shoulderShape.moveTo(-64 * MM, 224 * MM);
  shoulderShape.lineTo(80 * MM, 224 * MM);
  shoulderShape.quadraticCurveTo(96 * MM, 224 * MM, 96 * MM, 240 * MM);
  shoulderShape.lineTo(96 * MM, 314 * MM);
  shoulderShape.quadraticCurveTo(96 * MM, 330 * MM, 78 * MM, 330 * MM);
  shoulderShape.lineTo(-42 * MM, 330 * MM);
  shoulderShape.quadraticCurveTo(-66 * MM, 322 * MM, -66 * MM, 286 * MM);
  shoulderShape.closePath();
  const shoulderGeo = new THREE.ExtrudeGeometry(shoulderShape, {
    depth: 82 * MM,
    bevelEnabled: !isGhost,
    bevelThickness: 6 * MM,
    bevelSize: 5 * MM,
    bevelSegments: 3,
  });
  shoulderGeo.rotateX(Math.PI / 2);
  shoulderGeo.translate(0, 41 * MM, 0);
  const shoulderBlock = new THREE.Mesh(shoulderGeo, bodyPaintMat);
  registerBody('Kolumna bazy (J1)', shoulderBlock);
  link1Group.add(shoulderBlock);

  if (!isGhost) {
    // Harting / M12 connector block on rear turret
    const harting = new THREE.Mesh(new THREE.BoxGeometry(24 * MM, 34 * MM, 34 * MM), darkAnodizedMat);
    harting.position.set(-76 * MM, -24 * MM, 244 * MM);
    link1Group.add(harting);

    const j1Motor = buildFinnedServo(27, 64, 'z', darkAnodizedMat, brushedAluMat);
    j1Motor.position.set(-54 * MM, 0, 260 * MM);
    link1Group.add(j1Motor);

    const j2Motor = buildFinnedServo(37, 74, 'y', darkAnodizedMat, brushedAluMat);
    j2Motor.position.set(JOINTS[0].a * MM, -86 * MM, JOINTS[0].d * MM);
    link1Group.add(j2Motor);

    const j2Decal = mkAxisDecal('J2', 32, 16);
    j2Decal.position.set(JOINTS[0].a * MM, -52 * MM, 250 * MM);
    j2Decal.rotation.x = Math.PI / 2;
    link1Group.add(j2Decal);
  }

  const j2Collar = new THREE.Mesh(cylY(48, 48, 12, 32), brushedAluMat);
  j2Collar.position.set(JOINTS[0].a * MM, 49 * MM, JOINTS[0].d * MM);
  link1Group.add(j2Collar);
  addBoltCircle(link1Group, 39, 8, 3.2, 6, 'y', darkAnodizedMat, [JOINTS[0].a, 54, JOINTS[0].d]);
  if (!isGhost) {
    const j2Seal = new THREE.Mesh(new THREE.TorusGeometry(47 * MM, 3.5 * MM, 8, 32), rubberMat);
    j2Seal.rotation.x = Math.PI / 2;
    j2Seal.position.set(JOINTS[0].a * MM, 43 * MM, JOINTS[0].d * MM);
    link1Group.add(j2Seal);
  }

  const cableAnchor1 = new THREE.Object3D();
  cableAnchor1.position.set(-76 * MM, 28 * MM, 295 * MM);
  link1Group.add(cableAnchor1);
  // Physical clamp ring bracket
  if (!isGhost) {
    const clamp1 = new THREE.Mesh(new THREE.TorusGeometry(15 * MM, 3 * MM, 8, 20), brushedAluMat);
    clamp1.position.copy(cableAnchor1.position);
    link1Group.add(clamp1);
  }
  root.add(link1Group);

  // --- 2. LINK 2: SCULPTED LOWER ARM ---
  const link2Group = new THREE.Group();
  const l2 = JOINTS[1].a;

  const armShape = new THREE.Shape();
  armShape.moveTo(-l2 * MM, -42 * MM);
  armShape.lineTo(0, -32 * MM);
  armShape.absarc(0, 0, 32 * MM, -Math.PI / 2, Math.PI / 2, false);
  armShape.lineTo(-l2 * MM, 42 * MM);
  armShape.absarc(-l2 * MM, 0, 42 * MM, Math.PI / 2, -Math.PI / 2, false);
  const armGeo = new THREE.ExtrudeGeometry(armShape, {
    depth: 48 * MM,
    bevelEnabled: !isGhost,
    bevelThickness: 6 * MM,
    bevelSize: 5 * MM,
    bevelSegments: 3,
  });
  armGeo.translate(0, 0, -24 * MM);
  const armMesh = new THREE.Mesh(armGeo, bodyPaintMat);
  armMesh.position.z = 56 * MM;
  registerBody('Ramię dolne (J2–J3)', armMesh);
  link2Group.add(armMesh);

  if (!isGhost) {
    // Machined service hatch & structural casting ribs along lower arm
    const plate = new THREE.Mesh(new THREE.BoxGeometry((l2 - 86) * MM, 24 * MM, 6 * MM), brushedAluMat);
    plate.position.set(-(l2 / 2) * MM, 0, 86 * MM);
    link2Group.add(plate);
    for (const ry of [-32 * MM, 32 * MM]) {
      const rib = new THREE.Mesh(new THREE.BoxGeometry((l2 - 96) * MM, 7 * MM, 5 * MM), secondaryMat);
      rib.position.set(-(l2 / 2) * MM, ry, 83 * MM);
      link2Group.add(rib);
    }

    const warn2 = new THREE.Mesh(
      new THREE.PlaneGeometry(28 * MM, 28 * MM),
      new THREE.MeshBasicMaterial({ map: warnTex, transparent: true }),
    );
    warn2.position.set(-(l2 * 0.65) * MM, 0, 90.2 * MM);
    link2Group.add(warn2);

    const j3Decal = mkAxisDecal('J3', 32, 16);
    j3Decal.position.set(-28 * MM, 0, 90.2 * MM);
    link2Group.add(j3Decal);
  }

  const shoulderDrum = new THREE.Mesh(cylZ(46, 46, 98, 36), brushedAluMat);
  shoulderDrum.position.set(-l2 * MM, 0, 38 * MM);
  registerBody('Ramię dolne (J2–J3)', shoulderDrum);
  link2Group.add(shoulderDrum);
  addBoltCircle(link2Group, 36, 8, 3.0, 6, 'z', darkAnodizedMat, [-l2, 0, 87]);

  const elbowDrum = new THREE.Mesh(cylZ(40, 40, 108, 36), secondaryMat);
  elbowDrum.position.set(0, 0, 36 * MM);
  registerBody('Ramię dolne (J2–J3)', elbowDrum);
  link2Group.add(elbowDrum);
  addBoltCircle(link2Group, 32, 8, 2.8, 6, 'z', brushedAluMat, [0, 0, -18]);

  if (!isGhost) {
    const j3Ring = new THREE.Mesh(cylZ(43, 43, 10, 36), accentRingMat);
    j3Ring.position.set(0, 0, -14 * MM);
    link2Group.add(j3Ring);

    const j3Motor = buildFinnedServo(32, 48, 'z', darkAnodizedMat, brushedAluMat);
    j3Motor.position.set(0, 0, 102 * MM);
    link2Group.add(j3Motor);
  }

  const cableAnchor2 = new THREE.Object3D();
  cableAnchor2.position.set(-(l2 * 0.52) * MM, 54 * MM, 68 * MM);
  link2Group.add(cableAnchor2);
  if (!isGhost) {
    const clamp2 = new THREE.Mesh(new THREE.TorusGeometry(14 * MM, 2.8 * MM, 8, 20), darkAnodizedMat);
    clamp2.position.copy(cableAnchor2.position);
    clamp2.rotation.y = Math.PI / 2;
    link2Group.add(clamp2);
  }
  root.add(link2Group);

  // --- 3. LINK 3: ELBOW HOUSING ---
  const link3Group = new THREE.Group();
  const a3 = JOINTS[2].a;

  const elbowShape = new THREE.Shape();
  elbowShape.moveTo(-48 * MM, -32 * MM);
  elbowShape.lineTo(42 * MM, -32 * MM);
  elbowShape.lineTo(42 * MM, 32 * MM);
  elbowShape.lineTo(-48 * MM, 32 * MM);
  elbowShape.closePath();
  const elbowGeo = new THREE.ExtrudeGeometry(elbowShape, {
    depth: 76 * MM,
    bevelEnabled: !isGhost,
    bevelThickness: 5 * MM,
    bevelSize: 4 * MM,
    bevelSegments: 2,
  });
  elbowGeo.translate(0, 0, -38 * MM);
  const elbowBridge = new THREE.Mesh(elbowGeo, bodyPaintMat);
  elbowBridge.position.set((-a3 / 2) * MM, 0, 0);
  registerBody('Łokieć (J3)', elbowBridge);
  link3Group.add(elbowBridge);

  if (!isGhost) {
    const j4RearMotor = buildFinnedServo(35, 78, 'z', darkAnodizedMat, brushedAluMat);
    j4RearMotor.position.set(0, 0, -70 * MM);
    link3Group.add(j4RearMotor);

    const j4Decal = mkAxisDecal('J4', 32, 16);
    j4Decal.position.set(-22 * MM, -38 * MM, 2 * MM);
    j4Decal.rotation.x = Math.PI / 2;
    link3Group.add(j4Decal);
  }

  const forearmBase = new THREE.Mesh(cylZ(34, 41, 112, 32), bodyPaintMat);
  forearmBase.position.set(0, 0, 56 * MM);
  registerBody('Łokieć (J3)', forearmBase);
  link3Group.add(forearmBase);

  const j4Ring = new THREE.Mesh(cylZ(36.5, 36.5, 11, 32), brushedAluMat);
  j4Ring.position.set(0, 0, 116 * MM);
  link3Group.add(j4Ring);
  if (!isGhost) {
    const j4Seal = new THREE.Mesh(new THREE.TorusGeometry(34.5 * MM, 2.8 * MM, 8, 32), rubberMat);
    j4Seal.position.set(0, 0, 122 * MM);
    link3Group.add(j4Seal);
  }
  addBoltCircle(link3Group, 30, 8, 2.2, 5, 'z', darkAnodizedMat, [0, 0, 119]);

  const cableAnchor3 = new THREE.Object3D();
  cableAnchor3.position.set(50 * MM, 0, -10 * MM);
  link3Group.add(cableAnchor3);
  root.add(link3Group);

  // --- 4. LINK 4: FOREARM & WRIST YOKE ---
  const link4Group = new THREE.Group();
  const d4 = JOINTS[3].d;
  const tubeLen = d4 - 152;

  const forearmTube = new THREE.Mesh(cylY(26, 33.5, tubeLen, 36), bodyPaintMat);
  forearmTube.position.set(0, -(158 - tubeLen / 2) * MM, 0);
  registerBody('Przedramię (J3–J4)', forearmTube);
  link4Group.add(forearmTube);

  const forkGeo = new THREE.BoxGeometry(44 * MM, 72 * MM, 14 * MM);
  const forkLeft = new THREE.Mesh(forkGeo, secondaryMat);
  forkLeft.position.set(0, -14 * MM, 28 * MM);
  registerBody('Przedramię (J3–J4)', forkLeft);
  link4Group.add(forkLeft);

  const forkRight = new THREE.Mesh(forkGeo, secondaryMat);
  forkRight.position.set(0, -14 * MM, -28 * MM);
  registerBody('Przedramię (J3–J4)', forkRight);
  link4Group.add(forkRight);

  const forkBridge = new THREE.Mesh(new THREE.BoxGeometry(48 * MM, 20 * MM, 72 * MM), brushedAluMat);
  forkBridge.position.set(0, -44 * MM, 0);
  registerBody('Przedramię (J3–J4)', forkBridge);
  link4Group.add(forkBridge);

  const j5RingL = new THREE.Mesh(cylZ(25, 25, 8, 32), accentRingMat);
  j5RingL.position.set(0, 0, 38 * MM);
  const j5RingR = new THREE.Mesh(cylZ(25, 25, 8, 32), accentRingMat);
  j5RingR.position.set(0, 0, -38 * MM);
  link4Group.add(j5RingL, j5RingR);

  if (!isGhost) {
    const j5Decal = mkAxisDecal('J5', 26, 13);
    j5Decal.position.set(22.5 * MM, -16 * MM, 28 * MM);
    j5Decal.rotation.y = Math.PI / 2;
    link4Group.add(j5Decal);
  }

  const cableAnchor4 = new THREE.Object3D();
  cableAnchor4.position.set(34 * MM, -92 * MM, 18 * MM);
  link4Group.add(cableAnchor4);
  root.add(link4Group);

  // --- 5. LINK 5: WRIST PITCH HUB (LatheGeometry spindle) ---
  const link5Group = new THREE.Group();
  const d6 = JOINTS[5].d;
  const wristCore = new THREE.Mesh(cylY(25, 25, 44, 32), secondaryMat);
  registerBody('Nadgarstek (J5–J6)', wristCore);
  link5Group.add(wristCore);

  const neckProf = [
    new THREE.Vector2(0, 0),
    new THREE.Vector2(28 * MM, 0),
    new THREE.Vector2(28 * MM, 16 * MM),
    new THREE.Vector2(23 * MM, 22 * MM),
    new THREE.Vector2(23 * MM, (d6 - 14) * MM),
    new THREE.Vector2(26 * MM, (d6 - 12) * MM),
    new THREE.Vector2(0, (d6 - 12) * MM),
  ];
  const neckGeo = new THREE.LatheGeometry(neckProf, 32);
  neckGeo.rotateX(Math.PI / 2);
  const wristNeck = new THREE.Mesh(neckGeo, brushedAluMat);
  registerBody('Nadgarstek (J5–J6)', wristNeck);
  link5Group.add(wristNeck);

  const wristLedRing = new THREE.Mesh(new THREE.TorusGeometry(27.5 * MM, 2.5 * MM, 12, 36), statusLedMat);
  wristLedRing.position.set(0, 0, (d6 - 14) * MM);
  link5Group.add(wristLedRing);
  root.add(link5Group);

  // --- 6. LINK 6: ISO FLANGE + 4 DETAILED END-EFFECTORS ---
  const link6Group = new THREE.Group();
  const flange = new THREE.Mesh(cylZ(29, 29, 10, 36), brushedAluMat);
  flange.position.set(0, 0, -5 * MM);
  link6Group.add(flange);

  if (!isGhost) {
    const fBolts = new THREE.InstancedMesh(cylZ(2.6, 2.6, 12, 6), darkAnodizedMat, 6);
    const dummy = new THREE.Object3D();
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      dummy.position.set(Math.cos(a) * 21 * MM, Math.sin(a) * 21 * MM, -5 * MM);
      dummy.updateMatrix();
      fBolts.setMatrixAt(i, dummy.matrix);
    }
    fBolts.instanceMatrix.needsUpdate = true;
    link6Group.add(fBolts);

    const j6Decal = mkAxisDecal('J6', 24, 12);
    j6Decal.position.set(0, -29.5 * MM, -5 * MM);
    j6Decal.rotation.x = Math.PI / 2;
    link6Group.add(j6Decal);
  }

  // Tool A: CNC-Machined Parallel 2-Finger Gripper with adapter flange, linear guide rails & stepped jaws
  const gripperGroup = new THREE.Group();
  // Mounting adapter flange between ISO wrist & gripper housing
  const gripAdapter = new THREE.Mesh(cylZ(28, 28, 8, 32), brushedAluMat);
  gripAdapter.position.set(0, 0, 4 * MM);
  gripperGroup.add(gripAdapter);

  const gripShape = new THREE.Shape();
  gripShape.moveTo(-46 * MM, -22 * MM);
  gripShape.lineTo(46 * MM, -22 * MM);
  gripShape.lineTo(46 * MM, 22 * MM);
  gripShape.lineTo(-46 * MM, 22 * MM);
  gripShape.closePath();
  const gripBodyGeo = new THREE.ExtrudeGeometry(gripShape, {
    depth: 40 * MM,
    bevelEnabled: !isGhost,
    bevelThickness: 2.5 * MM,
    bevelSize: 2 * MM,
    bevelSegments: 2,
  });
  const gripperBody = new THREE.Mesh(gripBodyGeo, darkAnodizedMat);
  gripperBody.position.set(0, 0, 6 * MM);
  registerBody('Narzędzie (TCP)', gripperBody);
  gripperGroup.add(gripperBody);

  // Subtle side anodized accent bars & status slit
  if (!isGhost) {
    const gAccent = new THREE.Mesh(new THREE.BoxGeometry(58 * MM, 4 * MM, 6 * MM), accentRingMat);
    gAccent.position.set(0, -24.5 * MM, 26 * MM);
    gripperGroup.add(gAccent);
  }

  // Twin hardened steel linear guide rails on front face
  for (const gy of [-10 * MM, 10 * MM]) {
    const rod = new THREE.Mesh(new THREE.CylinderGeometry(3.4 * MM, 3.4 * MM, 90 * MM, 14), brushedAluMat);
    rod.rotation.z = Math.PI / 2;
    rod.position.set(0, gy, 50 * MM);
    gripperGroup.add(rod);
  }

  const fingerLen = TOOLS.gripper.tcpOffsetZ + TOOLS.gripper.tipExtraZ - 54;
  const fingerThick = 11, fingerDepth = 26;
  const jawCarriageGeo = new THREE.BoxGeometry(16 * MM, 30 * MM, 12 * MM);
  const fingerGeo = new THREE.BoxGeometry(fingerThick * MM, fingerDepth * MM, fingerLen * MM);
  const fingerLeft = new THREE.Mesh(fingerGeo, brushedAluMat);
  fingerLeft.position.set(0, 0, (54 + fingerLen / 2) * MM);
  registerBody('Narzędzie (TCP)', fingerLeft);
  const fingerRight = new THREE.Mesh(fingerGeo, brushedAluMat);
  fingerRight.position.set(0, 0, (54 + fingerLen / 2) * MM);
  registerBody('Narzędzie (TCP)', fingerRight);

  // Sliding anodized guide carriages mounted behind each jaw
  const carriageL = new THREE.Mesh(jawCarriageGeo, secondaryMat);
  carriageL.position.set(0, 0, -(fingerLen / 2 - 4) * MM);
  const carriageR = new THREE.Mesh(jawCarriageGeo, secondaryMat);
  carriageR.position.set(0, 0, -(fingerLen / 2 - 4) * MM);
  fingerLeft.add(carriageL);
  fingerRight.add(carriageR);

  const padGeo = new THREE.BoxGeometry(3.4 * MM, (fingerDepth - 2) * MM, (fingerLen - 10) * MM);
  const padLeft = new THREE.Mesh(padGeo, rubberMat);
  padLeft.position.set((fingerThick / 2 + 0.5) * MM, 0, 3 * MM);
  fingerLeft.add(padLeft);
  const padRight = new THREE.Mesh(padGeo, rubberMat);
  padRight.position.set(-(fingerThick / 2 + 0.5) * MM, 0, 3 * MM);
  fingerRight.add(padRight);

  gripperGroup.add(fingerLeft, fingerRight);
  link6Group.add(gripperGroup);

  // Tool B: Vacuum Suction Cup with LatheGeometry rubber bellows & blue push fitting
  const vacuumGroup = new THREE.Group();
  const vacManifold = new THREE.Mesh(cylZ(26, 28, 40, 28), darkAnodizedMat);
  vacManifold.position.set(0, 0, 20 * MM);
  registerBody('Narzędzie (TCP)', vacManifold);
  const vacFitting = new THREE.Mesh(cylY(5, 5, 16, 12), blueTubeMat);
  vacFitting.position.set(0, 30 * MM, 22 * MM);
  const vacStem = new THREE.Mesh(cylZ(9.5, 11.5, 36, 24), brushedAluMat);
  vacStem.position.set(0, 0, 58 * MM);
  registerBody('Narzędzie (TCP)', vacStem);

  const bellowProf = [
    new THREE.Vector2(10 * MM, 74 * MM),
    new THREE.Vector2(20 * MM, 80 * MM),
    new THREE.Vector2(12 * MM, 86 * MM),
    new THREE.Vector2(24 * MM, 93 * MM),
    new THREE.Vector2(16 * MM, 99 * MM),
    new THREE.Vector2(32 * MM, 108 * MM),
    new THREE.Vector2(28 * MM, 108 * MM),
    new THREE.Vector2(12 * MM, 94 * MM),
    new THREE.Vector2(0, 90 * MM),
  ];
  const bellowGeo = new THREE.LatheGeometry(bellowProf, 32);
  bellowGeo.rotateX(Math.PI / 2);
  const vacCup = new THREE.Mesh(bellowGeo, rubberMat);
  registerBody('Narzędzie (TCP)', vacCup);

  const vacLed = new THREE.Mesh(new THREE.BoxGeometry(10 * MM, 5 * MM, 10 * MM), vacuumLedMat);
  vacLed.position.set(27 * MM, 0, 22 * MM);
  vacuumGroup.add(vacManifold, vacFitting, vacStem, vacCup, vacLed);
  vacuumGroup.visible = false;
  link6Group.add(vacuumGroup);

  // Tool C: Welding Torch with curved gooseneck & gleaming copper gas nozzle
  const welderGroup = new THREE.Group();
  const weldBase = new THREE.Mesh(cylZ(22, 26, 34, 24), darkAnodizedMat);
  weldBase.position.set(0, 0, 17 * MM);
  registerBody('Narzędzie (TCP)', weldBase);
  const swanCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0, 32 * MM),
    new THREE.Vector3(0, -10 * MM, 56 * MM),
    new THREE.Vector3(0, -4 * MM, 84 * MM),
    new THREE.Vector3(0, 0, 104 * MM),
  ]);
  const swanGeo = new THREE.TubeGeometry(swanCurve, 20, 8.5 * MM, 16, false);
  const swanTube = new THREE.Mesh(swanGeo, brushedAluMat);
  registerBody('Narzędzie (TCP)', swanTube);
  const insulator = new THREE.Mesh(cylZ(12.5, 11.5, 12, 24), darkAnodizedMat);
  insulator.position.set(0, 0, 106 * MM);
  const nozzleProf = [
    new THREE.Vector2(0, 110 * MM),
    new THREE.Vector2(13.5 * MM, 110 * MM),
    new THREE.Vector2(13.5 * MM, 122 * MM),
    new THREE.Vector2(9.2 * MM, 140 * MM),
    new THREE.Vector2(7.0 * MM, 140 * MM),
    new THREE.Vector2(7.0 * MM, 122 * MM),
  ];
  const nozzleGeo = new THREE.LatheGeometry(nozzleProf, 28);
  nozzleGeo.rotateX(Math.PI / 2);
  const copperNozzle = new THREE.Mesh(nozzleGeo, copperMat);
  const contactTip = new THREE.Mesh(cylZ(2.2, 3.2, 16, 16), copperMat);
  contactTip.position.set(0, 0, 140 * MM);
  welderGroup.add(weldBase, swanTube, insulator, copperNozzle, contactTip);
  welderGroup.visible = false;
  link6Group.add(welderGroup);

  // Tool D: Precision Spring-Loaded Technical Plotter
  const plotterGroup = new THREE.Group();
  const plotCollar = new THREE.Mesh(cylZ(20, 22, 34, 24), darkAnodizedMat);
  plotCollar.position.set(0, 0, 17 * MM);
  registerBody('Narzędzie (TCP)', plotCollar);
  const plotBarrel = new THREE.Mesh(cylZ(9, 11, 66, 24), brushedAluMat);
  plotBarrel.position.set(0, 0, 66 * MM);
  registerBody('Narzędzie (TCP)', plotBarrel);
  const brassNut = new THREE.Mesh(cylZ(11, 11, 10, 6), copperMat);
  brassNut.position.set(0, 0, 96 * MM);
  const plotCone = new THREE.Mesh(cylZ(1.8, 8.2, 27, 20), accentRingMat);
  plotCone.position.set(0, 0, 114.5 * MM);
  plotterGroup.add(plotCollar, plotBarrel, brassNut, plotCone);
  plotterGroup.visible = false;
  link6Group.add(plotterGroup);

  root.add(link6Group);

  const tcpAxes = createAxisTriad(0.11, 0.0028);
  if (isGhost) tcpAxes.visible = false;
  root.add(tcpAxes);

  // Dual dynamic cables (main black corrugated conduit + blue 6 mm pneumatic tube)
  const mainCable = isGhost ? null : new DynamicCableTube(cableMat, 0.0112, true, 40);
  const airTube = isGhost ? null : new DynamicCableTube(blueTubeMat, 0.0036, false, 40);
  if (mainCable) root.add(mainCable.mesh);
  if (airTube) root.add(airTube.mesh);

  const c1 = new THREE.Vector3(), c2 = new THREE.Vector3(), c3 = new THREE.Vector3(), c4 = new THREE.Vector3(), cMid = new THREE.Vector3();
  const at1 = new THREE.Vector3(), at2 = new THREE.Vector3(), at3 = new THREE.Vector3(), at4 = new THREE.Vector3(), atMid = new THREE.Vector3();

  const originalMats = new Map<THREE.Mesh, THREE.Material>();
  linkMeshGroups.forEach((meshes) => meshes.forEach((m) => originalMats.set(m, m.material as THREE.Material)));
  let activeTheme: RobotThemeId | null = null;

  const updateFromFK: RobotMeshRig['updateFromFK'] = (fk, q1Rad, opts) => {
    if (!isGhost && opts.theme !== activeTheme) {
      activeTheme = opts.theme;
      const p = ROBOT_THEMES[opts.theme];
      const mat = bodyPaintMat as THREE.MeshPhysicalMaterial;
      mat.color.setHex(p.body);
      mat.metalness = p.metalness;
      mat.clearcoat = p.clearcoat;
      (secondaryMat as THREE.MeshPhysicalMaterial).color.setHex(p.secondary);
      (accentRingMat as THREE.MeshPhysicalMaterial).color.setHex(p.accent);
    }

    link1Group.rotation.set(0, 0, q1Rad);
    link1Group.updateMatrixWorld(true);
    setMatrixFromMat4(link2Group, fk.frames[2]);
    setMatrixFromMat4(link3Group, fk.frames[3]);
    setMatrixFromMat4(link4Group, fk.frames[4]);
    setMatrixFromMat4(link5Group, fk.frames[5]);
    setMatrixFromMat4(link6Group, fk.frames[6]);
    setMatrixFromMat4(tcpAxes, fk.tcpMatrix);
    link2Group.updateMatrixWorld(true);
    link3Group.updateMatrixWorld(true);
    link4Group.updateMatrixWorld(true);

    gripperGroup.visible = opts.activeToolId === 'gripper';
    vacuumGroup.visible = opts.activeToolId === 'vacuum';
    welderGroup.visible = opts.activeToolId === 'welder';
    plotterGroup.visible = opts.activeToolId === 'plotter';

    const halfGapMm = 25 + 16 * Math.max(0, Math.min(1, opts.gripperOpenFactor));
    const fingerCenterX = (halfGapMm + fingerThick / 2) * MM;
    fingerLeft.position.x = -fingerCenterX;
    fingerRight.position.x = fingerCenterX;

    if (!isGhost) {
      const vacOn = opts.activeToolId === 'vacuum' && opts.gripperOpenFactor < 0.35;
      (vacuumLedMat as THREE.MeshStandardMaterial).emissiveIntensity = vacOn ? 2.6 : 0.0;

      const led = statusLedMat as THREE.MeshStandardMaterial;
      if (opts.statusCode === 'KOLIZJA' || opts.statusCode === 'E-STOP') {
        led.color.setHex(0xef4444); led.emissive.setHex(0xef4444); led.emissiveIntensity = 2.8;
      } else if (opts.statusCode === 'OSOBLIWOŚĆ' || opts.statusCode === 'LIMIT OSI') {
        led.color.setHex(0xf59e0b); led.emissive.setHex(0xf59e0b); led.emissiveIntensity = 2.1;
      } else if (opts.isMoving) {
        led.color.setHex(0x22c55e); led.emissive.setHex(0x22c55e); led.emissiveIntensity = 2.2;
      } else {
        led.color.setHex(0x22c55e); led.emissive.setHex(0x22c55e); led.emissiveIntensity = 1.4;
      }
    }

    if (mainCable && airTube) {
      if (root.parent) root.parent.updateMatrixWorld(true);
      else root.updateMatrixWorld(true);
      cableAnchor1.getWorldPosition(c1);
      cableAnchor2.getWorldPosition(c2);
      cableAnchor3.getWorldPosition(c3);
      cableAnchor4.getWorldPosition(c4);
      root.worldToLocal(c1);
      root.worldToLocal(c2);
      root.worldToLocal(c3);
      root.worldToLocal(c4);
      cMid.lerpVectors(c2, c3, 0.5);
      cMid.z += 0.056;
      mainCable.update([c1, c2, cMid, c3, c4]);

      at1.copy(c1).y += 0.015;
      at2.copy(c2).y += 0.014;
      at3.copy(c3).x += 0.014;
      at4.copy(c4).x += 0.012;
      atMid.copy(cMid);
      atMid.z += 0.013;
      airTube.update([at1, at2, atMid, at3, at4]);
    }

    if (!isGhost) {
      linkMeshGroups.forEach((meshes, linkName) => {
        const hit = opts.collidingLinks.has(linkName);
        for (const m of meshes) {
          const targetMat = hit ? collisionMat : originalMats.get(m)!;
          if (m.material !== targetMat) m.material = targetMat;
        }
      });
    }
  };

  const dispose = () => {
    mainCable?.dispose();
    airTube?.dispose();
    if (ownsAssets && assets) {
      assets.dispose();
    }
    root.traverse((obj) => {
      if (obj instanceof THREE.Mesh || obj instanceof THREE.InstancedMesh) {
        obj.geometry.dispose();
        const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
        for (const mat of mats) mat.dispose();
      }
    });
  };

  return { root, tcpAxes, updateFromFK, dispose };
}
