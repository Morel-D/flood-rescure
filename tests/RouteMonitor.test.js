import { describe, it, expect } from 'vitest';
import {
  isRouteStillValid,
  monitorAndRecalculateRoute
} from '../src/ai/RouteMonitor.js';
import { createInitialWorldState, cloneWorldState } from '../src/shared/WorldState.js';

describe('RouteMonitor — isRouteStillValid', () => {
  it('returns valid for empty route', () => {
    const state = createInitialWorldState();
    expect(isRouteStillValid([], state).valid).toBe(true);
  });

  it('returns valid for passable cells', () => {
    const state = createInitialWorldState();
    const route = [{ x: 1, y: 10 }, { x: 2, y: 10 }];
    for (const p of route) state.grid[p.y][p.x].passable = true;
    expect(isRouteStillValid(route, state).valid).toBe(true);
  });

  it('detects blocked cell and reports coordinates', () => {
    const state = createInitialWorldState();
    state.grid[10][1].passable = false;
    const r = isRouteStillValid([{ x: 1, y: 10 }, { x: 2, y: 10 }], state);
    expect(r.valid).toBe(false);
    expect(r.blockedAt).toEqual({ x: 1, y: 10 });
  });

  it('detects out-of-bounds cell', () => {
    const state = createInitialWorldState();
    const r = isRouteStillValid([{ x: 99, y: 99 }], state);
    expect(r.valid).toBe(false);
    expect(r.blockedAt).toEqual({ x: 99, y: 99 });
  });

  it('handles invalid route input', () => {
    const state = createInitialWorldState();
    expect(isRouteStillValid(null, state).valid).toBe(false);
    expect(isRouteStillValid(undefined, state).valid).toBe(false);
  });
});

describe('RouteMonitor — monitorAndRecalculateRoute', () => {
  it('returns unchanged when route still valid', () => {
    const state = cloneWorldState(createInitialWorldState());
    state.boat.target = { x: 2, y: 10 };
    state.boat.path = [{ x: 1, y: 10 }, { x: 2, y: 10 }];
    state.grid[10][1].passable = true;
    state.grid[10][2].passable = true;

    const res = monitorAndRecalculateRoute(state);
    expect(res.changed).toBe(false);
    expect(res.route).toEqual(state.boat.path);
  });

  it('returns unchanged when no target', () => {
    const state = cloneWorldState(createInitialWorldState());
    state.boat.target = null;
    const res = monitorAndRecalculateRoute(state);
    expect(res.changed).toBe(false);
    expect(res.reason).toBe('No target');
  });

  it('recalculates when route becomes blocked', () => {
    const state = cloneWorldState(createInitialWorldState());
    // Find a reachable water target
    const target = state.survivors[0];
    state.boat.target = { x: target.x, y: target.y };
    state.boat.path = [{ x: target.x, y: target.y }];
    // Block that cell
    state.grid[target.y][target.x].passable = false;

    const res = monitorAndRecalculateRoute(state);
    expect(res.changed).toBe(true);
    // Either a new route or null
    if (res.route !== null) {
      expect(Array.isArray(res.route)).toBe(true);
      expect(res.route.length).toBeGreaterThan(0);
    }
  });

  it('returns null route when target unreachable', () => {
    const state = cloneWorldState(createInitialWorldState());
    const target = state.survivors[0];
    state.boat.target = { x: target.x, y: target.y };
    state.boat.path = [{ x: target.x, y: target.y }];
    // Isolate target cell
    for (let y = 0; y < state.gridSize; y += 1) {
      for (let x = 0; x < state.gridSize; x += 1) {
        if (x === target.x && y === target.y) continue;
        state.grid[y][x].passable = false;
      }
    }
    state.grid[target.y][target.x].passable = false;

    const res = monitorAndRecalculateRoute(state);
    expect(res.changed).toBe(true);
    expect(res.route).toBeNull();
  });

  it('handles invalid state', () => {
    const res = monitorAndRecalculateRoute(null);
    expect(res.changed).toBe(false);
    expect(res.route).toBeNull();
  });

  it('never mutates worldState', () => {
    const state = cloneWorldState(createInitialWorldState());
    const before = JSON.stringify(state);
    monitorAndRecalculateRoute(state);
    expect(JSON.stringify(state)).toBe(before);
  });
});