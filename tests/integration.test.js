import { describe, it, expect } from 'vitest';
import { createInitialWorldState, cloneWorldState } from '../src/shared/WorldState.js';
import { updateFloodSimulation } from '../src/simulation/FloodSimulator.js';
import { rankSurvivorGroups } from '../src/ai/PriorityEngine.js';
import { getRescueRecommendation } from '../src/ai/RescuePlanner.js';
import { findPath } from '../src/ai/Pathfinding.js';

describe('Integration — AI & Simulation end-to-end', () => {
  it('flood progresses and updates passability over 30s', () => {
    const state = createInitialWorldState();
    let level = state.floodLevel;

    for (let i = 0; i < 30; i += 1) {
      const update = updateFloodSimulation(cloneWorldState(state), 1000);
      expect(update).not.toBeNull();
      level = update.floodLevel;
      state.floodLevel = update.floodLevel;
      for (const p of update.cellUpdates) {
        state.grid[p.y][p.x].floodDepth = p.floodDepth;
        state.grid[p.y][p.x].passable = p.passable;
      }
    }

    expect(level).toBeCloseTo(state.floodLevel, 1);
    expect(level).toBeGreaterThan(29); // 15 + 30*0.5 = 30
  });

  it('PriorityEngine returns at least one group on initial state', () => {
    const state = createInitialWorldState();
    const ranked = rankSurvivorGroups(state);
    expect(ranked.length).toBeGreaterThan(0);
    expect(ranked[0].priorityScore).toBeGreaterThan(0);
  });

  it('RescuePlanner returns a feasible recommendation on initial state', () => {
    const state = createInitialWorldState();
    const rec = getRescueRecommendation(cloneWorldState(state));
    expect(rec).not.toBeNull();
    expect(rec.targetId).toBeTruthy();
    expect(rec.route.length).toBeGreaterThan(0);
    expect(rec.priorityScore).toBeGreaterThan(0);
  });

  it('A* finds a path from dock to each survivor on initial state', () => {
    const state = createInitialWorldState();
    for (const g of state.survivors) {
      const path = findPath(state, { x: state.dock.x, y: state.dock.y }, { x: g.x, y: g.y });
      expect(path).not.toBeNull();
      expect(path[path.length - 1]).toEqual({ x: g.x, y: g.y });
    }
  });
});