import * as THREE from 'three';
import type { Vec3 } from '../kinematics';
import type { PlotterStroke } from '../types/program';
import { MM } from './robotMesh';

const MAX_SPARKS = 180;
const MAX_WELD_BEADS = 900;
const MAX_HOT_TAIL = 72;
const COOLING_DURATION_MS = 2400;

interface SparkParticle {
  active: boolean;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  life: number;
  maxLife: number;
}

/**
 * Photorealistic welding & plotting effects:
 * - Blue-white incandescent arc core sphere (selective Bloom HDR)
 * - Flickering dynamic arc PointLight reflecting across metal armor & steel plate
 * - Gravity-bouncing spark particles
 * - Cooling weld bead tail glowing white-hot -> orange -> crimson -> cooled gleaming silver bead
 * - Persistent plotter strokes
 */
export class ProcessEffectsRig {
  public readonly root = new THREE.Group();

  private sparkGeo: THREE.BufferGeometry;
  private sparkPositions = new Float32Array(MAX_SPARKS * 3);
  private sparkPoints: THREE.Points;
  private sparks: SparkParticle[] = [];
  private sparkLight: THREE.PointLight;
  private arcCore: THREE.Mesh;

  private beadMesh: THREE.InstancedMesh;
  private hotTailMesh: THREE.InstancedMesh;
  private beadDummy = new THREE.Object3D();
  private beadBirthTimesMs: number[] = [];
  private beadPositions: Vec3[] = [];
  private lastBeadCount = -1;
  private hotColor = new THREE.Color();

  private plotterGroup = new THREE.Group();
  private lastPlotterRef: unknown = null;

