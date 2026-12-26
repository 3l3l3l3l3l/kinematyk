import * as THREE from 'three';
import type { LightingPreset } from './lightingEnv';

function hash2D(x: number, y: number): number {
  const n = Math.sin(x * 127.1 + y * 311.7) * 43758.5453123;
  return n - Math.floor(n);
}

function configureTex(tex: THREE.CanvasTexture, repeatX = 1, repeatY = 1, isColor = true): THREE.CanvasTexture {
  if (isColor) tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.anisotropy = 8;
  tex.needsUpdate = true;
  return tex;
}

export interface PBRMapSet {
  bumpMap: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
  dispose: () => void;
}

/**
 * Powder-coat micro-texture bump & roughness maps for painted robot castings.
 * Roughness strictly calibrated to 0.35–0.42 (canvas 89..107) when paired with roughness = 1.0.
 */
export function createPowderCoatMaps(): PBRMapSet {
  const size = 256;
  const bCanvas = document.createElement('canvas');
  bCanvas.width = size;
  bCanvas.height = size;
  const bCtx = bCanvas.getContext('2d')!;
  const bImg = bCtx.createImageData(size, size);

  const rCanvas = document.createElement('canvas');
  rCanvas.width = size;
  rCanvas.height = size;
  const rCtx = rCanvas.getContext('2d')!;
  const rImg = rCtx.createImageData(size, size);

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const wave =
        Math.sin(x * 0.48 + y * 0.21) * 0.28 +
        Math.cos(x * 0.27 - y * 0.44) * 0.28 +
        (hash2D(x >> 1, y >> 1) - 0.5) * 0.44;
      const bVal = Math.max(0, Math.min(255, Math.round(128 + wave * 36)));
      // Strictly mapped inside [89..107] -> roughness [0.35..0.42]
      const rVal = Math.max(89, Math.min(107, Math.round(98 + wave * 12)));
      const idx = (y * size + x) * 4;
      bImg.data[idx] = bVal;
      bImg.data[idx + 1] = bVal;
      bImg.data[idx + 2] = bVal;
      bImg.data[idx + 3] = 255;
      rImg.data[idx] = rVal;
      rImg.data[idx + 1] = rVal;
      rImg.data[idx + 2] = rVal;
      rImg.data[idx + 3] = 255;
    }
  }
  bCtx.putImageData(bImg, 0, 0);
  rCtx.putImageData(rImg, 0, 0);

  const bumpMap = configureTex(new THREE.CanvasTexture(bCanvas), 3, 3, false);
  const roughnessMap = configureTex(new THREE.CanvasTexture(rCanvas), 3, 3, false);
  return {
    bumpMap,
    roughnessMap,
    dispose: () => {
      bumpMap.dispose();
      roughnessMap.dispose();
    },
  };
}

/**
 * Brushed steel / anodized aluminum directional mill maps.
 * Roughness strictly calibrated to 0.25–0.32 (canvas 64..82) when paired with roughness = 1.0.
 */
export function createBrushedMetalMaps(): PBRMapSet {
  const size = 256;
  const bCanvas = document.createElement('canvas');
  bCanvas.width = size;
  bCanvas.height = size;
  const bCtx = bCanvas.getContext('2d')!;

  const rCanvas = document.createElement('canvas');
  rCanvas.width = size;
  rCanvas.height = size;
  const rCtx = rCanvas.getContext('2d')!;

  for (let y = 0; y < size; y++) {
    const base =
      Math.sin(y * 2.1) * 12 +
      Math.sin(y * 6.2 + 1.1) * 9 +
      (hash2D(y, 7) - 0.5) * 26;
    const bv = Math.max(0, Math.min(255, Math.round(128 + base * 1.15)));
    // Strictly mapped inside [64..82] -> roughness [0.25..0.32]
    const rv = Math.max(64, Math.min(82, Math.round(73 + base * 0.35)));
    bCtx.fillStyle = `rgb(${bv},${bv},${bv})`;
    bCtx.fillRect(0, y, size, 1);
    rCtx.fillStyle = `rgb(${rv},${rv},${rv})`;
    rCtx.fillRect(0, y, size, 1);
  }

  const bumpMap = configureTex(new THREE.CanvasTexture(bCanvas), 2, 2, false);
  const roughnessMap = configureTex(new THREE.CanvasTexture(rCanvas), 2, 2, false);
  return {
    bumpMap,
    roughnessMap,
    dispose: () => {
      bumpMap.dispose();
      roughnessMap.dispose();
    },
  };
}

