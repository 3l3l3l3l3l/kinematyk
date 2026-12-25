import type { Vec3 } from './math';

export type ContourTemplateId = 'rect' | 'circle' | 'star' | 'bracket' | 'text';

export interface ContourPlacement {
  centerX: number;
  centerY: number;
  workZ: number;
  safeZ: number;
  sizeX: number;
  sizeY: number;
  speedLin: number;
  speedPtp: number;
  toolRollDeg?: number;
  toolPitchDeg?: number;
  toolYawDeg?: number;
}

export interface ContourStep {
  type: 'PTP' | 'LIN' | 'TOOL';
  label: string;
  pose?: { x: number; y: number; z: number; roll: number; pitch: number; yaw: number };
  speed?: number;
  toolOn?: boolean;
}

/** Each polyline is a sequence of 2D normalized points. */
export type Polyline2D = Array<[number, number]>;

function sampleCubicBezier(
  p0: [number, number],
  p1: [number, number],
  p2: [number, number],
  p3: [number, number],
  segments = 8,
): Array<[number, number]> {
  const out: Array<[number, number]> = [];
  for (let i = 1; i <= segments; i++) {
    const t = i / segments;
    const mt = 1 - t;
    const x =
      mt * mt * mt * p0[0] +
      3 * mt * mt * t * p1[0] +
      3 * mt * t * t * p2[0] +
      t * t * t * p3[0];
    const y =
      mt * mt * mt * p0[1] +
      3 * mt * mt * t * p1[1] +
      3 * mt * t * t * p2[1] +
      t * t * t * p3[1];
    out.push([x, y]);
  }
  return out;
}

function sampleQuadBezier(
  p0: [number, number],
  p1: [number, number],
  p2: [number, number],
  segments = 6,
): Array<[number, number]> {
  const out: Array<[number, number]> = [];
  for (let i = 1; i <= segments; i++) {
    const t = i / segments;
    const mt = 1 - t;
    const x = mt * mt * p0[0] + 2 * mt * t * p1[0] + t * t * p2[0];
    const y = mt * mt * p0[1] + 2 * mt * t * p1[1] + t * t * p2[1];
    out.push([x, y]);
  }
  return out;
}

/**
 * Pure TypeScript SVG path `d` parser supporting M/m, L/l, H/h, V/v, C/c, Q/q, Z/z.
 */
export function parseSvgPathD(d: string): Polyline2D[] {
  const tokens = d.match(/[a-zA-Z]|[-+]?(?:\d+\.?\d*|\.\d+)(?:[eE][-+]?\d+)?/g);
  if (!tokens) return [];

  const polylines: Polyline2D[] = [];
  let current: Polyline2D = [];
  let cx = 0;
  let cy = 0;
  let sx = 0;
  let sy = 0;
  let cmd = '';
  let i = 0;

  const isCmd = (t: string) => /^[a-zA-Z]$/.test(t);
  const readNum = () => {
    const v = Number(tokens[i++]);
    return Number.isFinite(v) ? v : 0;
  };
  const pushLine = () => {
    if (current.length >= 2) polylines.push(current);
    current = [];
  };

  while (i < tokens.length) {
    if (isCmd(tokens[i]!)) {
      cmd = tokens[i++]!;
    }
    if (!cmd) break;

    if (cmd === 'M' || cmd === 'm') {
      const x = readNum();
      const y = readNum();
      pushLine();
      cx = cmd === 'm' ? cx + x : x;
      cy = cmd === 'm' ? cy + y : y;
      sx = cx;
      sy = cy;
      current.push([cx, cy]);
      // Subsequent coordinate pairs after M/m behave as L/l
      cmd = cmd === 'm' ? 'l' : 'L';
    } else if (cmd === 'L' || cmd === 'l') {
      const x = readNum();
      const y = readNum();
      cx = cmd === 'l' ? cx + x : x;
      cy = cmd === 'l' ? cy + y : y;
      current.push([cx, cy]);
    } else if (cmd === 'H' || cmd === 'h') {
      const x = readNum();
      cx = cmd === 'h' ? cx + x : x;
      current.push([cx, cy]);
    } else if (cmd === 'V' || cmd === 'v') {
      const y = readNum();
      cy = cmd === 'v' ? cy + y : y;
      current.push([cx, cy]);
    } else if (cmd === 'C' || cmd === 'c') {
      const x1 = readNum(), y1 = readNum();
      const x2 = readNum(), y2 = readNum();
      const x = readNum(), y = readNum();
      const p0: [number, number] = [cx, cy];
      const p1: [number, number] = cmd === 'c' ? [cx + x1, cy + y1] : [x1, y1];
      const p2: [number, number] = cmd === 'c' ? [cx + x2, cy + y2] : [x2, y2];
      const p3: [number, number] = cmd === 'c' ? [cx + x, cy + y] : [x, y];
      current.push(...sampleCubicBezier(p0, p1, p2, p3, 8));
      cx = p3[0];
      cy = p3[1];
    } else if (cmd === 'Q' || cmd === 'q') {
      const x1 = readNum(), y1 = readNum();
      const x = readNum(), y = readNum();
      const p0: [number, number] = [cx, cy];
      const p1: [number, number] = cmd === 'q' ? [cx + x1, cy + y1] : [x1, y1];
      const p2: [number, number] = cmd === 'q' ? [cx + x, cy + y] : [x, y];
      current.push(...sampleQuadBezier(p0, p1, p2, 6));
      cx = p2[0];
      cy = p2[1];
    } else if (cmd === 'Z' || cmd === 'z') {
      if (current.length > 0) {
        current.push([sx, sy]);
      }
      cx = sx;
      cy = sy;
      pushLine();
      cmd = '';
    } else {
      // Skip unsupported command tokens safely
      i++;
    }
  }
  pushLine();
  return polylines;
}

