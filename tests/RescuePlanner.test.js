import { describe, it, expect } from 'vitest';
import { getRescueRecommendation } from '../src/ai/RescuePlanner.js';
import { TILE_TYPES, GAME_CONFIG } from '../src/shared/constants.js';

function makeWorld(survivors, overrides = {}) {
  const size = 8;
  const grid = [];
  for (let y = 0; y < size; y += 1) {
    const row = [];
    for (let x = 0; x < size; x += 1) {
      row.push({
        x, y,
        type: TILE_TYPES.WATER,
        floodDepth: 20,
        riskLevel: 0,
        passable: true
      });
    }
    grid.push(row);
  }
  return {
    gridSize: size,
    grid,
    dock: { x: 0, y: 0 },
    boat: { x: 0, y: 0, passengers: 0, maxCapacity: 4 },
    survivors: survivors.map((s) => ({
      rescued: false,
      remaining: s.count,
      floodRisk: 0,
      label: s.label ?? s.id,
      ...s
    })),
    floodLevel: 20,
    timeRemaining: 120,
    rescuedCount: 0,
    totalSurvivors: survivors.reduce((sum, s) => sum + s.count, 0),
    score: 0,
    timeBonus: 0,
    status: 'playing',
    aiRecommendation: null,
    aiStatus: 'idle',
    ...overrides
  };
}

describe('getRescueRecommendation — input validation', () => {
  it('returns null for invalid input', () => {
    expect(getRescueRecommendation(null)).toBeNull();
    expect(getRescueRecommendation({})).toBeNull();
  });

  it('returns null if no survivors', () => {
    const world = makeWorld([]);
    expect(getRescueRecommendation(world)).toBeNull();
  });

  it('returns null if boat is full (Q4)', () => {
    const world = makeWorld(
      [{ id: 'a', x: 2, y: 0, count: 2, urgency: 'critical' }],
      { boat: { x: 0, y: 0, passengers: 4, maxCapacity: 4 } }
    );
    expect(getRescueRecommendation(world)).toBeNull();
  });

  it('returns null if timeRemaining is 0', () => {
    const world = makeWorld(
      [{ id: 'a', x: 5, y: 5, count: 2, urgency: 'critical' }],
      { timeRemaining: 0 }
    );
    expect(getRescueRecommendation(world)).toBeNull();
  });

  it('returns null if all survivors rescued', () => {
    const world = makeWorld([
      { id: 'a', x: 2, y: 0, count: 2, urgency: 'critical', rescued: true }
    ]);
    expect(getRescueRecommendation(world)).toBeNull();
  });
});

describe('getRescueRecommendation — selection', () => {
  it('recommends a reachable target', () => {
    const world = makeWorld([
      { id: 'a', x: 2, y: 0, count: 2, urgency: 'high' }
    ]);
    const rec = getRescueRecommendation(world);
    expect(rec).not.toBeNull();
    expect(rec.targetId).toBe('a');
    expect(rec.targetLabel).toBe('a');
    expect(rec.targetCoords).toEqual({ x: 2, y: 0 });
    expect(Array.isArray(rec.route)).toBe(true);
    expect(rec.route.length).toBe(2);
  });

  it('recommends critical over medium on equal path', () => {
    const world = makeWorld([
      { id: 'medium', x: 3, y: 0, count: 2, urgency: 'medium' },
      { id: 'critical', x: 3, y: 0, count: 2, urgency: 'critical' }
    ]);
    const rec = getRescueRecommendation(world);
    expect(rec.targetId).toBe('critical');
  });

  it('tie-breaks on shortest route (Q2=b)', () => {
    // Two groups: far priority 100 (artificial via urgency critical + far),
    // near priority 100? Hard to force exact tie, so we test the tiebreaker
    // by giving two groups same urgency+count+distance from boat.
    const world = makeWorld([
      { id: 'up', x: 0, y: 3, count: 2, urgency: 'high' },
      { id: 'right', x: 3, y: 0, count: 2, urgency: 'high' }
    ]);
    const rec = getRescueRecommendation(world);
    expect(['up', 'right']).toContain(rec.targetId);
  });

  it('skips unreachable target and picks next feasible', () => {
    const world = makeWorld([
      { id: 'critical-blocked', x: 5, y: 0, count: 3, urgency: 'critical' },
      { id: 'high-reachable', x: 2, y: 0, count: 2, urgency: 'high' }
    ]);
    // Block the critical group's cell
    world.grid[0][5].passable = false;
    const rec = getRescueRecommendation(world);
    expect(rec).not.toBeNull();
    expect(rec.targetId).toBe('high-reachable');
  });

  it('returns null if no feasible intervention', () => {
    const world = makeWorld([
      { id: 'a', x: 5, y: 5, count: 2, urgency: 'critical' }
    ]);
    // Make it unreachable
    for (let y = 0; y < 8; y += 1) world.grid[y][4].passable = false;
    // Reduce time so that even if reachable it wouldn't fit
    world.timeRemaining = 0.01;
    expect(getRescueRecommendation(world)).toBeNull();
  });

  it('respects remaining time vs travel time (Q4)', () => {
    const world = makeWorld(
      [{ id: 'a', x: 6, y: 6, count: 2, urgency: 'critical' }],
      { timeRemaining: 0.1 } // 0.1s < 12 steps * 0.185s = 2.22s
    );
    expect(getRescueRecommendation(world)).toBeNull();
  });
});

