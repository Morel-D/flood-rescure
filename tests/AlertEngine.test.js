import { describe, it, expect } from 'vitest';
import { detectAlerts } from '../src/ai/AlertEngine.js';
import { createInitialWorldState } from '../src/shared/WorldState.js';

describe('AlertEngine — input validation', () => {
  it('returns [] for invalid input', () => {
    expect(detectAlerts(null)).toEqual([]);
    expect(detectAlerts(undefined)).toEqual([]);
    expect(detectAlerts({})).toEqual([]);
  });

  it('returns an array', () => {
    const state = createInitialWorldState();
    expect(Array.isArray(detectAlerts(state))).toBe(true);
  });
});

describe('AlertEngine — boat-full alert', () => {
  it('detects boat at full capacity', () => {
    const state = createInitialWorldState();
    state.boat.passengers = state.boat.maxCapacity;
    const alerts = detectAlerts(state);
    expect(alerts.some((a) => a.type === 'boat-full')).toBe(true);
  });

  it('does not alert when boat has free seats', () => {
    const state = createInitialWorldState();
    state.boat.passengers = 0;
    const alerts = detectAlerts(state);
    expect(alerts.some((a) => a.type === 'boat-full')).toBe(false);
  });
});

describe('AlertEngine — time-low alert', () => {
  it('detects time < 15s as warning', () => {
    const state = createInitialWorldState();
    state.timeRemaining = 10;
    const alerts = detectAlerts(state);
    const timeAlert = alerts.find((a) => a.type === 'time-low');
    expect(timeAlert).toBeDefined();
    expect(timeAlert.severity).toBe('warning');
  });

  it('detects time < 5s as critical', () => {
    const state = createInitialWorldState();
    state.timeRemaining = 3;
    const alerts = detectAlerts(state);
    const timeAlert = alerts.find((a) => a.type === 'time-low');
    expect(timeAlert).toBeDefined();
    expect(timeAlert.severity).toBe('critical');
  });

  it('does not alert when time > 15s', () => {
    const state = createInitialWorldState();
    state.timeRemaining = 60;
    const alerts = detectAlerts(state);
    expect(alerts.some((a) => a.type === 'time-low')).toBe(false);
  });
});

describe('AlertEngine — route-cut alert', () => {
  it('detects blocked cell in boat path', () => {
    const state = createInitialWorldState();
    state.boat.path = [{ x: 1, y: 10 }, { x: 2, y: 10 }];
    state.grid[10][1].passable = false;
    const alerts = detectAlerts(state);
    const routeAlert = alerts.find((a) => a.type === 'route-cut');
    expect(routeAlert).toBeDefined();
    expect(routeAlert.data.blockedAt).toEqual({ x: 1, y: 10 });
  });

  it('does not alert when route is valid', () => {
    const state = createInitialWorldState();
    state.boat.path = [{ x: 1, y: 10 }];
    state.grid[10][1].passable = true;
    const alerts = detectAlerts(state);
    expect(alerts.some((a) => a.type === 'route-cut')).toBe(false);
  });
});

describe('AlertEngine — survivor alerts', () => {
  it('does not alert for rescued survivors', () => {
    const state = createInitialWorldState();
    for (const g of state.survivors) {
      g.rescued = true;
      g.remaining = 0;
    }
    const alerts = detectAlerts(state);
    expect(alerts.some((a) => a.type === 'critical-survivor')).toBe(false);
    expect(alerts.some((a) => a.type === 'survivor-stranded')).toBe(false);
  });

  it('detects stranded survivor when unreachable', () => {
    const state = createInitialWorldState();
    const target = state.survivors[0];
    // Isolate the survivor cell: block everything except itself, block itself too
    for (let y = 0; y < state.gridSize; y += 1) {
      for (let x = 0; x < state.gridSize; x += 1) {
        state.grid[y][x].passable = false;
      }
    }
    state.grid[target.y][target.x].passable = false;

    const alerts = detectAlerts(state);
    expect(alerts.some((a) => a.type === 'survivor-stranded')).toBe(true);
  });
});

describe('AlertEngine — severity ordering', () => {
  it('sorts alerts critical > warning > info', () => {
    const state = createInitialWorldState();
    state.boat.passengers = state.boat.maxCapacity; // warning
    state.timeRemaining = 3;                         // critical

    const alerts = detectAlerts(state);
    const order = { critical: 0, warning: 1, info: 2 };
    for (let i = 1; i < alerts.length; i += 1) {
      expect(order[alerts[i - 1].severity]).toBeLessThanOrEqual(order[alerts[i].severity]);
    }
  });
});

describe('AlertEngine — determinism and immutability', () => {
  it('never mutates worldState', () => {
    const state = createInitialWorldState();
    const before = JSON.stringify(state);
    detectAlerts(state);
    expect(JSON.stringify(state)).toBe(before);
  });

  it('is deterministic', () => {
    const s1 = createInitialWorldState();
    const s2 = createInitialWorldState();
    expect(detectAlerts(s1)).toEqual(detectAlerts(s2));
  });
});