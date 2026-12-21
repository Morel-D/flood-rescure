import {
  GAME_CONFIG,
  TILE_TYPES
} from '../shared/constants.js';
import { isInBounds } from '../shared/WorldState.js';
import { getDifficultyConfig } from './DifficultyConfig.js';

/**
 * Flood Risk Predictor module (Developer 2 — AI & Simulation).
 *
 * Difficulty-aware: uses `getDifficultyConfig(worldState.difficultyLevel).floodRatePerSecond`
 * to project flood depth. Falls back to level 3 if difficultyLevel is undefined.
 *
 * INTERNAL MODULE: consumed by PriorityEngine and RescuePlanner only.
 * Not called by GameScene. No stub exists in GameScene.
 *
 * Contract:
 *   predictFloodRisk(worldState, horizonSeconds) -> Array<Prediction>
 *   getRiskLevel(score) -> 'LOW'|'MODERATE'|'HIGH'|'CRITICAL'
 *
 * This module NEVER mutates `worldState`.
 */

export const RISK_THRESHOLDS = {
  LOW: 24,
  MODERATE: 49,
  HIGH: 74
};

export const DEFAULT_HORIZONS = [30, 60, 120];

const MAX_DEPTH = GAME_CONFIG.MAX_FLOOD_LEVEL;

export function getRiskLevel(score) {
  if (typeof score !== 'number' || !Number.isFinite(score)) return 'LOW';
  const clamped = Math.max(0, Math.min(100, score));
  if (clamped <= RISK_THRESHOLDS.LOW) return 'LOW';
  if (clamped <= RISK_THRESHOLDS.MODERATE) return 'MODERATE';
  if (clamped <= RISK_THRESHOLDS.HIGH) return 'HIGH';
  return 'CRITICAL';
}

/**
 * Gets the flood rate for the current difficulty level.
 * @param {import('../shared/WorldState.js').WorldState} worldState
 * @returns {number}
 */
function getFloodRate(worldState) {
  const level = typeof worldState.difficultyLevel === 'number'
    ? worldState.difficultyLevel
    : 3;
  return getDifficultyConfig(level).floodRatePerSecond;
}

function projectDepth(currentDepth, horizonSeconds, ratePerSecond) {
  const projected = currentDepth + ratePerSecond * horizonSeconds;
  return Math.max(0, Math.min(MAX_DEPTH, projected));
}

function depthToRisk(depth) {
  return Math.max(0, Math.min(100, (depth / MAX_DEPTH) * 100));
}

function estimateTimeToCritical(currentDepth, ratePerSecond) {
  const criticalDepth = ((RISK_THRESHOLDS.HIGH + 1) / 100) * MAX_DEPTH;
  if (currentDepth >= criticalDepth) return null;
  const delta = criticalDepth - currentDepth;
  if (delta <= 0) return null;
  if (ratePerSecond <= 0) return null;
  const seconds = delta / ratePerSecond;
  if (!Number.isFinite(seconds) || seconds <= 0) return null;
  return Math.round(seconds * 100) / 100;
}

/**
 * Predicts flood risk for every cell at a given time horizon.
 *
 * @param {import('../shared/WorldState.js').WorldState} worldState
 * @param {number} [horizonSeconds=60]
 */
export function predictFloodRisk(worldState, horizonSeconds = 60) {
  if (!worldState || !Array.isArray(worldState.grid)) return [];
  const gridSize = worldState.gridSize ?? worldState.grid.length ?? 0;
  if (!Number.isFinite(horizonSeconds) || horizonSeconds < 0) horizonSeconds = 0;

  const rate = getFloodRate(worldState);
  const results = [];

  for (let y = 0; y < gridSize; y += 1) {
    const row = worldState.grid[y];
    if (!Array.isArray(row)) continue;
    for (let x = 0; x < gridSize; x += 1) {
      if (!isInBounds(x, y, gridSize)) continue;
      const cell = row[x];
      if (!cell) continue;

      const currentDepth = typeof cell.floodDepth === 'number' ? cell.floodDepth : 0;
      const currentRisk = depthToRisk(currentDepth);

      const isStatic =
        cell.type === TILE_TYPES.HOUSE || cell.type === TILE_TYPES.BLOCKED;

      const projected = isStatic
        ? 0
        : projectDepth(currentDepth, horizonSeconds, rate);
      const predictedRisk = depthToRisk(projected);

      const wasPassable = Boolean(cell.passable);
      let predictedInaccessibility = false;
      if (wasPassable && predictedRisk >= RISK_THRESHOLDS.HIGH + 1) {
        if (cell.type === TILE_TYPES.ROAD) predictedInaccessibility = true;
      }
      if (cell.type === TILE_TYPES.ROAD) {
        const ROAD_PASSABLE_DEPTH = 20;
        if (projected >= ROAD_PASSABLE_DEPTH && !wasPassable) {
          predictedInaccessibility = false;
        }
      }

      results.push({
        x,
        y,
        type: cell.type,
        currentRisk: Math.round(currentRisk * 100) / 100,
        predictedRisk: Math.round(predictedRisk * 100) / 100,
        riskLevel: getRiskLevel(predictedRisk),
        predictedInaccessibility,
        estimatedTimeToCritical: isStatic
          ? null
          : estimateTimeToCritical(currentDepth, rate)
      });
    }
  }

  return results;
}

export function predictFloodRiskAllHorizons(worldState) {
  const out = {};
  for (const h of DEFAULT_HORIZONS) {
    out[h] = predictFloodRisk(worldState, h);
  }
  return out;
}