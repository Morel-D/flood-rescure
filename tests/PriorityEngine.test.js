import { describe, it, expect } from 'vitest';
import { rankSurvivorGroups, PRIORITY_WEIGHTS } from '../src/ai/PriorityEngine.js';
import { TILE_TYPES } from '../src/shared/constants.js';

/**
 * Builds a simple 6x6 world with an open water grid, a boat at (0,0),
 * and the provided survivors. Passability is always true for water.
 */
function makeWorld(survivors, { boat = { x: 0, y: 0, maxCapacity: 4 } } = {}) {
  const size = 6;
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
    boat: { x: boat.x, y: boat.y, passengers: 0, maxCapacity: boat.maxCapacity },
    survivors: survivors.map((s) => ({
      rescued: false,
      remaining: s.count,
      floodRisk: 0,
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
    aiStatus: 'idle'
  };
}

describe('rankSurvivorGroups — weights', () => {
  it('weights sum to 100', () => {
    const sum = Object.values(PRIORITY_WEIGHTS).reduce((a, b) => a + b, 0);
    expect(sum).toBe(100);
  });
});

describe('rankSurvivorGroups — ranking', () => {
  it('returns [] for invalid input', () => {
    expect(rankSurvivorGroups(null)).toEqual([]);
    expect(rankSurvivorGroups({})).toEqual([]);
    expect(rankSurvivorGroups({ survivors: [], grid: [] })).toEqual([]);
  });

  it('excludes rescued groups', () => {
    const world = makeWorld([
      { id: 'a', x: 2, y: 0, count: 2, urgency: 'high', rescued: true },
      { id: 'b', x: 3, y: 0, count: 2, urgency: 'high' }
    ]);
    const ranked = rankSurvivorGroups(world);
    expect(ranked.find((r) => r.id === 'a')).toBeUndefined();
    expect(ranked.find((r) => r.id === 'b')).toBeDefined();
  });

  it('excludes groups with remaining = 0', () => {
    const world = makeWorld([
      { id: 'a', x: 2, y: 0, count: 0, remaining: 0, urgency: 'high' }
    ]);
    expect(rankSurvivorGroups(world)).toHaveLength(0);
  });

  it('excludes unreachable groups (Q4=b)', () => {
    const world = makeWorld([
      { id: 'a', x: 2, y: 0, count: 2, urgency: 'high' }
    ]);
    // Block all neighbors of (2,0) to make it unreachable
    world.grid[0][1].passable = false;
    world.grid[1][2].passable = false;
    world.grid[0][3].passable = false;
    // Also block the boat's own position? No — boat at (0,0), goal at (2,0) is surrounded
    const ranked = rankSurvivorGroups(world);
    expect(ranked.find((r) => r.id === 'a')).toBeUndefined();
  });

  it('sorts results by priorityScore DESC', () => {
    const world = makeWorld([
      { id: 'far-calm', x: 5, y: 5, count: 1, urgency: 'medium' },
      { id: 'near-critical', x: 1, y: 0, count: 3, urgency: 'critical' }
    ]);
    const ranked = rankSurvivorGroups(world);
    expect(ranked).toHaveLength(2);
    expect(ranked[0].id).toBe('near-critical');
    expect(ranked[0].priorityScore).toBeGreaterThan(ranked[1].priorityScore);
  });

  it('ranks critical urgency above medium on equal distance/size', () => {
    const world = makeWorld([
      { id: 'a', x: 2, y: 0, count: 2, urgency: 'medium' },
      { id: 'b', x: 2, y: 0, count: 2, urgency: 'critical' }
    ]);
    const ranked = rankSurvivorGroups(world);
    expect(ranked[0].id).toBe('b');
  });

  it('scores are 0..100 integers', () => {
    const world = makeWorld([
      { id: 'a', x: 2, y: 0, count: 2, urgency: 'high' }
    ]);
    const ranked = rankSurvivorGroups(world);
    for (const r of ranked) {
      expect(Number.isInteger(r.priorityScore)).toBe(true);
      expect(r.priorityScore).toBeGreaterThanOrEqual(0);
      expect(r.priorityScore).toBeLessThanOrEqual(100);
    }
  });

  it('includes a non-empty reason string', () => {
    const world = makeWorld([
      { id: 'a', x: 1, y: 0, count: 2, urgency: 'critical' }
    ]);
    const ranked = rankSurvivorGroups(world);
    expect(ranked[0].reason).toBeTruthy();
    expect(typeof ranked[0].reason).toBe('string');
  });

  it('is deterministic', () => {
    const w1 = makeWorld([
      { id: 'a', x: 1, y: 0, count: 2, urgency: 'high' },
      { id: 'b', x: 3, y: 3, count: 3, urgency: 'critical' }
    ]);
    const w2 = makeWorld([
      { id: 'a', x: 1, y: 0, count: 2, urgency: 'high' },
      { id: 'b', x: 3, y: 3, count: 3, urgency: 'critical' }
    ]);
    expect(rankSurvivorGroups(w1)).toEqual(rankSurvivorGroups(w2));
  });

  it('never mutates worldState', () => {
    const world = makeWorld([
      { id: 'a', x: 1, y: 0, count: 2, urgency: 'high' }
    ]);
    const before = JSON.stringify(world);
    rankSurvivorGroups(world);
    expect(JSON.stringify(world)).toBe(before);
  });
});