/**
 * Subtle matte polymer / elastomer grain map for motor covers, seals, and corrugated conduit.
 * Roughness around 0.85 (canvas 208..226).
 */
export function createPolymerMaps(): PBRMapSet {
  const size = 128;
  const bCanvas = document.createElement('canvas');
  bCanvas.width = size;
  bCanvas.height = size;
  const bCtx = bCanvas.getContext('2d')!;
  const bImg = bCtx.createImageData(size, size);

  const rCanvas = document.createElement('canvas');
  rCanvas.width = size;
  rCanvas.height = size;
  const rCtx = rCanvas.getContext('2d')!;
  const rImg = rCtx.createImageData(size, size);

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const n = hash2D(x * 1.7, y * 1.7) - 0.5;
      const bVal = Math.max(0, Math.min(255, Math.round(128 + n * 48)));
      const rVal = Math.max(208, Math.min(226, Math.round(217 + n * 18)));
      const idx = (y * size + x) * 4;
      bImg.data[idx] = bVal;
      bImg.data[idx + 1] = bVal;
      bImg.data[idx + 2] = bVal;
      bImg.data[idx + 3] = 255;
      rImg.data[idx] = rVal;
      rImg.data[idx + 1] = rVal;
      rImg.data[idx + 2] = rVal;
      rImg.data[idx + 3] = 255;
    }
  }
  bCtx.putImageData(bImg, 0, 0);
  rCtx.putImageData(rImg, 0, 0);

  const bumpMap = configureTex(new THREE.CanvasTexture(bCanvas), 4, 4, false);
  const roughnessMap = configureTex(new THREE.CanvasTexture(rCanvas), 4, 4, false);
  return {
    bumpMap,
    roughnessMap,
    dispose: () => {
      bumpMap.dispose();
      roughnessMap.dispose();
    },
  };
}

/**
 * Seamless matte industrial concrete / epoxy floor with fine aggregate noise,
 * subtle trowel clouding, and recessed expansion joints (dylatacja).
 */