/**
 * Extracts polylines from either a full SVG XML snippet or raw path `d` string.
 */
export function parseSvgContent(svgText: string): Polyline2D[] {
  const trimmed = svgText.trim();
  if (!trimmed) return [];

  if (!trimmed.includes('<')) {
    return parseSvgPathD(trimmed);
  }

  const polylines: Polyline2D[] = [];
  const pathRegex = /\sd\s*=\s*["']([^"']+)["']/gi;
  let match: RegExpExecArray | null;
  while ((match = pathRegex.exec(trimmed)) !== null) {
    if (match[1]) {
      polylines.push(...parseSvgPathD(match[1]));
    }
  }

  const polyRegex = /<(polyline|polygon)[^>]*\spoints\s*=\s*["']([^"']+)["']/gi;
  while ((match = polyRegex.exec(trimmed)) !== null) {
    const tag = (match[1] ?? '').toLowerCase();
    const nums = (match[2] ?? '').match(/[-+]?(?:\d+\.?\d*|\.\d+)/g)?.map(Number) ?? [];
    const pts: Polyline2D = [];
    for (let k = 0; k + 1 < nums.length; k += 2) {
      pts.push([nums[k]!, nums[k + 1]!]);
    }
    if (tag === 'polygon' && pts.length > 0) {
      pts.push([pts[0]![0], pts[0]![1]]);
    }
    if (pts.length >= 2) polylines.push(pts);
  }

  const rectRegex = /<rect([^>]*)>/gi;
  while ((match = rectRegex.exec(trimmed)) !== null) {
    const attrs = match[1] ?? '';
    const getAttr = (name: string) => {
      const m = new RegExp(`\\b${name}\\s*=\\s*["']([^"']+)["']`, 'i').exec(attrs);
      return m ? Number(m[1]) : 0;
    };
    const x = getAttr('x');
    const y = getAttr('y');
    const w = getAttr('width');
    const h = getAttr('height');
    if (w > 0 && h > 0) {
      polylines.push([
        [x, y],
        [x + w, y],
        [x + w, y + h],
        [x, y + h],
        [x, y],
      ]);
    }
  }

  const circleRegex = /<circle([^>]*)>/gi;
  while ((match = circleRegex.exec(trimmed)) !== null) {
    const attrs = match[1] ?? '';
    const getAttr = (name: string) => {
      const m = new RegExp(`\\b${name}\\s*=\\s*["']([^"']+)["']`, 'i').exec(attrs);
      return m ? Number(m[1]) : 0;
    };
    const cx = getAttr('cx');
    const cy = getAttr('cy');
    const r = getAttr('r');
    if (r > 0) {
      const pts: Polyline2D = [];
      for (let k = 0; k <= 24; k++) {
        const a = (k / 24) * Math.PI * 2;
        pts.push([cx + Math.cos(a) * r, cy + Math.sin(a) * r]);
      }
      polylines.push(pts);
    }
  }

  return polylines;
}

