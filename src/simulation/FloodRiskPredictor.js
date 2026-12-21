import {
  GAME_CONFIG,
  TILE_TYPES
} from '../shared/constants.js';
import { isInBounds } from '../shared/WorldState.js';

/**
 * Flood Risk Predictor module (Developer 2 — AI & Simulation).
 *
 * INTERNAL MODULE: consumed by PriorityEngine and RescuePlanner only.
 * Not called by GameScene (Q3=a). No stub exists in GameScene.
 *
 * Contract:
 *   predictFloodRisk(worldState, horizonSeconds)
 *     -> Array<{
 *          x, y,
 *          type,
 *          currentRisk,          // 0..100
 *          predictedRisk,        // 0..100
 *          riskLevel,            // 'LOW'|'MODERATE'|'HIGH'|'CRITICAL'
 *          predictedInaccessibility, // boolean
 *          estimatedTimeToCritical   // seconds | null
 *        }>
 *   getRiskLevel(score) -> 'LOW'|'MODERATE'|'HIGH'|'CRITICAL'
 *
 * Design decisions (validated with Developer 1):
 *   Q1: default horizons = [30, 60, 120] seconds (configurable per call).
 *   Q2: linear formula:
 *         projectedDepth = min(MAX_FLOOD_LEVEL, depth + rate * horizon)
 *         predictedRisk  = min(100, projectedDepth / MAX * 100)
 *   Q4: returns a flat array (one entry per cell).
 *
 * This module NEVER mutates `worldState`.
 * All predictions are MODEL ESTIMATES, not hydrological forecasts.
 */

/** Flood growth rate per second — MUST stay in sync with FloodSimulator.js. */
const FLOOD_RATE_PER_SECOND = 0.5;

/** Risk thresholds (0..100) — centralized here for easy tuning. */
export const RISK_THRESHOLDS = {
  LOW: 24,
  MODERATE: 49,
  HIGH: 74
  // > 74 -> CRITICAL
};

/** Default prediction horizons in seconds (Q1). */
export const DEFAULT_HORIZONS = [30, 60, 120];

/** Max flood depth value (mirrors GAME_CONFIG.MAX_FLOOD_LEVEL). */
const MAX_DEPTH = GAME_CONFIG.MAX_FLOOD_LEVEL;

/**
 * Maps a 0..100 risk score to a risk level label.
 * @param {number} score
 * @returns {'LOW'|'MODERATE'|'HIGH'|'CRITICAL'}
 */
export function getRiskLevel(score) {
  if (typeof score !== 'number' || !Number.isFinite(score)) return 'LOW';
  const clamped = Math.max(0, Math.min(100, score));
  if (clamped <= RISK_THRESHOLDS.LOW) return 'LOW';
  if (clamped <= RISK_THRESHOLDS.MODERATE) return 'MODERATE';
  if (clamped <= RISK_THRESHOLDS.HIGH) return 'HIGH';
  return 'CRITICAL';
}

/**
 * Projects the flood depth of a cell `horizonSeconds` from now (Q2).
 * @param {number} currentDepth
 * @param {number} horizonSeconds
 * @returns {number}
 */
function projectDepth(currentDepth, horizonSeconds) {
  const projected = currentDepth + FLOOD_RATE_PER_SECOND * horizonSeconds;
  return Math.max(0, Math.min(MAX_DEPTH, projected));
}

/**
 * Computes a 0..100 risk score from a depth value.
 * @param {number} depth
 * @returns {number}
 */
function depthToRisk(depth) {
  return Math.max(0, Math.min(100, (depth / MAX_DEPTH) * 100));
}

/**
 * Estimates how many seconds remain before the cell hits CRITICAL risk
 * (score > RISK_THRESHOLDS.HIGH = 74).
 * Returns null if:
 *   - already critical, OR
 *   - the cell's depth never grows (house/blocked), OR
 *   - the cell cannot reach critical at current rate before MAX_DEPTH.
 * @param {number} currentDepth
 * @returns {number|null}
 */
function estimateTimeToCritical(currentDepth) {
  const criticalDepth = ((RISK_THRESHOLDS.HIGH + 1) / 100) * MAX_DEPTH;
  if (currentDepth >= criticalDepth) return null; // already critical
  const delta = criticalDepth - currentDepth;
  if (delta <= 0) return null;
  const seconds = delta / FLOOD_RATE_PER_SECOND;
  if (!Number.isFinite(seconds) || seconds <= 0) return null;
  return Math.round(seconds * 100) / 100;
}

/**
 * Predicts flood risk for every cell at a given time horizon.
 *
 * @param {import('../shared/WorldState.js').WorldState} worldState
 * @param {number} [horizonSeconds=60]
 * @returns {Array<{
 *   x: number,
 *   y: number,
 *   type: string,
 *   currentRisk: number,
 *   predictedRisk: number,
 *   riskLevel: 'LOW'|'MODERATE'|'HIGH'|'CRITICAL',
 *   predictedInaccessibility: boolean,
 *   estimatedTimeToCritical: number|null
 * }>}
 */
export function predictFloodRisk(worldState, horizonSeconds = 60) {
  if (!worldState || !Array.isArray(worldState.grid)) return [];
  const gridSize = worldState.gridSize ?? worldState.grid.length ?? 0;
  if (!Number.isFinite(horizonSeconds) || horizonSeconds < 0) horizonSeconds = 0;

  /** @type {Array<...>} */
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

      // Cells that never flood (house/blocked) keep depth 0 forever
      const isStatic =
        cell.type === TILE_TYPES.HOUSE || cell.type === TILE_TYPES.BLOCKED;

      const projected = isStatic
        ? 0
        : projectDepth(currentDepth, horizonSeconds);
      const predictedRisk = depthToRisk(projected);

      // Predicted inaccessibility: if cell was passable and predicted risk ≥ CRITICAL
      // OR if a ROAD cell would still be below the passable threshold at horizon.
      const wasPassable = Boolean(cell.passable);
      let predictedInaccessibility = false;
      if (wasPassable && predictedRisk >= RISK_THRESHOLDS.HIGH + 1) {
        // water/dock stay passable per Q2 of FloodSimulator — only road can close
        if (cell.type === TILE_TYPES.ROAD) predictedInaccessibility = true;
      }
      // ROAD cells are passable only when depth >= 20 (FloodSimulator Q2)
      if (cell.type === TILE_TYPES.ROAD) {
        const ROAD_PASSABLE_DEPTH = 20;
        if (projected >= ROAD_PASSABLE_DEPTH && !wasPassable) {
          predictedInaccessibility = false; // will BECOME passable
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
          : estimateTimeToCritical(currentDepth)
      });
    }
  }

  return results;
}

/**
 * Convenience wrapper: returns predictions for all DEFAULT_HORIZONS.
 * @param {import('../shared/WorldState.js').WorldState} worldState
 * @returns {Object<number, Array<...>>}  e.g. { 30: [...], 60: [...], 120: [...] }
 */
export function predictFloodRiskAllHorizons(worldState) {
  const out = {};
  for (const h of DEFAULT_HORIZONS) {
    out[h] = predictFloodRisk(worldState, h);
  }
  return out;
}