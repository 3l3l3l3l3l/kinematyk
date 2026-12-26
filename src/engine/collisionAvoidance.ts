import { type Vec3, vec3Dist } from '../kinematics';
import type {
  InterRobotDistance,
  SharedZoneConfig,
  SharedZoneRuntime,
  SwarmRobotId,
} from '../types/robotics';

export interface RobotPoseLinks {
  id: SwarmRobotId;
  priority: number;
  worldTcpMm: Vec3;
  /** World-space sample points along shoulder, elbow, wrist, TCP for arm distance checks. */
  worldLinkPointsMm: readonly Vec3[];
}

export const CAUTION_TCP_DIST_MM = 320;
export const INTERLOCK_ARM_DIST_MM = 185;

/**
 * Computes pairwise minimum distance between robot arms & TCPs in cell world space.
 */
export function computeInterRobotDistances(
  robots: readonly RobotPoseLinks[],
): InterRobotDistance[] {
  const results: InterRobotDistance[] = [];
  for (let i = 0; i < robots.length; i++) {
    for (let j = i + 1; j < robots.length; j++) {
      const a = robots[i]!;
      const b = robots[j]!;
      const tcpDist = vec3Dist(a.worldTcpMm, b.worldTcpMm);
      let minArm = tcpDist;
      for (const pa of a.worldLinkPointsMm) {
        for (const pb of b.worldLinkPointsMm) {
          const d = vec3Dist(pa, pb);
          if (d < minArm) minArm = d;
        }
      }
      const state: InterRobotDistance['state'] =
        minArm < INTERLOCK_ARM_DIST_MM
          ? 'interlock'
          : tcpDist < CAUTION_TCP_DIST_MM || minArm < CAUTION_TCP_DIST_MM * 0.85
            ? 'caution'
            : 'safe';
      results.push({
        pair: [a.id, b.id],
        tcpDistMm: tcpDist,
        minArmDistMm: minArm,
        state,
      });
    }
  }
  return results;
}

/**
 * Evaluates shared-zone locking (mutex interlock) for cooperating robots.
 * When a robot is already inside/claiming a shared zone, lower-priority or later-arriving
 * robots targeting the same zone are paused (returned in `yieldRobots`).
 */
export function evaluateSharedZones(
  zones: readonly SharedZoneConfig[],
  robots: readonly RobotPoseLinks[],
  requestedZoneByRobot: Record<SwarmRobotId, string | null>,
  previousOwners: Record<string, SwarmRobotId | null>,
): {
  zoneStates: SharedZoneRuntime[];
  nextOwners: Record<string, SwarmRobotId | null>;
  yieldRobots: Map<SwarmRobotId, string>;
} {
  const robotMap = new Map<SwarmRobotId, RobotPoseLinks>();
  for (const r of robots) robotMap.set(r.id, r);

  const zoneStates: SharedZoneRuntime[] = [];
  const nextOwners: Record<string, SwarmRobotId | null> = {};
  const yieldRobots = new Map<SwarmRobotId, string>();

  for (const z of zones) {
    const inside: SwarmRobotId[] = [];
    const requesting: SwarmRobotId[] = [];

    for (const rid of z.participants) {
      const rp = robotMap.get(rid);
      if (!rp) continue;
      const dist = vec3Dist(rp.worldTcpMm, z.centerMm);
      if (dist <= z.radiusMm) {
        inside.push(rid);
      }
      if (requestedZoneByRobot[rid] === z.id || dist <= z.radiusMm * 1.18) {
        requesting.push(rid);
      }
    }

    const candidates = Array.from(new Set([...inside, ...requesting]));
    let owner: SwarmRobotId | null = null;
    const prev = previousOwners[z.id] ?? null;

    if (candidates.length > 0) {
      if (prev && candidates.includes(prev)) {
        owner = prev;
      } else {
        // Choose highest priority (lowest numeric priority value)
        candidates.sort((a, b) => (robotMap.get(a)?.priority ?? 99) - (robotMap.get(b)?.priority ?? 99));
        owner = candidates[0] ?? null;
      }
    }

    const waiting = candidates.filter((rid) => rid !== owner);
    for (const wid of waiting) {
      yieldRobots.set(wid, `Strefa ${z.label} zajęta przez ${owner}`);
    }

    nextOwners[z.id] = owner;
    zoneStates.push({
      id: z.id,
      label: z.label,
      centerMm: z.centerMm,
      radiusMm: z.radiusMm,
      state: waiting.length > 0 ? 'interlock' : owner ? 'occupied' : 'free',
      owner,
      waiting,
    });
  }

  return { zoneStates, nextOwners, yieldRobots };
}
