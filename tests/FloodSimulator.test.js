import { describe, it, expect } from 'vitest';
import { updateFloodSimulation } from '../src/simulation/FloodSimulator.js';
import { TILE_TYPES, GAME_CONFIG } from '../src/shared/constants.js';

/**
 * Builds a minimal WorldState with a single water cell surrounded by houses,
 * a road cell, a dock cell, and one survivor on the water cell.
 */
function makeWorld({ floodLevel = 15 } = {}) {
  const size = 5;
  const grid = [];
  for (let y = 0; y < size; y += 1) {
    const row = [];
    for (let x = 0; x < size; x += 1) {
      let type = TILE_TYPES.HOUSE;
      if (x === 1 && y === 1) type = TILE_TYPES.WATER;
      if (x === 2 && y === 1) type = TILE_TYPES.ROAD;
      if (x === 3 && y === 1) type = TILE_TYPES.DOCK;
      const isWaterOrDock = type === TILE_TYPES.WATER || type === TILE_TYPES.DOCK;
      row.push({
        x,
        y,
        type,
        floodDepth: isWaterOrDock ? floodLevel : 0,
        riskLevel: 0,
        passable: isWaterOrDock
      });
    }
    grid.push(row);
  }
  return {
    gridSize: size,
    grid,
    dock: { x: 3, y: 1 },
    boat: { x: 3, y: 1, passengers: 0, maxCapacity: 4 },
    survivors: [
      { id: 'group-a', label: 'A', x: 1, y: 1, count: 3, remaining: 3, urgency: 'high', rescued: false, floodRisk: 0 }
    ],
    floodLevel,
    timeRemaining: 120,
    rescuedCount: 0,
    totalSurvivors: 3,
    score: 0,
    timeBonus: 0,
    status: 'playing',
    aiRecommendation: null,
    aiStatus: 'idle'
  };
}

describe('updateFloodSimulation', () => {
  it('returns null for deltaMs <= 0', () => {
    const world = makeWorld();
    expect(updateFloodSimulation(world, 0)).toBeNull();
    expect(updateFloodSimulation(world, -500)).toBeNull();
  });

  it('returns null for invalid input', () => {
    expect(updateFloodSimulation(null, 1000)).toBeNull();
    expect(updateFloodSimulation({}, 1000)).toBeNull();
  });

  it('increases floodLevel by 0.5 for deltaMs = 1000', () => {
    const world = makeWorld({ floodLevel: 15 });
    const result = updateFloodSimulation(world, 1000);
    expect(result).not.toBeNull();
    expect(result.floodLevel).toBeCloseTo(15.5, 5);
  });

  it('caps floodLevel at MAX_FLOOD_LEVEL', () => {
    const world = makeWorld({ floodLevel: 99.8 });
    const result = updateFloodSimulation(world, 10000);
    expect(result.floodLevel).toBe(GAME_CONFIG.MAX_FLOOD_LEVEL);
  });

  it('updates water cell floodDepth to the global floodLevel (Q3)', () => {
    const world = makeWorld({ floodLevel: 15 });
    const result = updateFloodSimulation(world, 1000);
    const waterPatch = result.cellUpdates.find((c) => c.x === 1 && c.y === 1);
    expect(waterPatch).toBeDefined();
    expect(waterPatch.floodDepth).toBeCloseTo(15.5, 5);
    expect(waterPatch.passable).toBe(true);
  });

  it('updates road cell floodDepth to floodLevel/2 (Q3)', () => {
    const world = makeWorld({ floodLevel: 15 });
    const result = updateFloodSimulation(world, 1000);
    const roadPatch = result.cellUpdates.find((c) => c.x === 2 && c.y === 1);
    expect(roadPatch).toBeDefined();
    expect(roadPatch.floodDepth).toBeCloseTo(7.75, 5);
  });

  it('marks road passable only when floodDepth >= 20 (Q2)', () => {
    // floodLevel 39 → next ~39.5 → road depth ~19.75 < 20 → not passable
    const w1 = makeWorld({ floodLevel: 39 });
    const r1 = updateFloodSimulation(w1, 1000);
    const road1 = r1.cellUpdates.find((c) => c.x === 2 && c.y === 1);
    expect(road1.passable).toBe(false);

    // floodLevel 40 → next ~40.5 → road depth ~20.25 >= 20 → passable
    const w2 = makeWorld({ floodLevel: 40 });
    const r2 = updateFloodSimulation(w2, 1000);
    const road2 = r2.cellUpdates.find((c) => c.x === 2 && c.y === 1);
    expect(road2.passable).toBe(true);
  });

  it('keeps water/dock always passable (Q2)', () => {
    const world = makeWorld({ floodLevel: 95 });
    const result = updateFloodSimulation(world, 1000);
    const waterPatch = result.cellUpdates.find((c) => c.x === 1 && c.y === 1);
    const dockPatch = result.cellUpdates.find((c) => c.x === 3 && c.y === 1);
    expect(waterPatch.passable).toBe(true);
    expect(dockPatch.passable).toBe(true);
  });

  it('keeps house/blocked non-passable and floodDepth 0 (Q3)', () => {
    const world = makeWorld({ floodLevel: 95 });
    const result = updateFloodSimulation(world, 1000);
    const housePatch = result.cellUpdates.find((c) => c.x === 0 && c.y === 0);
    // house cells are never modified
    expect(housePatch).toBeUndefined();
  });

  it('computes survivor floodRisk from their own cell depth (Q4)', () => {
    const world = makeWorld({ floodLevel: 15 });
    // survivor at (1,1) water cell → depth 15.5 → risk 0.155
    const result = updateFloodSimulation(world, 1000);
    const s = result.survivorRiskUpdates.find((u) => u.id === 'group-a');
    expect(s).toBeDefined();
    expect(s.floodRisk).toBeCloseTo(0.155, 5);
  });

  it('ignores already-rescued survivors', () => {
    const world = makeWorld({ floodLevel: 15 });
    world.survivors[0].rescued = true;
    const result = updateFloodSimulation(world, 1000);
    expect(result.survivorRiskUpdates.find((u) => u.id === 'group-a')).toBeUndefined();
  });

  it('never mutates worldState', () => {
    const world = makeWorld({ floodLevel: 15 });
    const snapshot = JSON.stringify(world);
    updateFloodSimulation(world, 1000);
    expect(JSON.stringify(world)).toBe(snapshot);
  });

  it('is deterministic', () => {
    const w1 = makeWorld({ floodLevel: 15 });
    const w2 = makeWorld({ floodLevel: 15 });
    expect(updateFloodSimulation(w1, 1000)).toEqual(updateFloodSimulation(w2, 1000));
  });

  it('handles multiple consecutive ticks without drift', () => {
    const world = makeWorld({ floodLevel: 15 });
    let level = 15;
    for (let i = 0; i < 10; i += 1) {
      // simulate applying the patch between ticks
      const patch = updateFloodSimulation(world, 1000);
      level = patch.floodLevel;
      world.floodLevel = patch.floodLevel;
      for (const p of patch.cellUpdates) {
        world.grid[p.y][p.x].floodDepth = p.floodDepth;
        world.grid[p.y][p.x].passable = p.passable;
      }
    }
    expect(level).toBeCloseTo(20, 5); // 15 + 10 * 0.5 = 20
  });
});