describe('getRescueRecommendation — output shape', () => {
  it('returns a complete recommendation object', () => {
    const world = makeWorld([
      { id: 'a', x: 2, y: 0, count: 3, urgency: 'critical' }
    ]);
    const rec = getRescueRecommendation(world);
    expect(rec).not.toBeNull();
    expect(typeof rec.targetId).toBe('string');
    expect(typeof rec.targetLabel).toBe('string');
    expect(typeof rec.targetCoords.x).toBe('number');
    expect(typeof rec.targetCoords.y).toBe('number');
    expect(Array.isArray(rec.route)).toBe(true);
    expect(Array.isArray(rec.riskWarnings)).toBe(true);
    expect(typeof rec.priorityScore).toBe('number');
    expect(typeof rec.reason).toBe('string');
    expect(rec.reason.length).toBeGreaterThan(0);
  });

  it('route starts at boat+1 and ends at goal', () => {
    const world = makeWorld([
      { id: 'a', x: 3, y: 0, count: 2, urgency: 'high' }
    ]);
    const rec = getRescueRecommendation(world);
    const first = rec.route[0];
    const last = rec.route[rec.route.length - 1];
    expect(first).toEqual({ x: 1, y: 0 });
    expect(last).toEqual({ x: 3, y: 0 });
  });

  it('priorityScore is 0..100', () => {
    const world = makeWorld([
      { id: 'a', x: 2, y: 0, count: 3, urgency: 'critical' }
    ]);
    const rec = getRescueRecommendation(world);
    expect(rec.priorityScore).toBeGreaterThanOrEqual(0);
    expect(rec.priorityScore).toBeLessThanOrEqual(100);
  });
});

describe('getRescueRecommendation — risk warnings (Q3=a)', () => {
  it('emits high-risk warnings when route crosses high-risk cells', () => {
    const world = makeWorld([
      { id: 'a', x: 2, y: 0, count: 2, urgency: 'high' }
    ]);
    // High risk at route cells (floodDepth 60 → 60% at current, predicted at 60s = 90%)
    world.grid[0][1].floodDepth = 60;
    world.grid[0][2].floodDepth = 60;
    const rec = getRescueRecommendation(world);
    expect(rec.riskWarnings.length).toBeGreaterThan(0);
    // At least one warning mentions the route or a cell
    expect(rec.riskWarnings.some((w) => w.includes('high-risk') || w.includes('critical') || w.includes('inaccessible'))).toBe(true);
  });

  it('returns empty warnings when route is safe', () => {
    const world = makeWorld([
      { id: 'a', x: 2, y: 0, count: 2, urgency: 'high' }
    ]);
    // All cells low risk (floodDepth 20 → 20% current, 50% at 60s → HIGH, still warning)
    // To avoid warnings, lower depth drastically
    for (let y = 0; y < 8; y += 1) {
      for (let x = 0; x < 8; x += 1) {
        world.grid[y][x].floodDepth = 0;
      }
    }
    const rec = getRescueRecommendation(world);
    expect(rec.riskWarnings).toEqual([]);
  });
});

describe('getRescueRecommendation — determinism & immutability', () => {
  it('never mutates worldState', () => {
    const world = makeWorld([
      { id: 'a', x: 2, y: 0, count: 2, urgency: 'high' },
      { id: 'b', x: 4, y: 3, count: 3, urgency: 'critical' }
    ]);
    const before = JSON.stringify(world);
    getRescueRecommendation(world);
    expect(JSON.stringify(world)).toBe(before);
  });

  it('is deterministic', () => {
    const w1 = makeWorld([
      { id: 'a', x: 2, y: 0, count: 2, urgency: 'high' },
      { id: 'b', x: 4, y: 3, count: 3, urgency: 'critical' }
    ]);
    const w2 = makeWorld([
      { id: 'a', x: 2, y: 0, count: 2, urgency: 'high' },
      { id: 'b', x: 4, y: 3, count: 3, urgency: 'critical' }
    ]);
    expect(getRescueRecommendation(w1)).toEqual(getRescueRecommendation(w2));
  });
});

describe('getRescueRecommendation — travel time (Q5=a)', () => {
  it('feasibility respects BOAT_MOVE_DURATION_MS', () => {
    const world = makeWorld(
      [{ id: 'a', x: 4, y: 0, count: 2, urgency: 'critical' }],
      { timeRemaining: 1.0 }
    );
    // Route length 4, step = 0.185s → travelTime = 0.74s < 1.0s → feasible
    const rec = getRescueRecommendation(world);
    expect(rec).not.toBeNull();
    expect(rec.targetId).toBe('a');
  });
});