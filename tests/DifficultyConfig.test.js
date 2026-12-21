import { describe, it, expect } from 'vitest';
import {
  getDifficultyConfig,
  listDifficultyLevels,
  DIFFICULTY_LEVELS
} from '../src/simulation/DifficultyConfig.js';

describe('DifficultyConfig — levels', () => {
  it('exposes 5 levels (1..5)', () => {
    expect(Object.keys(DIFFICULTY_LEVELS)).toHaveLength(5);
    expect(listDifficultyLevels()).toHaveLength(5);
  });

  it('clamps invalid levels to 1..5', () => {
    expect(getDifficultyConfig(0).label).toBe('Very Easy');
    expect(getDifficultyConfig(-10).label).toBe('Very Easy');
    expect(getDifficultyConfig(6).label).toBe('Extreme');
    expect(getDifficultyConfig(99).label).toBe('Extreme');
  });

  it('defaults to level 3 (Normal) for undefined / NaN', () => {
    expect(getDifficultyConfig(undefined).label).toBe('Normal');
    expect(getDifficultyConfig(NaN).label).toBe('Normal');
  });

  it('flood rate strictly increases with difficulty', () => {
    const rates = [1, 2, 3, 4, 5].map((l) => getDifficultyConfig(l).floodRatePerSecond);
    for (let i = 1; i < rates.length; i += 1) {
      expect(rates[i]).toBeGreaterThan(rates[i - 1]);
    }
  });

  it('each level exposes required fields', () => {
    for (const l of [1, 2, 3, 4, 5]) {
      const cfg = getDifficultyConfig(l);
      expect(typeof cfg.floodRatePerSecond).toBe('number');
      expect(cfg.riskThresholds).toBeTruthy();
      expect(cfg.aiWeights).toBeTruthy();
      expect(typeof cfg.horizonMultiplier).toBe('number');
    }
  });

  it('AI weights sum to 100 for every level', () => {
    for (const l of [1, 2, 3, 4, 5]) {
      const w = getDifficultyConfig(l).aiWeights;
      const sum = w.urgency + w.floodRisk + w.interventionTime + w.groupSize + w.accessibility;
      expect(sum).toBe(100);
    }
  });

  it('listDifficultyLevels returns label + level', () => {
    const list = listDifficultyLevels();
    expect(list[0]).toEqual({ level: 1, label: 'Very Easy' });
    expect(list[4]).toEqual({ level: 5, label: 'Extreme' });
  });
});