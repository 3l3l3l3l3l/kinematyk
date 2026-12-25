import * as THREE from 'three';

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
 * Powder-coat orange-peel bump & roughness maps for painted robot castings.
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
      // Soft cellular orange-peel ripples
      const wave =
        Math.sin(x * 0.42 + y * 0.17) * 0.3 +
        Math.cos(x * 0.23 - y * 0.39) * 0.3 +
        (hash2D(x >> 1, y >> 1) - 0.5) * 0.4;
      const bVal = Math.max(0, Math.min(255, Math.round(128 + wave * 42)));
      const rVal = Math.max(0, Math.min(255, Math.round(92 + wave * 28))); // ~0.30..0.42 roughness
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
    dispose: () => { bumpMap.dispose(); roughnessMap.dispose(); },
  };
}

/**
 * Brushed aluminum / milled steel anisotropic directional maps.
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
    const base = Math.sin(y * 1.9) * 14 + Math.sin(y * 5.3 + 1.4) * 10 + (hash2D(y, 7) - 0.5) * 28;
    const bv = Math.max(0, Math.min(255, Math.round(128 + base)));
    const rv = Math.max(0, Math.min(255, Math.round(78 + base * 0.9))); // ~0.22..0.38 roughness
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
    dispose: () => { bumpMap.dispose(); roughnessMap.dispose(); },
  };
}

/**
 * Seamless industrial epoxy / polished concrete floor texture set with faint embedded grid.
 */
export function createEpoxyFloorMaps(dark = false): {
  map: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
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

  ctx.fillStyle = dark ? '#1f2937' : '#d7dee6';
  ctx.fillRect(0, 0, size, size);
  rCtx.fillStyle = dark ? '#9a9a9a' : '#b8b8b8';
  rCtx.fillRect(0, 0, size, size);

  // Subtle concrete mottling patches
  for (let i = 0; i < 420; i++) {
    const px = hash2D(i, 1) * size;
    const py = hash2D(i, 2) * size;
    const rad = 18 + hash2D(i, 3) * 52;
    const bright = hash2D(i, 4) > 0.5;
    ctx.fillStyle = bright
      ? dark ? 'rgba(255,255,255,0.018)' : 'rgba(255,255,255,0.08)'
      : dark ? 'rgba(0,0,0,0.04)' : 'rgba(71,85,105,0.045)';
    ctx.beginPath();
    ctx.arc(px, py, rad, 0, Math.PI * 2);
    ctx.fill();

    rCtx.fillStyle = bright ? 'rgba(130,130,130,0.16)' : 'rgba(220,220,220,0.14)';
    rCtx.beginPath();
    rCtx.arc(px, py, rad, 0, Math.PI * 2);
    rCtx.fill();
  }

  // Subtle expansion joint tile borders
  ctx.strokeStyle = dark ? 'rgba(148,163,184,0.14)' : 'rgba(100,116,139,0.22)';
  ctx.lineWidth = 2;
  ctx.strokeRect(1, 1, size - 2, size - 2);

  // Faint embedded sub-grid (every 1/5 tile = ~200 mm)
  ctx.strokeStyle = dark ? 'rgba(148,163,184,0.06)' : 'rgba(100,116,139,0.09)';
  ctx.lineWidth = 1;
  for (let k = 1; k < 5; k++) {
    const p = (size / 5) * k;
    ctx.beginPath();
    ctx.moveTo(p, 0);
    ctx.lineTo(p, size);
    ctx.moveTo(0, p);
    ctx.lineTo(size, p);
    ctx.stroke();
  }

  const map = configureTex(new THREE.CanvasTexture(cCanvas), 22, 22, true);
  const roughnessMap = configureTex(new THREE.CanvasTexture(rCanvas), 22, 22, false);
  return {
    map,
    roughnessMap,
    dispose: () => { map.dispose(); roughnessMap.dispose(); },
  };
}

/**
 * Optical workbench steel plate with recessed M8 threaded bore pattern (color + bump + roughness).
 */
export function createTablePlateMaps(): {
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

  ctx.fillStyle = '#dde2e8';
  ctx.fillRect(0, 0, size, size);
  bCtx.fillStyle = '#c8c8c8';
  bCtx.fillRect(0, 0, size, size);
  rCtx.fillStyle = '#b4b4b4'; // brushed matte satin steel (no mirror glare)
  rCtx.fillRect(0, 0, size, size);

  // Subtle horizontal mill brushing lines
  for (let y = 0; y < size; y += 2) {
    const shade = (hash2D(y, 11) - 0.5) * 14;
    ctx.fillStyle = shade > 0 ? 'rgba(255,255,255,0.06)' : 'rgba(15,23,42,0.035)';
    ctx.fillRect(0, y, size, 1);
    rCtx.fillStyle = shade > 0 ? 'rgba(120,120,120,0.18)' : 'rgba(170,170,170,0.18)';
    rCtx.fillRect(0, y, size, 1);
  }

  // Tile border groove
  ctx.strokeStyle = 'rgba(100,116,139,0.28)';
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
      ctx.fillStyle = '#c0c8d2';
      ctx.fill();
      ctx.beginPath();
      ctx.arc(cx, cy, 3.2, 0, Math.PI * 2);
      ctx.fillStyle = '#334155';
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
    dispose: () => { map.dispose(); bumpMap.dispose(); roughnessMap.dispose(); },
  };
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

  ctx.fillStyle = '#1f242b';
  ctx.fillRect(0, 0, w, h);
  bCtx.fillStyle = '#606060';
  bCtx.fillRect(0, 0, w, h);

  // Subtle woven grit
  for (let y = 0; y < h; y += 4) {
    ctx.fillStyle = y % 8 === 0 ? 'rgba(255,255,255,0.03)' : 'rgba(0,0,0,0.08)';
    ctx.fillRect(0, y, w, 2);
  }

  // Transverse traction cleats
  for (let y = 0; y < h; y += 32) {
    ctx.fillStyle = '#333b45';
    ctx.fillRect(8, y, w - 16, 5);
    ctx.fillStyle = '#0f1318';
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
  return { map, bumpMap, dispose: () => { map.dispose(); bumpMap.dispose(); } };
}