export function createEpoxyFloorMaps(mode: LightingPreset = 'hall'): {
  map: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
  dispose: () => void;
} {
  const size = 512;
  const cCanvas = document.createElement('canvas');
  cCanvas.width = size;
  cCanvas.height = size;
  const ctx = cCanvas.getContext('2d')!;

  const rCanvas = document.createElement('canvas');
  rCanvas.width = size;
  rCanvas.height = size;
  const rCtx = rCanvas.getContext('2d')!;

  const bCanvas = document.createElement('canvas');
  bCanvas.width = size;
  bCanvas.height = size;
  const bCtx = bCanvas.getContext('2d')!;

  const baseColor = mode === 'dark' ? '#1c222b' : mode === 'studio' ? '#c8d0da' : '#404854';
  const baseRough = mode === 'dark' ? '#c8c8c8' : mode === 'studio' ? '#d4d4d4' : '#c6c6c6';
  ctx.fillStyle = baseColor;
  ctx.fillRect(0, 0, size, size);
  rCtx.fillStyle = baseRough;
  rCtx.fillRect(0, 0, size, size);
  bCtx.fillStyle = '#808080';
  bCtx.fillRect(0, 0, size, size);

  // Subtle concrete mottling / trowel sheen patches
  for (let i = 0; i < 420; i++) {
    const px = hash2D(i, 1.3) * size;
    const py = hash2D(i, 2.7) * size;
    const rad = 20 + hash2D(i, 3.1) * 58;
    const bright = hash2D(i, 4.9) > 0.5;
    ctx.fillStyle = bright
      ? mode === 'studio' ? 'rgba(255,255,255,0.045)' : 'rgba(255,255,255,0.018)'
      : mode === 'studio' ? 'rgba(51,65,85,0.032)' : 'rgba(0,0,0,0.032)';
    ctx.beginPath();
    ctx.arc(px, py, rad, 0, Math.PI * 2);
    ctx.fill();

    rCtx.fillStyle = bright ? 'rgba(170,170,170,0.14)' : 'rgba(232,232,232,0.15)';
    rCtx.beginPath();
    rCtx.arc(px, py, rad, 0, Math.PI * 2);
    rCtx.fill();
  }

  // Fine mineral concrete grain noise
  for (let i = 0; i < 3200; i++) {
    const px = hash2D(i, 9.1) * size;
    const py = hash2D(i, 13.7) * size;
    const bright = hash2D(i, 17.3) > 0.5;
    ctx.fillStyle = bright ? 'rgba(255,255,255,0.024)' : 'rgba(0,0,0,0.03)';
    ctx.fillRect(px, py, 2, 2);
    bCtx.fillStyle = bright ? 'rgba(155,155,155,0.28)' : 'rgba(105,105,105,0.28)';
    bCtx.fillRect(px, py, 2, 2);
  }

  // Recessed expansion joint seams (dylatacja)
  ctx.strokeStyle = mode === 'studio' ? 'rgba(71,85,105,0.24)' : 'rgba(15,19,25,0.42)';
  ctx.lineWidth = 2.5;
  ctx.strokeRect(1.5, 1.5, size - 3, size - 3);
  ctx.strokeStyle = mode === 'studio' ? 'rgba(255,255,255,0.20)' : 'rgba(148,163,184,0.08)';
  ctx.lineWidth = 1;
  ctx.strokeRect(4, 4, size - 8, size - 8);

  bCtx.strokeStyle = '#202020';
  bCtx.lineWidth = 4;
  bCtx.strokeRect(2, 2, size - 4, size - 4);
  rCtx.strokeStyle = '#f0f0f0';
  rCtx.lineWidth = 4;
  rCtx.strokeRect(2, 2, size - 4, size - 4);

  // Subtle internal panel subdivision cross
  ctx.strokeStyle = mode === 'studio' ? 'rgba(100,116,139,0.10)' : 'rgba(15,19,25,0.18)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(size / 2, 0);
  ctx.lineTo(size / 2, size);
  ctx.moveTo(0, size / 2);
  ctx.lineTo(size, size / 2);
  ctx.stroke();

  const map = configureTex(new THREE.CanvasTexture(cCanvas), 16, 16, true);
  const roughnessMap = configureTex(new THREE.CanvasTexture(rCanvas), 16, 16, false);
  const bumpMap = configureTex(new THREE.CanvasTexture(bCanvas), 16, 16, false);
  return {
    map,
    roughnessMap,
    bumpMap,
    dispose: () => {
      map.dispose();
      roughnessMap.dispose();
      bumpMap.dispose();
    },
  };
}

/**
 * Painted industrial floor safety zone centered under the robot:
 * muted ochre/amber reach arcs, boundary dashes, crosshair, and metric ticks (0.5 m, 1.0 m, 1.5 m).
 */
