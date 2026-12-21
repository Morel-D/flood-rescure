import { URGENCY_LEVELS } from '../shared/constants.js';
import { isInBounds } from '../shared/WorldState.js';
import { findPath } from './Pathfinding.js';
import { predictFloodRisk, getRiskLevel } from '../simulation/FloodRiskPredictor.js';

/**
 * Survivor Priority Engine (Developer 2 — AI & Simulation).
 *
 * Contract with RescuePlanner (internal) and GameScene (via RescuePlanner):
 *   rankSurvivorGroups(worldState)
 *     -> Array<{ id: string, priorityScore: number, reason: string }>
 *        sorted by priorityScore DESC.
 *
 * Design decisions (validated with Developer 1):
 *   Q1: weights = urgency 30 / floodRisk 30 / interventionTime 20 / groupSize 10 / access 10.
 *   Q2: urgency score mapping: medium→30, high→70, critical→100.
 *   Q3: returns Array<{id, priorityScore, reason}> (stub JSDoc contract).
 *   Q4: unreachable groups are EXCLUDED from the ranking.
 *   Q5: sizeScore = min(100, (remaining / maxCapacity) * 100).
 *
 * This module NEVER mutates `worldState`.
 */

/** Weights (sum = 100) — Q1. */
export const PRIORITY_WEIGHTS = Object.freeze({
  urgency: 30,
  floodRisk: 30,
  interventionTime: 20,
  groupSize: 10,
  accessibility: 10
});

/** Urgency label → 0..100 score (Q2). */
const URGENCY_SCORES = Object.freeze({
  [URGENCY_LEVELS.MEDIUM]: 30,
  [URGENCY_LEVELS.HIGH]: 70,
  [URGENCY_LEVELS.CRITICAL]: 100
});

/** Max path length used to normalize intervention-time score. */
const MAX_PATH_LENGTH = 24; // 12x12 grid → worst-case ~22 steps

/**
 * Maps an urgency label to a 0..100 score.
 * @param {string} urgency
 * @returns {number}
 */
function urgencyToScore(urgency) {
  return URGENCY_SCORES[urgency] ?? 30;
}

/**
 * Computes a "distance score": shorter path → higher score.
 * @param {number|null} pathLength  null if unreachable
 * @returns {number} 0..100
 */
function timeToScore(pathLength) {
  if (pathLength === null) return 0;
  const clamped = Math.max(0, Math.min(MAX_PATH_LENGTH, pathLength));
  return Math.round((1 - clamped / MAX_PATH_LENGTH) * 100);
}

/**
 * Computes a group-size score from the boat's remaining capacity (Q5).
 * @param {number} remaining
 * @param {number} maxCapacity
 * @returns {number} 0..100
 */
function sizeToScore(remaining, maxCapacity) {
  if (!maxCapacity || maxCapacity <= 0) return 0;
  const ratio = Math.max(0, Math.min(1, remaining / maxCapacity));
  return Math.round(ratio * 100);
}

/**
 * Accessibility score: high if the cell is NOT predicted to become inaccessible.
 * Uses FloodRiskPredictor at horizon 60s.
 * @param {number} predictedRisk
 * @param {boolean} predictedInaccessibility
 * @returns {number} 0..100
 */
function accessibilityToScore(predictedRisk, predictedInaccessibility) {
  if (predictedInaccessibility) return 0;
  // Higher risk → lower accessibility score
  return Math.round(Math.max(0, 100 - predictedRisk));
}

/**
 * Builds a human-readable reason string from the weighted breakdown.
 * @param {string} urgency
 * @param {number} riskScore
 * @param {number} pathLength
 * @returns {string}
 */
function buildReason(urgency, riskScore, pathLength) {
  const parts = [];
  if (urgency === URGENCY_LEVELS.CRITICAL) parts.push('Critical urgency');
  else if (urgency === URGENCY_LEVELS.HIGH) parts.push('High urgency');
  if (riskScore >= 75) parts.push('critical flood risk');
  else if (riskScore >= 50) parts.push('high flood risk');
  if (pathLength !== null && pathLength <= 6) parts.push('short route');
  else if (pathLength !== null && pathLength >= 15) parts.push('long route');
  return parts.length > 0 ? parts.join(' · ') : 'Standard priority';
}

/**
 * Ranks all non-rescued survivor groups by weighted priority score.
 *
 * @param {import('../shared/WorldState.js').WorldState} worldState
 * @returns {Array<{ id: string, priorityScore: number, reason: string }>}
 */
export function rankSurvivorGroups(worldState) {
  if (!worldState || !Array.isArray(worldState.survivors)) return [];
  if (!Array.isArray(worldState.grid)) return [];

  const gridSize = worldState.gridSize ?? worldState.grid.length ?? 0;
  const boat = worldState.boat || { x: 0, y: 0, maxCapacity: 1 };
  const maxCapacity = boat.maxCapacity || 1;

  // Pre-compute risk predictions at horizon 60s (once per call)
  const predictions = predictFloodRisk(worldState, 60);
  /** @type {Map<string, {predictedRisk:number, predictedInaccessibility:boolean}>} */
  const predByKey = new Map();
  for (const p of predictions) {
    predByKey.set(`${p.x},${p.y}`, {
      predictedRisk: p.predictedRisk,
      predictedInaccessibility: p.predictedInaccessibility
    });
  }

  /** @type {Array<{id:string, priorityScore:number, reason:string}>} */
  const ranked = [];

  for (const group of worldState.survivors) {
    if (!group || group.rescued) continue;
    if (typeof group.remaining !== 'number' || group.remaining <= 0) continue;
    if (!isInBounds(group.x, group.y, gridSize)) continue;

    // Compute path length via A* (Q4: exclude unreachable)
    const path = findPath(
      worldState,
      { x: boat.x, y: boat.y },
      { x: group.x, y: group.y }
    );
    if (path === null) continue; // Q4=b: exclude unreachable groups

    const pathLength = path.length;

    // Component scores
    const urgencyScore = urgencyToScore(group.urgency);
    const pred = predByKey.get(`${group.x},${group.y}`) ?? {
      predictedRisk: 0,
      predictedInaccessibility: false
    };
    const riskScore = Math.round(pred.predictedRisk);
    const timeScore = timeToScore(pathLength);
    const sizeScore = sizeToScore(group.remaining, maxCapacity);
    const accessScore = accessibilityToScore(
      pred.predictedRisk,
      pred.predictedInaccessibility
    );

    const priorityScore = Math.round(
      (urgencyScore * PRIORITY_WEIGHTS.urgency +
        riskScore * PRIORITY_WEIGHTS.floodRisk +
        timeScore * PRIORITY_WEIGHTS.interventionTime +
        sizeScore * PRIORITY_WEIGHTS.groupSize +
        accessScore * PRIORITY_WEIGHTS.accessibility) /
        100
    );

    const reason = buildReason(group.urgency, riskScore, pathLength);

    ranked.push({
      id: group.id,
      priorityScore,
      reason
    });
  }

  ranked.sort((a, b) => b.priorityScore - a.priorityScore);
  return ranked;
}