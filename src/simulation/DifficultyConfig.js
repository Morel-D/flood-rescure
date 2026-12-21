/**
 * Difficulty configuration (Developer 2 — AI & Simulation).
 *
 * 5 levels (1..5) controlling:
 *   - floodRatePerSecond : water rise speed
 *   - riskThresholds    : RISK_THRESHOLDS overrides
 *   - aiWeights         : PRIORITY_WEIGHTS overrides
 *   - horizonMultiplier : prediction horizon scaling
 *
 * Usage:
 *   const cfg = getDifficultyConfig(3);
 *   const rate = cfg.floodRatePerSecond;
 */

export const DIFFICULTY_LEVELS = {
  1: {
    label: 'Very Easy',
    floodRatePerSecond: 0.25,
    riskThresholds: { LOW: 24, MODERATE: 49, HIGH: 74 },
    aiWeights: { urgency: 25, floodRisk: 25, interventionTime: 25, groupSize: 15, accessibility: 10 },
    horizonMultiplier: 1.0
  },
  2: {
    label: 'Easy',
    floodRatePerSecond: 0.35,
    riskThresholds: { LOW: 24, MODERATE: 49, HIGH: 74 },
    aiWeights: { urgency: 28, floodRisk: 28, interventionTime: 22, groupSize: 12, accessibility: 10 },
    horizonMultiplier: 1.0
  },
  3: {
    label: 'Normal',
    floodRatePerSecond: 0.5,
    riskThresholds: { LOW: 24, MODERATE: 49, HIGH: 74 },
    aiWeights: { urgency: 30, floodRisk: 30, interventionTime: 20, groupSize: 10, accessibility: 10 },
    horizonMultiplier: 1.0
  },
  4: {
    label: 'Hard',
    floodRatePerSecond: 0.7,
    riskThresholds: { LOW: 20, MODERATE: 45, HIGH: 70 },
    aiWeights: { urgency: 30, floodRisk: 35, interventionTime: 15, groupSize: 10, accessibility: 10 },
    horizonMultiplier: 1.2
  },
  5: {
    label: 'Extreme',
    floodRatePerSecond: 1.0,
    riskThresholds: { LOW: 18, MODERATE: 42, HIGH: 68 },
    aiWeights: { urgency: 30, floodRisk: 40, interventionTime: 12, groupSize: 8, accessibility: 10 },
    horizonMultiplier: 1.5
  }
};

/**
 * Returns the config for a given difficulty level (clamped 1..5).
 * @param {number} level
 */
export function getDifficultyConfig(level) {
  // Handle non-numeric / missing input → default to 3 (Normal)
  if (typeof level !== 'number' || Number.isNaN(level)) {
    return DIFFICULTY_LEVELS[3];
  }
  // 0 is a valid number → clamp to 1, not to default
  const clamped = Math.max(1, Math.min(5, Math.round(level)));
  return DIFFICULTY_LEVELS[clamped];
}

/**
 * Returns all levels for a UI selector.
 */
export function listDifficultyLevels() {
  return Object.entries(DIFFICULTY_LEVELS).map(([k, v]) => ({
    level: Number(k),
    label: v.label
  }));
}