export function createSafetyZoneFloorTexture(): THREE.CanvasTexture {
  const size = 1024;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;
  ctx.clearRect(0, 0, size, size);

  const cx = size / 2;
  const cy = size / 2;
  // Plane covers 3.6m x 3.6m -> radius 1.8m = size / 2
  const pxPerM = size / 3.6;

  // Inner filled subtle concrete warning tint inside 0.85m swept zone
  ctx.fillStyle = 'rgba(202, 138, 4, 0.045)';
  ctx.beginPath();
  ctx.arc(cx, cy, 0.85 * pxPerM, 0, Math.PI * 2);
  ctx.fill();

  // Concentric metric rings (0.5m faint, 1.0m & 1.5m technical dashed/solid)
  const drawRing = (rM: number, stroke: string, width: number, dash: number[] = []) => {
    ctx.save();
    ctx.strokeStyle = stroke;
    ctx.lineWidth = width;
    ctx.setLineDash(dash);
    ctx.beginPath();
    ctx.arc(cx, cy, rM * pxPerM, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  };

  drawRing(0.5, 'rgba(203, 213, 225, 0.18)', 2);
  drawRing(0.85, 'rgba(217, 155, 22, 0.55)', 6, [18, 12]);
  drawRing(1.15, 'rgba(217, 155, 22, 0.72)', 8);
  drawRing(1.22, 'rgba(15, 20, 26, 0.35)', 3);
  drawRing(1.5, 'rgba(203, 213, 225, 0.22)', 2, [10, 14]);

  // Subtle metric crosshair axes
  ctx.strokeStyle = 'rgba(203, 213, 225, 0.16)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(cx - 1.55 * pxPerM, cy);
  ctx.lineTo(cx + 1.55 * pxPerM, cy);
  ctx.moveTo(cx, cy - 1.55 * pxPerM);
  ctx.lineTo(cx, cy + 1.55 * pxPerM);
  ctx.stroke();

  // Degree tick marks every 15 deg along outer safety ring
  for (let deg = 0; deg < 360; deg += 15) {
    const a = (deg * Math.PI) / 180;
    const major = deg % 45 === 0;
    const r0 = (major ? 1.09 : 1.12) * pxPerM;
    const r1 = 1.15 * pxPerM;
    ctx.strokeStyle = major ? 'rgba(217, 155, 22, 0.65)' : 'rgba(203, 213, 225, 0.25)';
    ctx.lineWidth = major ? 3 : 2;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(a) * r0, cy + Math.sin(a) * r0);
    ctx.lineTo(cx + Math.cos(a) * r1, cy + Math.sin(a) * r1);
    ctx.stroke();
  }

  // Metric labels painted on floor
  ctx.font = 'bold 20px monospace';
  ctx.fillStyle = 'rgba(217, 155, 22, 0.72)';
  ctx.textAlign = 'center';
  ctx.fillText('R 1.15 m', cx + 0.85 * pxPerM, cy + 0.90 * pxPerM);
  ctx.fillStyle = 'rgba(203, 213, 225, 0.42)';
  ctx.font = 'bold 17px monospace';
  ctx.fillText('1.5 m', cx + 1.50 * pxPerM - 34, cy - 12);
  ctx.fillText('1.0 m', cx + 1.00 * pxPerM - 34, cy - 12);
  ctx.fillText('0.5 m', cx + 0.50 * pxPerM - 30, cy - 12);

  // Subtle floor paint wear/grain so markings feel painted onto concrete
  ctx.globalCompositeOperation = 'destination-out';
  for (let i = 0; i < 600; i++) {
    ctx.fillStyle = `rgba(0,0,0,${(0.05 + hash2D(i, 31) * 0.14).toFixed(2)})`;
    ctx.fillRect(hash2D(i, 32) * size, hash2D(i, 33) * size, 3 + hash2D(i, 34) * 5, 2);
  }
  ctx.globalCompositeOperation = 'source-over';

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Optical workbench steel plate with recessed M8 threaded bore pattern (color + bump + roughness).
 */
export function createTablePlateMaps(dark = true): {
  map: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
  dispose: () => void;
} {
  const size = 256;
  const cCanvas = document.createElement('canvas');
  cCanvas.width = size;
  cCanvas.height = size;
  const ctx = cCanvas.getContext('2d')!;

  const bCanvas = document.createElement('canvas');
  bCanvas.width = size;
  bCanvas.height = size;
  const bCtx = bCanvas.getContext('2d')!;

  const rCanvas = document.createElement('canvas');
  rCanvas.width = size;
  rCanvas.height = size;
  const rCtx = rCanvas.getContext('2d')!;

  ctx.fillStyle = dark ? '#3a424d' : '#cfd6df';
  ctx.fillRect(0, 0, size, size);
  bCtx.fillStyle = '#c8c8c8';
  bCtx.fillRect(0, 0, size, size);
  rCtx.fillStyle = dark ? '#989898' : '#b4b4b4'; // brushed satin anodized steel (0.37–0.44)
  rCtx.fillRect(0, 0, size, size);

  // Subtle horizontal mill brushing lines
  for (let y = 0; y < size; y += 2) {
    const shade = (hash2D(y, 11) - 0.5) * 16;
    ctx.fillStyle = shade > 0
      ? dark ? 'rgba(255,255,255,0.032)' : 'rgba(255,255,255,0.06)'
      : 'rgba(0,0,0,0.045)';
    ctx.fillRect(0, y, size, 1);
    rCtx.fillStyle = shade > 0 ? 'rgba(110,110,110,0.22)' : 'rgba(165,165,165,0.22)';
    rCtx.fillRect(0, y, size, 1);
  }

  // Tile border seam
  ctx.strokeStyle = dark ? 'rgba(15,20,26,0.38)' : 'rgba(100,116,139,0.28)';
  ctx.lineWidth = 1;
  ctx.strokeRect(0.5, 0.5, size - 1, size - 1);

  const step = size / 4;
  for (let gx = 0; gx < 4; gx++) {
    for (let gy = 0; gy < 4; gy++) {
      const cx = (gx + 0.5) * step;
      const cy = (gy + 0.5) * step;

      // Chamfer rim
      ctx.beginPath();
      ctx.arc(cx, cy, 5.4, 0, Math.PI * 2);
      ctx.fillStyle = dark ? '#4d5663' : '#b8c0ca';
      ctx.fill();
      ctx.beginPath();
      ctx.arc(cx, cy, 3.2, 0, Math.PI * 2);
      ctx.fillStyle = dark ? '#12161c' : '#334155';
      ctx.fill();

      // Bump recess
      bCtx.beginPath();
      bCtx.arc(cx, cy, 5.4, 0, Math.PI * 2);
      bCtx.fillStyle = '#707070';
      bCtx.fill();
      bCtx.beginPath();
      bCtx.arc(cx, cy, 3.2, 0, Math.PI * 2);
      bCtx.fillStyle = '#181818';
      bCtx.fill();

      // Rough hole interior
      rCtx.beginPath();
      rCtx.arc(cx, cy, 3.6, 0, Math.PI * 2);
      rCtx.fillStyle = '#ececec';
      rCtx.fill();
    }
  }

  const map = configureTex(new THREE.CanvasTexture(cCanvas), 7, 6, true);
  const bumpMap = configureTex(new THREE.CanvasTexture(bCanvas), 7, 6, false);
  const roughnessMap = configureTex(new THREE.CanvasTexture(rCanvas), 7, 6, false);
  return {
    map,
    bumpMap,
    roughnessMap,
    dispose: () => {
      map.dispose();
      bumpMap.dispose();
      roughnessMap.dispose();
    },
  };
}

/**
 * Simple wood grain texture for the Euro pallet prop beside the station.
 */
export function createPalletWoodTexture(): THREE.CanvasTexture {
  const size = 256;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#8b6f4e';
  ctx.fillRect(0, 0, size, size);

  for (let y = 0; y < size; y++) {
    const wave = Math.sin(y * 0.14) * 14 + (hash2D(y, 41) - 0.5) * 20;
    const r = Math.max(0, Math.min(255, Math.round(136 + wave * 0.65)));
    const g = Math.max(0, Math.min(255, Math.round(108 + wave * 0.5)));
    const b = Math.max(0, Math.min(255, Math.round(76 + wave * 0.35)));
    ctx.fillStyle = `rgb(${r},${g},${b})`;
    ctx.fillRect(0, y, size, 1);
  }
  return configureTex(new THREE.CanvasTexture(c), 1, 1, true);
}

/**
 * Ribbed rubber conveyor belt (color + high-relief cleat bumpMap).
 */
export function createConveyorBeltMaps(): {
  map: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
  dispose: () => void;
} {
  const w = 128;
  const h = 256;
  const cCanvas = document.createElement('canvas');
  cCanvas.width = w;
  cCanvas.height = h;
  const ctx = cCanvas.getContext('2d')!;

  const bCanvas = document.createElement('canvas');
  bCanvas.width = w;
  bCanvas.height = h;
  const bCtx = bCanvas.getContext('2d')!;

  ctx.fillStyle = '#1d2228';
  ctx.fillRect(0, 0, w, h);
  bCtx.fillStyle = '#606060';
  bCtx.fillRect(0, 0, w, h);

  // Subtle woven grit
  for (let y = 0; y < h; y += 4) {
    ctx.fillStyle = y % 8 === 0 ? 'rgba(255,255,255,0.025)' : 'rgba(0,0,0,0.08)';
    ctx.fillRect(0, y, w, 2);
  }

  // Transverse traction cleats
  for (let y = 0; y < h; y += 32) {
    ctx.fillStyle = '#2f3640';
    ctx.fillRect(8, y, w - 16, 5);
    ctx.fillStyle = '#0e1116';
    ctx.fillRect(8, y + 5, w - 16, 3);

    bCtx.fillStyle = '#f0f0f0';
    bCtx.fillRect(8, y, w - 16, 5);
    bCtx.fillStyle = '#202020';
    bCtx.fillRect(8, y + 5, w - 16, 3);
  }

  // Edge guide trim
  ctx.fillStyle = '#475569';
  ctx.fillRect(3, 0, 3, h);
  ctx.fillRect(w - 6, 0, 3, h);

  const map = configureTex(new THREE.CanvasTexture(cCanvas), 1, 3, true);
  const bumpMap = configureTex(new THREE.CanvasTexture(bCanvas), 1, 3, false);
  return {
    map,
    bumpMap,
    dispose: () => {
      map.dispose();
      bumpMap.dispose();
    },
  };
}

/**
 * Weathered matte ochre-yellow / charcoal BHP safety hazard striping tape.
 */
export function createHazardStripeTexture(): THREE.CanvasTexture {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#c48f16';
  ctx.fillRect(0, 0, size, size);
  ctx.fillStyle = '#191d24';

  const stripe = 24;
  for (let i = -size; i < size * 2; i += stripe * 2) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i + stripe, 0);
    ctx.lineTo(i + stripe - size, size);
    ctx.lineTo(i - size, size);
    ctx.closePath();
    ctx.fill();
  }

  // Subtle floor scuff grain so hazard tape reads like worn industrial floor paint
  for (let i = 0; i < 190; i++) {
    const px = hash2D(i, 15) * size;
    const py = hash2D(i, 16) * size;
    ctx.fillStyle = hash2D(i, 17) > 0.5 ? 'rgba(255,255,255,0.05)' : 'rgba(15,20,28,0.12)';
    ctx.fillRect(px, py, 3, 2);
  }

  return configureTex(new THREE.CanvasTexture(canvas), 14, 0.35, true);
}

