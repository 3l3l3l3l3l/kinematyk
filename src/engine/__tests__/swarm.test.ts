import { describe, expect, it } from 'vitest';
import { JOINTS } from '../../kinematics';
import {
  computeInterRobotDistances,
  evaluateSharedZones,
} from '../collisionAvoidance';
import { exportSwarmRobotCode } from '../codeExporter';
import { SwarmEngine } from '../swarmEngine';
import {
  SWARM_SCENARIOS,
  computeRobotWorldTcp,
} from '../swarmScenarios';
import type { SwarmRobotId } from '../../types/robotics';

describe('Swarm scenarios & kinematics safety', () => {
  it('keeps all waypoints within mechanical joint limits and above Z = 0', () => {
    for (const sc of SWARM_SCENARIOS) {
      expect(sc.robots.length).toBe(4);
      for (const base of sc.robots) {
        const track = sc.tracks[base.id];
        expect(track.length).toBeGreaterThanOrEqual(4);
        for (const wp of track) {
          expect(wp.jointsDeg).toBeDefined();
          for (let j = 0; j < 6; j++) {
            const ang = wp.jointsDeg![j]!;
            const lim = JOINTS[j]!;
            expect(ang, `${sc.id}/${base.id}/${wp.label} J${j + 1}`).toBeGreaterThanOrEqual(lim.minDeg);
            expect(ang, `${sc.id}/${base.id}/${wp.label} J${j + 1}`).toBeLessThanOrEqual(lim.maxDeg);
          }
          const tcp = computeRobotWorldTcp(base, wp.jointsDeg!);
          expect(tcp[2], `${sc.id}/${base.id}/${wp.label} TCP Z`).toBeGreaterThan(20);
        }
      }
    }
  });
});

describe('Collision avoidance & Shared Zone interlocks', () => {
  it('locks shared zone to higher-priority robot and holds waiting robot', () => {
    const res = evaluateSharedZones(
      [{ id: 'Z1', label: 'Z1', centerMm: [0, 0, 100], radiusMm: 250, participants: ['R1', 'R2'] }],
      [
        { id: 'R1', priority: 1, worldTcpMm: [50, 0, 100], worldLinkPointsMm: [[50, 0, 100]] },
        { id: 'R2', priority: 2, worldTcpMm: [120, 0, 100], worldLinkPointsMm: [[120, 0, 100]] },
      ],
      { R1: 'Z1', R2: 'Z1', R3: null, R4: null },
      {},
    );
    expect(res.zoneStates[0]!.state).toBe('interlock');
    expect(res.zoneStates[0]!.owner).toBe('R1');
    expect(res.yieldRobots.has('R2')).toBe(true);
    expect(res.yieldRobots.has('R1')).toBe(false);
  });

  it('computes pairwise inter-robot arm distances', () => {
    const dists = computeInterRobotDistances([
      { id: 'R1', priority: 1, worldTcpMm: [0, 0, 100], worldLinkPointsMm: [[0, 0, 100]] },
      { id: 'R2', priority: 2, worldTcpMm: [150, 0, 100], worldLinkPointsMm: [[150, 0, 100]] },
    ]);
    expect(dists.length).toBe(1);
    expect(dists[0]!.tcpDistMm).toBeCloseTo(150, 3);
    expect(dists[0]!.state).toBe('interlock');
  });
});

describe('SwarmEngine lifecycle & code exporter', () => {
  it('advances master clock, freezes on E-STOP, and resets cleanly', () => {
    const eng = new SwarmEngine(SWARM_SCENARIOS[0]!);
    const t0 = eng.getSnapshot().cycleTimeSec;
    const s1 = eng.step(0.05, 100, false, false);
    expect(s1.cycleTimeSec).toBeGreaterThan(t0);

    const sStop = eng.step(0.05, 100, false, true);
    expect(sStop.cellStatus).toBe('E-STOP');
    const tStop = sStop.cycleTimeSec;
    const sStop2 = eng.step(0.05, 100, false, true);
    expect(sStop2.cycleTimeSec).toBe(tStop);

    eng.reset();
    expect(eng.getSnapshot().cycleTimeSec).toBe(0);
  });

  it('exports KRL, RAPID, and URScript for all 4 swarm robots', () => {
    const sc = SWARM_SCENARIOS[0]!;
    for (const id of ['R1', 'R2', 'R3', 'R4'] as SwarmRobotId[]) {
      expect(exportSwarmRobotCode('krl', sc, id)).toContain('DEF ');
      expect(exportSwarmRobotCode('rapid', sc, id)).toContain('MODULE ');
      expect(exportSwarmRobotCode('urscript', sc, id)).toContain('def ');
    }
  });
});
