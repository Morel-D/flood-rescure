import { describe, it, expect } from 'vitest';
import {
  predictFloodRisk,
  predictFloodRiskAllHorizons,
  getRiskLevel,
  RISK_THRESHOLDS,
  DEFAULT_HORIZONS
} from '../src/simulation/FloodRiskPredictor.js';
import { TILE_TYPES } from '../src/shared/constants.js';

function makeWorld({ floodLevel = 50, floodDepth = 50 } = {}) {
  const size = 3;
  const grid = [];
  for (let y = 0; y < size; y += 1) {
    const row = [];
    for (let x = 0; x < size; x += 1) {
      let type = TILE_TYPES.WATER;
      if (x === 2 && y === 0) type = TILE_TYPES.ROAD;
      if (x === 2 && y === 2) type = TILE_TYPES.HOUSE;
      const isStatic = type === TILE_TYPES.HOUSE || type === TILE_TYPES.BLOCKED;
      row.push({
        x, y, type,
        floodDepth: isStatic ? 0 : floodDepth,
        riskLevel: 0,
        passable: type === TILE_TYPES.WATER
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
    floodLevel,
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

describe('getRiskLevel — thresholds', () => {
  it('maps scores to correct levels', () => {
    expect(getRiskLevel(0)).toBe('LOW');
    expect(getRiskLevel(24)).toBe('LOW');
    expect(getRiskLevel(25)).toBe('MODERATE');
    expect(getRiskLevel(49)).toBe('MODERATE');
    expect(getRiskLevel(50)).toBe('HIGH');
    expect(getRiskLevel(74)).toBe('HIGH');
    expect(getRiskLevel(75)).toBe('CRITICAL');
    expect(getRiskLevel(100)).toBe('CRITICAL');
  });

  it('clamps out-of-range values', () => {
    expect(getRiskLevel(-10)).toBe('LOW');
    expect(getRiskLevel(150)).toBe('CRITICAL');
  });

  it('handles invalid input gracefully', () => {
    expect(getRiskLevel(NaN)).toBe('LOW');
    expect(getRiskLevel(undefined)).toBe('LOW');
  });
});

describe('predictFloodRisk — default horizons', () => {
  it('DEFAULT_HORIZONS is [30, 60, 120]', () => {
    expect(DEFAULT_HORIZONS).toEqual([30, 60, 120]);
  });

  it('returns one entry per cell', () => {
    const world = makeWorld();
    const out = predictFloodRisk(world, 60);
    expect(out).toHaveLength(9);
  });

  it('returns [] for invalid world', () => {
    expect(predictFloodRisk(null, 60)).toEqual([]);
    expect(predictFloodRisk({}, 60)).toEqual([]);
  });
});

describe('predictFloodRisk — Q2 linear formula', () => {
  it('currentRisk matches depth/100*100', () => {
    const world = makeWorld({ floodDepth: 50 });
    const out = predictFloodRisk(world, 60);
    const water = out.find((c) => c.type === TILE_TYPES.WATER);
    expect(water.currentRisk).toBe(50);
  });

  it('predictedRisk at horizon 60 with rate 0.5 → +30 depth', () => {
    const world = makeWorld({ floodDepth: 50 });
    const out = predictFloodRisk(world, 60);
    const water = out.find((c) => c.type === TILE_TYPES.WATER);
    // 50 + 0.5 * 60 = 80
    expect(water.predictedRisk).toBeCloseTo(80, 1);
    expect(water.riskLevel).toBe('CRITICAL');
  });

  it('predictedRisk caps at 100', () => {
    const world = makeWorld({ floodDepth: 95 });
    const out = predictFloodRisk(world, 120);
    const water = out.find((c) => c.type === TILE_TYPES.WATER);
    expect(water.predictedRisk).toBe(100);
  });

  it('house/blocked stay at risk 0 forever', () => {
    const world = makeWorld({ floodDepth: 50 });
    const out = predictFloodRisk(world, 120);
    const house = out.find((c) => c.type === TILE_TYPES.HOUSE);
    expect(house.currentRisk).toBe(0);
    expect(house.predictedRisk).toBe(0);
    expect(house.riskLevel).toBe('LOW');
  });
});

describe('predictFloodRisk — estimatedTimeToCritical', () => {
  it('returns null for static cells (house/blocked)', () => {
    const world = makeWorld({ floodDepth: 50 });
    const out = predictFloodRisk(world, 60);
    const house = out.find((c) => c.type === TILE_TYPES.HOUSE);
    expect(house.estimatedTimeToCritical).toBeNull();
  });

  it('returns null when already critical', () => {
    const world = makeWorld({ floodDepth: 80 });
    const out = predictFloodRisk(world, 60);
    const water = out.find((c) => c.type === TILE_TYPES.WATER);
    expect(water.estimatedTimeToCritical).toBeNull();
  });

  it('returns positive seconds when not yet critical', () => {
    const world = makeWorld({ floodDepth: 50 });
    const out = predictFloodRisk(world, 60);
    const water = out.find((c) => c.type === TILE_TYPES.WATER);
    // criticalDepth = 75 → delta = 25 → 25 / 0.5 = 50s
    expect(water.estimatedTimeToCritical).toBeCloseTo(50, 1);
  });
});

describe('predictFloodRisk — immutability and determinism', () => {
  it('never mutates worldState', () => {
    const world = makeWorld();
    const before = JSON.stringify(world);
    predictFloodRisk(world, 60);
    expect(JSON.stringify(world)).toBe(before);
  });

  it('is deterministic', () => {
    const w1 = makeWorld();
    const w2 = makeWorld();
    expect(predictFloodRisk(w1, 60)).toEqual(predictFloodRisk(w2, 60));
  });
});

describe('predictFloodRiskAllHorizons', () => {
  it('returns predictions for all 3 horizons', () => {
    const world = makeWorld();
    const all = predictFloodRiskAllHorizons(world);
    expect(Object.keys(all).map(Number)).toEqual([30, 60, 120]);
    for (const h of [30, 60, 120]) {
      expect(all[h]).toHaveLength(9);
    }
  });
});