/**
 * Hot-rolled dark structural steel texture (welding plate).
 */
export function createHotRolledSteelMaps(): {
  map: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
  dispose: () => void;
} {
  const size = 256;
  const cCanvas = document.createElement('canvas');
  cCanvas.width = size;
  cCanvas.height = size;
  const ctx = cCanvas.getContext('2d')!;

  const rCanvas = document.createElement('canvas');
  rCanvas.width = size;
  rCanvas.height = size;
  const rCtx = rCanvas.getContext('2d')!;

  ctx.fillStyle = '#333a44';
  ctx.fillRect(0, 0, size, size);
  rCtx.fillStyle = '#888888';
  rCtx.fillRect(0, 0, size, size);

  for (let i = 0; i < 360; i++) {
    const x = hash2D(i, 21) * size;
    const y = hash2D(i, 22) * size;
    const r = 8 + hash2D(i, 23) * 28;
    ctx.fillStyle = hash2D(i, 24) > 0.5 ? 'rgba(148,163,184,0.055)' : 'rgba(15,23,42,0.14)';
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();

    rCtx.fillStyle = hash2D(i, 25) > 0.5 ? 'rgba(70,70,70,0.22)' : 'rgba(180,180,180,0.18)';
    rCtx.beginPath();
    rCtx.arc(x, y, r, 0, Math.PI * 2);
    rCtx.fill();
  }

  const map = configureTex(new THREE.CanvasTexture(cCanvas), 2, 2, true);
  const roughnessMap = configureTex(new THREE.CanvasTexture(rCanvas), 2, 2, false);
  return {
    map,
    roughnessMap,
    dispose: () => {
      map.dispose();
      roughnessMap.dispose();
    },
  };
}

