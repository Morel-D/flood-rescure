import { describe, it, expect } from 'vitest';
import { findPath } from '../src/ai/Pathfinding.js';

/**
 * Builds a minimal WorldState with a rectangular grid where passable cells
 * are described by `blocked` coordinates.
 * @param {number} size
 * @param {Array<{x:number,y:number}>} blocked
 */
function makeWorld(size, blocked = []) {
  const blockedSet = new Set(blocked.map((p) => `${p.x},${p.y}`));
  const grid = [];
  for (let y = 0; y < size; y += 1) {
    const row = [];
    for (let x = 0; x < size; x += 1) {
      const passable = !blockedSet.has(`${x},${y}`);
      row.push({
        x,
        y,
        type: passable ? 'water' : 'blocked',
        floodDepth: 0,
        riskLevel: 0,
        passable
      });
    }
    grid.push(row);
  }
  return {
    gridSize: size,
    grid,
    dock: { x: 0, y: 0 },
    boat: { x: 0, y: 0, passengers: 0, maxCapacity: 4 },
    survivors: [],
    floodLevel: 0,
    timeRemaining: 120,
    rescuedCount: 0,
    totalSurvivors: 0,
    score: 0,
    timeBonus: 0,
    status: 'playing',
    aiRecommendation: null,
    aiStatus: 'idle'
  };
}

describe('findPath — A* pathfinding', () => {
  it('returns [] when start equals goal', () => {
    const world = makeWorld(5);
    expect(findPath(world, { x: 0, y: 0 }, { x: 0, y: 0 })).toEqual([]);
  });

  it('finds a direct horizontal path', () => {
    const world = makeWorld(5);
    const path = findPath(world, { x: 0, y: 0 }, { x: 3, y: 0 });
    expect(path).toEqual([
      { x: 1, y: 0 },
      { x: 2, y: 0 },
      { x: 3, y: 0 }
    ]);
  });

  it('finds a direct vertical path', () => {
    const world = makeWorld(5);
    const path = findPath(world, { x: 2, y: 0 }, { x: 2, y: 3 });
    expect(path).toEqual([
      { x: 2, y: 1 },
      { x: 2, y: 2 },
      { x: 2, y: 3 }
    ]);
  });

  it('navigates around a single obstacle', () => {
    // Wall blocking the direct horizontal line at x=2 for y=0..3,
    // leaving only y=4 open.
    const world = makeWorld(5, [
      { x: 2, y: 0 },
      { x: 2, y: 1 },
      { x: 2, y: 2 },
      { x: 2, y: 3 }
    ]);
    const path = findPath(world, { x: 0, y: 0 }, { x: 4, y: 0 });
    expect(path).not.toBeNull();
    // Every step must be passable
    for (const step of path) {
      const cell = world.grid[step.y][step.x];
      expect(cell.passable).toBe(true);
    }
    // Goal included, start excluded
    expect(path[path.length - 1]).toEqual({ x: 4, y: 0 });
    expect(path[0]).not.toEqual({ x: 0, y: 0 });
    // Path must cross y=4 to go around the wall
    expect(path.some((p) => p.y === 4)).toBe(true);
  });

  it('returns null when goal is not passable', () => {
    const world = makeWorld(5, [{ x: 4, y: 4 }]);
    expect(findPath(world, { x: 0, y: 0 }, { x: 4, y: 4 })).toBeNull();
  });

  it('returns null when no path exists', () => {
    // Full vertical wall splitting the grid in two
    const wall = [];
    for (let y = 0; y < 5; y += 1) wall.push({ x: 2, y });
    const world = makeWorld(5, wall);
    expect(findPath(world, { x: 0, y: 0 }, { x: 4, y: 4 })).toBeNull();
  });

  it('returns null when start is not passable', () => {
    const world = makeWorld(5, [{ x: 0, y: 0 }]);
    expect(findPath(world, { x: 0, y: 0 }, { x: 4, y: 4 })).toBeNull();
  });

  it('returns null for out-of-bounds coordinates', () => {
    const world = makeWorld(5);
    expect(findPath(world, { x: -1, y: 0 }, { x: 4, y: 4 })).toBeNull();
    expect(findPath(world, { x: 0, y: 0 }, { x: 10, y: 10 })).toBeNull();
  });

  it('returns null for invalid inputs', () => {
    const world = makeWorld(5);
    expect(findPath(null, { x: 0, y: 0 }, { x: 4, y: 4 })).toBeNull();
    expect(findPath(world, null, { x: 4, y: 4 })).toBeNull();
    expect(findPath(world, { x: 0, y: 0 }, undefined)).toBeNull();
  });

  it('never mutates worldState', () => {
    const world = makeWorld(5);
    const snapshot = JSON.stringify(world);
    findPath(world, { x: 0, y: 0 }, { x: 4, y: 4 });
    expect(JSON.stringify(world)).toBe(snapshot);
  });

  it('is deterministic (same inputs → same output)', () => {
    const world = makeWorld(5, [{ x: 2, y: 2 }]);
    const p1 = findPath(world, { x: 0, y: 0 }, { x: 4, y: 4 });
    const p2 = findPath(world, { x: 0, y: 0 }, { x: 4, y: 4 });
    expect(p1).toEqual(p2);
  });

  it('returns a path of optimal length on an open grid', () => {
    const world = makeWorld(6);
    const path = findPath(world, { x: 0, y: 0 }, { x: 5, y: 5 });
    // Manhattan distance = 10 → exactly 10 steps
    expect(path).toHaveLength(10);
  });
});