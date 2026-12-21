import { describe, it, expect } from 'vitest';
import {
  generateFloodEvents,
  computeAffectedArea,
  applyEventToPatches
} from '../src/simulation/FloodEventManager.js';
import { createInitialWorldState } from '../src/shared/WorldState.js';

describe('FloodEventManager — computeAffectedArea', () => {
  it('returns cells within Manhattan radius', () => {
    const state = createInitialWorldState();
    const cells = computeAffectedArea({ x: 5, y: 5 }, 1, state);
    // center + 4 neighbors = 5
    expect(cells.length).toBe(5);
  });

  it('clamps to grid bounds (corner)', () => {
    const state = createInitialWorldState();
    const cells = computeAffectedArea({ x: 0, y: 0 }, 2, state);
    for (const c of cells) {
      expect(c.x).toBeGreaterThanOrEqual(0);
      expect(c.y).toBeGreaterThanOrEqual(0);
    }
  });

  it('radius 0 returns only center', () => {
    const state = createInitialWorldState();
    const cells = computeAffectedArea({ x: 3, y: 3 }, 0, state);
    expect(cells).toEqual([{ x: 3, y: 3 }]);
  });
});

describe('FloodEventManager — generateFloodEvents', () => {
  it('returns [] for invalid input', () => {
    expect(generateFloodEvents(null, 100)).toEqual([]);
    expect(generateFloodEvents({}, 100)).toEqual([]);
  });

  it('returns [] before 20s', () => {
    const state = createInitialWorldState();
    expect(generateFloodEvents(state, 0)).toEqual([]);
    expect(generateFloodEvents(state, 19)).toEqual([]);
  });

  it('returns at least 1 event after 20s', () => {
    const state = createInitialWorldState();
    const events = generateFloodEvents(state, 20, 42);
    expect(events.length).toBeGreaterThanOrEqual(1);
  });

  it('caps at 5 events', () => {
    const state = createInitialWorldState();
    const events = generateFloodEvents(state, 10000, 42);
    expect(events.length).toBeLessThanOrEqual(5);
  });

  it('is deterministic for the same seed', () => {
    const state = createInitialWorldState();
    const a = generateFloodEvents(state, 200, 42);
    const b = generateFloodEvents(state, 200, 42);
    expect(a).toEqual(b);
  });

  it('produces different events for different seeds', () => {
    const state = createInitialWorldState();
    const a = generateFloodEvents(state, 200, 42);
    const b = generateFloodEvents(state, 200, 99);
    expect(a).not.toEqual(b);
  });

  it('each event has expected shape', () => {
    const state = createInitialWorldState();
    const events = generateFloodEvents(state, 200, 42);
    for (const ev of events) {
      expect(['surge', 'debris', 'drain']).toContain(ev.type);
      expect(ev.center).toBeTruthy();
      expect(typeof ev.center.x).toBe('number');
      expect(typeof ev.center.y).toBe('number');
      expect(typeof ev.radius).toBe('number');
      expect(Array.isArray(ev.affectedCells)).toBe(true);
      expect(typeof ev.description).toBe('string');
    }
  });
});

describe('FloodEventManager — applyEventToPatches', () => {
  it('surge increases floodDepth', () => {
    const state = createInitialWorldState();
    const event = {
      type: 'surge',
      center: { x: 5, y: 5 },
      radius: 1,
      magnitude: 10,
      affectedCells: computeAffectedArea({ x: 5, y: 5 }, 1, state)
    };
    const before = state.grid[5][5].floodDepth;
    const patches = applyEventToPatches(event, state);
    const centerPatch = patches.find((p) => p.x === 5 && p.y === 5);
    expect(centerPatch).toBeDefined();
    expect(centerPatch.floodDepth).toBe(Math.min(100, before + 10));
  });

  it('drain decreases floodDepth (clamped at 0)', () => {
    const state = createInitialWorldState();
    state.grid[5][5].floodDepth = 5;
    const event = {
      type: 'drain',
      center: { x: 5, y: 5 },
      radius: 0,
      magnitude: 10,
      affectedCells: [{ x: 5, y: 5 }]
    };
    const patches = applyEventToPatches(event, state);
    expect(patches[0].floodDepth).toBe(0);
  });

  it('debris marks cells not passable', () => {
    const state = createInitialWorldState();
    const event = {
      type: 'debris',
      center: { x: 5, y: 5 },
      radius: 1,
      magnitude: 0,
      affectedCells: computeAffectedArea({ x: 5, y: 5 }, 1, state)
    };
    const patches = applyEventToPatches(event, state);
    for (const p of patches) {
      expect(p.passable).toBe(false);
    }
  });

  it('never mutates worldState', () => {
    const state = createInitialWorldState();
    const before = JSON.stringify(state);
    const events = generateFloodEvents(state, 200, 42);
    for (const ev of events) applyEventToPatches(ev, state);
    expect(JSON.stringify(state)).toBe(before);
  });
});