/** Built-in precision vector templates. */
export function getContourTemplate(id: ContourTemplateId): Polyline2D[] {
  if (id === 'rect') {
    return [
      [
        [-1, -0.7],
        [1, -0.7],
        [1, 0.7],
        [-1, 0.7],
        [-1, -0.7],
      ],
    ];
  }
  if (id === 'circle') {
    const pts: Polyline2D = [];
    const segs = 28;
    for (let i = 0; i <= segs; i++) {
      const a = (i / segs) * Math.PI * 2;
      pts.push([Math.cos(a), Math.sin(a)]);
    }
    return [pts];
  }
  if (id === 'star') {
    const pts: Polyline2D = [];
    const spikes = 5;
    for (let i = 0; i <= spikes * 2; i++) {
      const r = i % 2 === 0 ? 1 : 0.42;
      const a = (i / (spikes * 2)) * Math.PI * 2 - Math.PI / 2;
      pts.push([Math.cos(a) * r, Math.sin(a) * r]);
    }
    return [pts];
  }
  if (id === 'bracket') {
    // Technical chamfered mounting plate with central slot
    return [
      [
        [-0.9, -0.6],
        [0.7, -0.6],
        [0.9, -0.4],
        [0.9, 0.4],
        [0.7, 0.6],
        [-0.9, 0.6],
        [-0.9, -0.6],
      ],
      [
        [-0.5, -0.22],
        [0.2, -0.22],
        [0.2, 0.22],
        [-0.5, 0.22],
        [-0.5, -0.22],
      ],
    ];
  }
  // Vector stroke text: "K6" (compact crisp industrial monogram)
  return [
    // K
    [
      [-0.85, -0.6],
      [-0.85, 0.6],
    ],
    [
      [-0.3, -0.6],
      [-0.85, 0],
      [-0.25, 0.6],
    ],
    // 6
    [
      [0.85, -0.5],
      [0.65, -0.6],
      [0.25, -0.6],
      [0.1, -0.35],
      [0.1, 0.4],
      [0.28, 0.6],
      [0.72, 0.6],
      [0.88, 0.38],
      [0.88, 0.05],
      [0.68, -0.08],
      [0.2, -0.08],
    ],
  ];
}

/**
 * Fits 2D polylines into the table work area (preserving aspect ratio) and outputs
 * robot motion steps with `TOOL` ON/OFF commands.
 */
export function polylinesToRobotSteps(
  polylines: readonly Polyline2D[],
  placement: ContourPlacement,
): ContourStep[] {
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
  for (const pl of polylines) {
    for (const [x, y] of pl) {
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
    }
  }
  if (!Number.isFinite(minX)) return [];

  const spanX = Math.max(maxX - minX, 1e-6);
  const spanY = Math.max(maxY - minY, 1e-6);
  const scale = Math.min(placement.sizeX / spanX, placement.sizeY / spanY);
  const midX = (minX + maxX) / 2;
  const midY = (minY + maxY) / 2;

  const roll = placement.toolRollDeg ?? 180;
  const pitch = placement.toolPitchDeg ?? 0;
  const yaw = placement.toolYawDeg ?? 0;

  const mapPt = ([u, v]: [number, number]): Vec3 => [
    Number((placement.centerX + (v - midY) * scale).toFixed(1)),
    Number((placement.centerY + (u - midX) * scale).toFixed(1)),
    placement.workZ,
  ];

  const steps: ContourStep[] = [];
  polylines.forEach((pl, idx) => {
    if (pl.length < 2) return;
    const start = mapPt(pl[0]!);
    steps.push({
      type: 'PTP',
      label: `Start ścieżki ${idx + 1}`,
      pose: { x: start[0], y: start[1], z: placement.safeZ, roll, pitch, yaw },
      speed: placement.speedPtp,
    });
    steps.push({
      type: 'LIN',
      label: `Wejście na detal (${idx + 1})`,
      pose: { x: start[0], y: start[1], z: start[2], roll, pitch, yaw },
      speed: Math.min(200, Math.round(placement.speedLin * 1.1)),
    });
    steps.push({
      type: 'TOOL',
      label: 'TOOL ON',
      toolOn: true,
    });

    for (let i = 1; i < pl.length; i++) {
      const p = mapPt(pl[i]!);
      steps.push({
        type: 'LIN',
        label: `Kontur ${idx + 1}.${i}`,
        pose: { x: p[0], y: p[1], z: p[2], roll, pitch, yaw },
        speed: placement.speedLin,
      });
    }

    const end = mapPt(pl[pl.length - 1]!);
    steps.push({
      type: 'TOOL',
      label: 'TOOL OFF',
      toolOn: false,
    });
    steps.push({
      type: 'LIN',
      label: `Odjazd po ścieżce ${idx + 1}`,
      pose: { x: end[0], y: end[1], z: placement.safeZ, roll, pitch, yaw },
      speed: Math.min(200, Math.round(placement.speedLin * 1.3)),
    });
  });

  return steps;
}