/**
 * Technical alpha stencil decal texture for robot joint markings (J1..J6).
 */
export function createAxisLabelDecal(text: string): THREE.CanvasTexture {
  const w = 128;
  const h = 64;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, w, h);

  ctx.fillStyle = 'rgba(20, 24, 30, 0.92)';
  ctx.fillRect(6, 10, w - 12, h - 20);
  ctx.strokeStyle = 'rgba(226, 232, 240, 0.55)';
  ctx.lineWidth = 2;
  ctx.strokeRect(8, 12, w - 16, h - 24);

  ctx.fillStyle = '#f1f5f9';
  ctx.font = 'bold 30px monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, w / 2, h / 2 + 1);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

/**
 * BHP safety warning triangle decal (moving arm pinch hazard).
 */
export function createWarningTriangleDecal(): THREE.CanvasTexture {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, size, size);

  ctx.beginPath();
  ctx.moveTo(size / 2, 12);
  ctx.lineTo(size - 12, size - 14);
  ctx.lineTo(12, size - 14);
  ctx.closePath();
  ctx.fillStyle = '#eab308';
  ctx.fill();
  ctx.lineWidth = 8;
  ctx.strokeStyle = '#111418';
  ctx.stroke();

  ctx.fillStyle = '#111418';
  ctx.font = 'bold 58px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('!', size / 2, size * 0.65);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