  constructor() {
    for (let i = 0; i < MAX_SPARKS; i++) {
      this.sparks.push({ active: false, pos: new THREE.Vector3(0, 0, -10), vel: new THREE.Vector3(), life: 0, maxLife: 0.4 });
      this.sparkPositions[i * 3 + 2] = -10;
    }

    this.sparkGeo = new THREE.BufferGeometry();
    this.sparkGeo.setAttribute('position', new THREE.BufferAttribute(this.sparkPositions, 3));
    this.sparkPoints = new THREE.Points(
      this.sparkGeo,
      new THREE.PointsMaterial({
        color: new THREE.Color(2.2, 1.35, 0.5),
        size: 0.011,
        transparent: true,
        opacity: 0.96,
        depthWrite: false,
        toneMapped: false,
      }),
    );
    this.sparkPoints.frustumCulled = false;
    this.root.add(this.sparkPoints);

    // Blue-white HDR arc core (calibrated so bloom stays tight & photographic)
    this.arcCore = new THREE.Mesh(
      new THREE.SphereGeometry(0.0075, 12, 12),
      new THREE.MeshBasicMaterial({ color: new THREE.Color(1.9, 2.25, 3.2), toneMapped: false }),
    );
    this.arcCore.visible = false;
    this.root.add(this.arcCore);

    this.sparkLight = new THREE.PointLight(0x93c5fd, 0, 0.95, 1.6);
    this.root.add(this.sparkLight);

    // Cooled gleaming silver-steel weld beads
    const beadGeo = new THREE.SphereGeometry(0.0049, 8, 6);
    const beadMat = new THREE.MeshStandardMaterial({
      color: 0xcbd5e1,
      metalness: 0.94,
      roughness: 0.22,
    });
    this.beadMesh = new THREE.InstancedMesh(beadGeo, beadMat, MAX_WELD_BEADS);
    this.beadMesh.count = 0;
    this.beadMesh.frustumCulled = false;
    this.root.add(this.beadMesh);

    // Freshly laid incandescent cooling weld tail (selective HDR Bloom!)
    const hotGeo = new THREE.SphereGeometry(0.0053, 8, 6);
    const hotMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.95,
      toneMapped: false,
    });
    this.hotTailMesh = new THREE.InstancedMesh(hotGeo, hotMat, MAX_HOT_TAIL);
    this.hotTailMesh.count = 0;
    this.hotTailMesh.frustumCulled = false;
    this.root.add(this.hotTailMesh);

    this.root.add(this.plotterGroup);
  }

  private emitSpark(origin: THREE.Vector3): void {
    const slot = this.sparks.find((s) => !s.active);
    if (!slot) return;
    slot.active = true;
    slot.pos.copy(origin);
    const ang = Math.random() * Math.PI * 2;
    const spd = 0.3 + Math.random() * 0.72;
    slot.vel.set(Math.cos(ang) * spd, Math.sin(ang) * spd, 0.36 + Math.random() * 0.72);
    slot.life = 0;
    slot.maxLife = 0.22 + Math.random() * 0.32;
  }

  public updateSparks(dtSec: number, weldingActive: boolean, tcpMm: Vec3): void {
    const origin = new THREE.Vector3(tcpMm[0] * MM, tcpMm[1] * MM, tcpMm[2] * MM);

    if (weldingActive) {
      for (let i = 0; i < 7; i++) this.emitSpark(origin);
      this.arcCore.visible = true;
      this.arcCore.position.copy(origin);
      const s = 0.8 + Math.random() * 0.55;
      this.arcCore.scale.set(s, s, s);
      this.sparkLight.position.set(origin.x, origin.y, origin.z + 0.095);
      this.sparkLight.intensity = 0.52 + Math.random() * 0.28;
      this.sparkLight.color.setHex(Math.random() > 0.45 ? 0x93c5fd : 0xfdba74);
    } else {
      this.arcCore.visible = false;
      this.sparkLight.intensity = 0;
    }

    const posAttr = this.sparkGeo.getAttribute('position') as THREE.BufferAttribute;
    for (let i = 0; i < MAX_SPARKS; i++) {
      const s = this.sparks[i]!;
      if (!s.active) { this.sparkPositions[i * 3 + 2] = -10; continue; }
      s.life += dtSec;
      if (s.life >= s.maxLife) { s.active = false; this.sparkPositions[i * 3 + 2] = -10; continue; }
      s.vel.z -= 2.8 * dtSec;
      s.pos.addScaledVector(s.vel, dtSec);
      if (s.pos.z < 0.022) {
        s.pos.z = 0.022;
        s.vel.z = Math.abs(s.vel.z) * 0.4;
        s.vel.x *= 0.72;
        s.vel.y *= 0.72;
      }
      this.sparkPositions[i * 3] = s.pos.x;
      this.sparkPositions[i * 3 + 1] = s.pos.y;
      this.sparkPositions[i * 3 + 2] = s.pos.z;
    }
    posAttr.needsUpdate = true;
  }

  public syncWeldBeads(beads: readonly Vec3[], nowMs: number): void {
    if (beads.length < this.lastBeadCount || beads.length === 0) {
      this.beadBirthTimesMs = [];
      this.beadPositions = [];
      this.lastBeadCount = 0;
    }

    if (beads.length !== this.lastBeadCount) {
      for (let i = this.lastBeadCount; i < beads.length; i++) {
        this.beadPositions.push(beads[i]!);
        this.beadBirthTimesMs.push(nowMs);
      }
      this.lastBeadCount = beads.length;

      const count = Math.min(beads.length, MAX_WELD_BEADS);
      this.beadMesh.count = count;
      for (let i = 0; i < count; i++) {
        const b = beads[i]!;
        this.beadDummy.position.set(b[0] * MM, b[1] * MM, b[2] * MM);
        this.beadDummy.scale.set(1.22, 1.22, 0.56);
        this.beadDummy.updateMatrix();
        this.beadMesh.setMatrixAt(i, this.beadDummy.matrix);
      }
      this.beadMesh.instanceMatrix.needsUpdate = true;
    }

    // Update glowing incandescent cooling tail (white-hot -> orange -> crimson)
    let hotCount = 0;
    for (let i = this.beadPositions.length - 1; i >= 0 && hotCount < MAX_HOT_TAIL; i--) {
      const age = nowMs - (this.beadBirthTimesMs[i] ?? 0);
      if (age >= COOLING_DURATION_MS) continue;
      const t = age / COOLING_DURATION_MS; // 0 = fresh white-hot, 1 = cooled
      const b = this.beadPositions[i]!;
      this.beadDummy.position.set(b[0] * MM, b[1] * MM, (b[2] + 0.5) * MM);
      const shrink = 1.25 - t * 0.45;
      this.beadDummy.scale.set(shrink, shrink, 0.62);
      this.beadDummy.updateMatrix();
      this.hotTailMesh.setMatrixAt(hotCount, this.beadDummy.matrix);

      if (t < 0.25) {
        const k = t / 0.25;
        this.hotColor.setRGB(3.0 - k * 0.4, 2.5 - k * 1.4, 1.8 - k * 1.6);
      } else if (t < 0.65) {
        const k = (t - 0.25) / 0.4;
        this.hotColor.setRGB(2.6 - k * 1.1, 1.1 - k * 0.85, 0.2 - k * 0.15);
      } else {
        const k = (t - 0.65) / 0.35;
        this.hotColor.setRGB(1.5 * (1 - k * 0.8), 0.25 * (1 - k), 0.05 * (1 - k));
      }
      this.hotTailMesh.setColorAt(hotCount, this.hotColor);
      hotCount += 1;
    }
    this.hotTailMesh.count = hotCount;
    if (hotCount > 0) {
      this.hotTailMesh.instanceMatrix.needsUpdate = true;
      if (this.hotTailMesh.instanceColor) this.hotTailMesh.instanceColor.needsUpdate = true;
    }
  }

  public syncPlotterStrokes(strokes: readonly PlotterStroke[]): void {
    if (strokes === this.lastPlotterRef) return;
    this.lastPlotterRef = strokes;
    while (this.plotterGroup.children.length > 0) {
      const c = this.plotterGroup.children[0]!;
      this.plotterGroup.remove(c);
      if (c instanceof THREE.Line) { c.geometry.dispose(); (c.material as THREE.Material).dispose(); }
    }
    for (const stroke of strokes) {
      if (stroke.points.length < 2) continue;
      const pts = new Float32Array(stroke.points.length * 3);
      for (let i = 0; i < stroke.points.length; i++) {
        const p = stroke.points[i]!;
        pts[i * 3] = p[0] * MM;
        pts[i * 3 + 1] = p[1] * MM;
        pts[i * 3 + 2] = p[2] * MM;
      }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(pts, 3));
      this.plotterGroup.add(new THREE.Line(geo, new THREE.LineBasicMaterial({ color: new THREE.Color(stroke.color) })));
    }
  }

  public dispose(): void {
    this.sparkGeo.dispose();
    (this.sparkPoints.material as THREE.Material).dispose();
    this.arcCore.geometry.dispose();
    (this.arcCore.material as THREE.Material).dispose();
    this.beadMesh.geometry.dispose();
    (this.beadMesh.material as THREE.Material).dispose();
    this.hotTailMesh.geometry.dispose();
    (this.hotTailMesh.material as THREE.Material).dispose();
    while (this.plotterGroup.children.length > 0) {
      const c = this.plotterGroup.children[0]!;
      this.plotterGroup.remove(c);
      if (c instanceof THREE.Line) { c.geometry.dispose(); (c.material as THREE.Material).dispose(); }
    }
  }
}
