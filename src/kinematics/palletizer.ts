import type { Vec3 } from './math';

export interface PalletizerConfig {
  pickPosition: Vec3;
  palletOrigin: Vec3;
  cols: number;
  rows: number;
  layers: number;
  spacingX: number;
  spacingY: number;
  layerHeight: number;
  approachHeight: number;
  waitSensor: boolean;
  speedPtp: number;
  speedLin: number;
  toolRollDeg?: number;
  toolPitchDeg?: number;
  toolYawDeg?: number;
}

export interface GeneratedProgramStep {
  type: 'PTP' | 'LIN' | 'WAIT' | 'GRIPPER' | 'WAIT_SENSOR';
  label: string;
  pose?: { x: number; y: number; z: number; roll: number; pitch: number; yaw: number };
  speed?: number;
  waitMs?: number;
  gripper?: 'open' | 'close';
}

/**
 * Generates a complete pick-and-place palletizing sequence for a cols x rows x layers grid.
 */
export function generatePalletizingSteps(cfg: PalletizerConfig): GeneratedProgramStep[] {
  const cols = Math.max(1, Math.min(6, Math.round(cfg.cols)));
  const rows = Math.max(1, Math.min(6, Math.round(cfg.rows)));
  const layers = Math.max(1, Math.min(4, Math.round(cfg.layers)));
  const roll = cfg.toolRollDeg ?? 180;
  const pitch = cfg.toolPitchDeg ?? 0;
  const yaw = cfg.toolYawDeg ?? 0;
  const safeZ = Math.max(
    cfg.pickPosition[2] + cfg.approachHeight,
    cfg.palletOrigin[2] + layers * cfg.layerHeight + cfg.approachHeight,
  );

  const steps: GeneratedProgramStep[] = [
    {
      type: 'GRIPPER',
      label: 'Zwolnij narzędzie',
      gripper: 'open',
    },
  ];

  let count = 0;
  for (let l = 0; l < layers; l++) {
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        count += 1;
        const placeX = Number((cfg.palletOrigin[0] + c * cfg.spacingX).toFixed(1));
        const placeY = Number((cfg.palletOrigin[1] + r * cfg.spacingY).toFixed(1));
        const placeZ = Number((cfg.palletOrigin[2] + l * cfg.layerHeight).toFixed(1));
        const tag = `${count} (${c + 1},${r + 1},${l + 1})`;

        steps.push({
          type: 'PTP',
          label: `Nad punktem poboru ${tag}`,
          pose: {
            x: cfg.pickPosition[0],
            y: cfg.pickPosition[1],
            z: Number(safeZ.toFixed(1)),
            roll,
            pitch,
            yaw,
          },
          speed: cfg.speedPtp,
        });

        if (cfg.waitSensor) {
          steps.push({
            type: 'WAIT_SENSOR',
            label: `Czekaj na czujnik #${count}`,
          });
        }

        steps.push({
          type: 'LIN',
          label: `Zjazd po detal #${count}`,
          pose: {
            x: cfg.pickPosition[0],
            y: cfg.pickPosition[1],
            z: cfg.pickPosition[2],
            roll,
            pitch,
            yaw,
          },
          speed: cfg.speedLin,
        });

        steps.push({
          type: 'GRIPPER',
          label: `Chwyć detal #${count}`,
          gripper: 'close',
        });

        steps.push({
          type: 'WAIT',
          label: 'Stabilizacja',
          waitMs: 220,
        });

        steps.push({
          type: 'LIN',
          label: `Uniesienie #${count}`,
          pose: {
            x: cfg.pickPosition[0],
            y: cfg.pickPosition[1],
            z: Number(safeZ.toFixed(1)),
            roll,
            pitch,
            yaw,
          },
          speed: Math.min(200, Math.round(cfg.speedLin * 1.3)),
        });

        steps.push({
          type: 'PTP',
          label: `Nad paletą ${tag}`,
          pose: { x: placeX, y: placeY, z: Number(safeZ.toFixed(1)), roll, pitch, yaw },
          speed: cfg.speedPtp,
        });

        steps.push({
          type: 'LIN',
          label: `Odkładanie ${tag}`,
          pose: { x: placeX, y: placeY, z: placeZ, roll, pitch, yaw },
          speed: cfg.speedLin,
        });

        steps.push({
          type: 'GRIPPER',
          label: `Zwolnij #${count}`,
          gripper: 'open',
        });

        steps.push({
          type: 'WAIT',
          label: 'Pauza po odłożeniu',
          waitMs: 180,
        });

        steps.push({
          type: 'LIN',
          label: `Odjazd znad palety ${tag}`,
          pose: { x: placeX, y: placeY, z: Number(safeZ.toFixed(1)), roll, pitch, yaw },
          speed: Math.min(200, Math.round(cfg.speedLin * 1.4)),
        });
      }
    }
  }

  return steps;
}