/**
 * Machined pedestal nameplate decal (KINEMATYK | K6 • 6-DOF • 10 KG • 789 MM).
 */
export function createNameplateDecal(): THREE.CanvasTexture {
  const w = 256;
  const h = 96;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#14181e';
  ctx.fillRect(0, 0, w, h);
  ctx.strokeStyle = '#94a3b8';
  ctx.lineWidth = 4;
  ctx.strokeRect(4, 4, w - 8, h - 8);

  ctx.fillStyle = '#f1f5f9';
  ctx.font = 'bold 24px monospace';
  ctx.fillText('KINEMATYK KR-6', 16, 38);
  ctx.fillStyle = '#94a3b8';
  ctx.font = 'bold 12px monospace';
  ctx.fillText('6-DOF  •  MAX 10 KG  •  789 MM', 16, 61);
  ctx.fillStyle = '#e85d04';
  ctx.fillRect(16, 72, 114, 6);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

/**
 * Vernier degree scale strip texture wrapped onto bearing rings.
 */
export function createVernierScaleTexture(): THREE.CanvasTexture {
  const w = 512;
  const h = 48;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#181c22';
  ctx.fillRect(0, 0, w, h);

  ctx.strokeStyle = '#cbd5e1';
  ctx.fillStyle = '#cbd5e1';
  ctx.font = 'bold 11px monospace';
  ctx.textAlign = 'center';

  for (let deg = 0; deg < 360; deg += 5) {
    const x = (deg / 360) * w;
    const major = deg % 30 === 0;
    const mid = deg % 15 === 0;
    const len = major ? 18 : mid ? 12 : 7;
    ctx.lineWidth = major ? 2 : 1;
    ctx.beginPath();
    ctx.moveTo(x, h);
    ctx.lineTo(x, h - len);
    ctx.stroke();
    if (major && deg % 60 === 0) {
      ctx.fillText(`${deg}`, x + (deg === 0 ? 8 : 0), 18);
    }
  }

  return configureTex(new THREE.CanvasTexture(canvas), 1, 1, true);
}

/**
 * Soft radial Gaussian contact-shadow (fake AO) texture grounded under objects.
 */
export function createContactShadowTexture(): THREE.CanvasTexture {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  const grad = ctx.createRadialGradient(size / 2, size / 2, 4, size / 2, size / 2, size / 2);
  grad.addColorStop(0, 'rgba(8, 11, 16, 0.56)');
  grad.addColorStop(0.55, 'rgba(8, 11, 16, 0.22)');
  grad.addColorStop(1, 'rgba(8, 11, 16, 0.0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  const tex = new THREE.CanvasTexture(canvas);
  tex.needsUpdate = true;
  return tex;
}

/**
 * Generates a crisp circular dark-graphite sprite marker for program waypoints (P1, P2...).
 */
export function createWaypointLabelSprite(label: string, colorHex = '#ea580c'): THREE.Sprite {
  const size = 96;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = 'rgba(23, 27, 33, 0.92)';
  ctx.strokeStyle = colorHex;
  ctx.lineWidth = 6;
  ctx.beginPath();
  ctx.arc(size / 2, size / 2, 36, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = '#e6ebf2';
  ctx.font = 'bold 30px monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, size / 2, size / 2 + 2);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false });
  const sprite = new THREE.Sprite(mat);
  sprite.scale.set(0.050, 0.050, 1);
  sprite.renderOrder = 20;
  return sprite;
}
