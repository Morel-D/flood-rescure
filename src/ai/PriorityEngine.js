import { URGENCY_LEVELS } from '../shared/constants.js';
import { isInBounds } from '../shared/WorldState.js';
import { findPath } from './Pathfinding.js';
import { predictFloodRisk, getRiskLevel } from '../simulation/FloodRiskPredictor.js';
import { getDifficultyConfig } from '../simulation/DifficultyConfig.js';

/**
 * Survivor Priority Engine (Developer 2 — AI & Simulation).
 *
 * Difficulty-aware: uses `getDifficultyConfig(worldState.difficultyLevel).aiWeights`
 * for the weighted scoring. Falls back to level 3 if difficultyLevel is undefined.
 *
 * Contract with RescuePlanner (internal) and GameScene (via RescuePlanner):
 *   rankSurvivorGroups(worldState)
 *     -> Array<{ id: string, priorityScore: number, reason: string }>
 *        sorted by priorityScore DESC.
 *
 * Design decisions:
 *   Q1: weights from difficulty config (sum = 100).
 *   Q2: urgency mapping: medium→30, high→70, critical→100.
 *   Q3: returns Array<{id, priorityScore, reason}>.
 *   Q4: unreachable groups are EXCLUDED.
 *   Q5: sizeScore = min(100, (remaining / maxCapacity) * 100).
 *
 * This module NEVER mutates `worldState`.
 */

export const PRIORITY_WEIGHTS = Object.freeze({
  urgency: 30,
  floodRisk: 30,
  interventionTime: 20,
  groupSize: 10,
  accessibility: 10
});

const URGENCY_SCORES = Object.freeze({
  [URGENCY_LEVELS.MEDIUM]: 30,
  [URGENCY_LEVELS.HIGH]: 70,
  [URGENCY_LEVELS.CRITICAL]: 100
});

const MAX_PATH_LENGTH = 24;

function urgencyToScore(urgency) {
  return URGENCY_SCORES[urgency] ?? 30;
}

function timeToScore(pathLength) {
  if (pathLength === null) return 0;
  const clamped = Math.max(0, Math.min(MAX_PATH_LENGTH, pathLength));
  return Math.round((1 - clamped / MAX_PATH_LENGTH) * 100);
}

function sizeToScore(remaining, maxCapacity) {
  if (!maxCapacity || maxCapacity <= 0) return 0;
  const ratio = Math.max(0, Math.min(1, remaining / maxCapacity));
  return Math.round(ratio * 100);
}

function accessibilityToScore(predictedRisk, predictedInaccessibility) {
  if (predictedInaccessibility) return 0;
  return Math.round(Math.max(0, 100 - predictedRisk));
}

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
 * Uses difficulty-aware weights.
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

  // --- Difficulty-aware weights ---
  const level = typeof worldState.difficultyLevel === 'number'
    ? worldState.difficultyLevel
    : 3;
  const W = getDifficultyConfig(level).aiWeights;

  // --- Risk predictions at horizon 60s ---
  const predictions = predictFloodRisk(worldState, 60);
  const predByKey = new Map();
  for (const p of predictions) {
    predByKey.set(`${p.x},${p.y}`, {
      predictedRisk: p.predictedRisk,
      predictedInaccessibility: p.predictedInaccessibility
    });
  }

  const ranked = [];

  for (const group of worldState.survivors) {
    if (!group || group.rescued) continue;
    if (typeof group.remaining !== 'number' || group.remaining <= 0) continue;
    if (!isInBounds(group.x, group.y, gridSize)) continue;

    const path = findPath(
      worldState,
      { x: boat.x, y: boat.y },
      { x: group.x, y: group.y }
    );
    if (path === null) continue;

    const pathLength = path.length;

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
      (urgencyScore * W.urgency +
        riskScore * W.floodRisk +
        timeScore * W.interventionTime +
        sizeScore * W.groupSize +
        accessScore * W.accessibility) /
        100
    );

    ranked.push({
      id: group.id,
      priorityScore,
      reason: buildReason(group.urgency, riskScore, pathLength)
    });
  }

  ranked.sort((a, b) => b.priorityScore - a.priorityScore);
  return ranked;
}