/**
 * Weathered matte yellow-black BHP safety hazard striping tape.
 */
export function createHazardStripeTexture(): THREE.CanvasTexture {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#d4a10f';
  ctx.fillRect(0, 0, size, size);
  ctx.fillStyle = '#1e242c';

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

  // Subtle floor scuff grain so hazard tape feels matte painted, not plastic
  for (let i = 0; i < 160; i++) {
    const px = hash2D(i, 15) * size;
    const py = hash2D(i, 16) * size;
    ctx.fillStyle = hash2D(i, 17) > 0.5 ? 'rgba(255,255,255,0.06)' : 'rgba(15,23,42,0.08)';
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

  ctx.fillStyle = '#3b434f';
  ctx.fillRect(0, 0, size, size);
  rCtx.fillStyle = '#888888';
  rCtx.fillRect(0, 0, size, size);

  for (let i = 0; i < 360; i++) {
    const x = hash2D(i, 21) * size;
    const y = hash2D(i, 22) * size;
    const r = 8 + hash2D(i, 23) * 28;
    ctx.fillStyle = hash2D(i, 24) > 0.5 ? 'rgba(148,163,184,0.06)' : 'rgba(15,23,42,0.12)';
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
  return { map, roughnessMap, dispose: () => { map.dispose(); roughnessMap.dispose(); } };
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

  ctx.fillStyle = 'rgba(15,23,42,0.88)';
  ctx.fillRect(6, 10, w - 12, h - 20);
  ctx.strokeStyle = 'rgba(255,255,255,0.6)';
  ctx.lineWidth = 2;
  ctx.strokeRect(8, 12, w - 16, h - 24);

  ctx.fillStyle = '#f8fafc';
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
  ctx.strokeStyle = '#0f172a';
  ctx.stroke();

  ctx.fillStyle = '#0f172a';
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
 * Machined pedestal nameplate decal (KR-600 | 6-DOF | 10 KG | 789 MM).
 */
export function createNameplateDecal(): THREE.CanvasTexture {
  const w = 256;
  const h = 96;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#111827';
  ctx.fillRect(0, 0, w, h);
  ctx.strokeStyle = '#cbd5e1';
  ctx.lineWidth = 4;
  ctx.strokeRect(4, 4, w - 8, h - 8);

  ctx.fillStyle = '#f8fafc';
  ctx.font = 'bold 28px monospace';
  ctx.fillText('KR-600 PRO', 18, 38);
  ctx.fillStyle = '#94a3b8';
  ctx.font = 'bold 13px monospace';
  ctx.fillText('6-DOF  •  MAX 10 KG  •  789 MM', 18, 62);
  ctx.fillStyle = '#ea580c';
  ctx.fillRect(18, 73, 96, 6);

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

  ctx.fillStyle = '#1e293b';
  ctx.fillRect(0, 0, w, h);

  ctx.strokeStyle = '#e2e8f0';
  ctx.fillStyle = '#e2e8f0';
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
  grad.addColorStop(0, 'rgba(15, 23, 42, 0.42)');
  grad.addColorStop(0.55, 'rgba(15, 23, 42, 0.16)');
  grad.addColorStop(1, 'rgba(15, 23, 42, 0.0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  const tex = new THREE.CanvasTexture(canvas);
  tex.needsUpdate = true;
  return tex;
}

/**
 * Generates a crisp circular text/number sprite texture for program waypoint markers (P1, P2...).
 */
export function createWaypointLabelSprite(label: string, colorHex = '#2563eb'): THREE.Sprite {
  const size = 96;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#ffffff';
  ctx.strokeStyle = colorHex;
  ctx.lineWidth = 6;
  ctx.beginPath();
  ctx.arc(size / 2, size / 2, 36, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = '#0f172a';
  ctx.font = 'bold 30px monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, size / 2, size / 2 + 2);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false });
  const sprite = new THREE.Sprite(mat);
  sprite.scale.set(0.052, 0.052, 1);
  sprite.renderOrder = 20;
  return sprite;
}
