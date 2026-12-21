import { GAME_CONFIG, URGENCY_LEVELS } from '../shared/constants.js';
import { isInBounds } from '../shared/WorldState.js';
import { findPath } from './Pathfinding.js';
import { rankSurvivorGroups } from './PriorityEngine.js';
import { predictFloodRisk } from '../simulation/FloodRiskPredictor.js';
import { getDifficultyConfig } from '../simulation/DifficultyConfig.js';

/**
 * Rescue Planner — AI Recommendation Engine (Developer 2 — AI & Simulation).
 *
 * Difficulty-aware:
 *   - priority scores come from PriorityEngine (which uses difficulty weights)
 *   - flood risk predictions use difficulty flood rate
 *   - prediction horizon is scaled by horizonMultiplier
 *
 * Contract with GameScene / GameSystems:
 *   getRescueRecommendation(worldState) -> Recommendation | null
 *
 * This module NEVER mutates `worldState`.
 */

function estimateTravelTime(route) {
  const stepSeconds = GAME_CONFIG.BOAT_MOVE_DURATION_MS / 1000;
  return Math.round(route.length * stepSeconds * 100) / 100;
}

function buildRiskWarnings(route, predMap) {
  const warnings = [];
  const seen = new Set();

  for (const p of route) {
    const pred = predMap.get(`${p.x},${p.y}`);
    if (!pred) continue;

    if (pred.predictedInaccessibility) {
      const msg = `Route may become inaccessible at (${p.x},${p.y})`;
      if (!seen.has(msg)) {
        warnings.push(msg);
        seen.add(msg);
      }
    } else if (pred.riskLevel === 'CRITICAL') {
      const msg = `Route crosses critical-risk zone at (${p.x},${p.y})`;
      if (!seen.has(msg)) {
        warnings.push(msg);
        seen.add(msg);
      }
    } else if (pred.riskLevel === 'HIGH') {
      const msg = `Route crosses high-risk zone at (${p.x},${p.y})`;
      if (!seen.has(msg)) {
        warnings.push(msg);
        seen.add(msg);
      }
    }
  }

  return warnings;
}

function buildReason(group, priorityScore, travelTime, timeRemaining, freeSeats) {
  const parts = [];

  if (group.urgency === URGENCY_LEVELS.CRITICAL) parts.push('Critical urgency');
  else if (group.urgency === URGENCY_LEVELS.HIGH) parts.push('High urgency');

  if (priorityScore >= 75 || priorityScore >= 50) {
    parts.push(`priority score ${priorityScore}/100`);
  }

  if (travelTime > 0 && timeRemaining > travelTime) {
    const margin = Math.round(timeRemaining - travelTime);
    parts.push(`feasible in ${travelTime.toFixed(1)}s (${margin}s margin)`);
  }

  if (group.remaining <= freeSeats) {
    parts.push(`fits in boat (${freeSeats} free seat${freeSeats > 1 ? 's' : ''})`);
  } else {
    parts.push(`partial pickup (${freeSeats}/${group.remaining} seats)`);
  }

  return parts.length > 0 ? parts.join(' · ') : 'Recommended target';
}

export function getRescueRecommendation(worldState) {
  if (!worldState || !Array.isArray(worldState.survivors)) return null;
  if (!Array.isArray(worldState.grid)) return null;
  if (!worldState.boat) return null;

  const gridSize = worldState.gridSize ?? worldState.grid.length ?? 0;
  const boat = worldState.boat;
  const maxCapacity = boat.maxCapacity || 1;
  const freeSeats = maxCapacity - (boat.passengers || 0);

  if (freeSeats <= 0) return null;

  const ranked = rankSurvivorGroups(worldState);
  if (ranked.length === 0) return null;

  // --- Difficulty-aware horizon ---
  const level = typeof worldState.difficultyLevel === 'number'
    ? worldState.difficultyLevel
    : 3;
  const horizonMult = getDifficultyConfig(level).horizonMultiplier || 1.0;
  const horizon = Math.max(10, 60 / horizonMult);

  const predictions = predictFloodRisk(worldState, horizon);
  const predMap = new Map();
  for (const p of predictions) {
    predMap.set(`${p.x},${p.y}`, {
      predictedRisk: p.predictedRisk,
      riskLevel: p.riskLevel,
      predictedInaccessibility: p.predictedInaccessibility
    });
  }

  const timeRemaining = typeof worldState.timeRemaining === 'number'
    ? worldState.timeRemaining
    : 0;

  const feasible = [];

  for (const entry of ranked) {
    const group = worldState.survivors.find((s) => s.id === entry.id);
    if (!group || group.rescued) continue;
    if (typeof group.remaining !== 'number' || group.remaining <= 0) continue;
    if (!isInBounds(group.x, group.y, gridSize)) continue;

    const route = findPath(
      worldState,
      { x: boat.x, y: boat.y },
      { x: group.x, y: group.y }
    );
    if (route === null) continue;

    const travelTime = estimateTravelTime(route);
    if (timeRemaining < travelTime) continue;

    feasible.push({ entry, group, route, travelTime });
  }

  if (feasible.length === 0) return null;

  feasible.sort((a, b) => {
    if (b.entry.priorityScore !== a.entry.priorityScore) {
      return b.entry.priorityScore - a.entry.priorityScore;
    }
    return a.travelTime - b.travelTime;
  });

  const best = feasible[0];

  return {
    targetId: best.group.id,
    targetLabel: best.group.label ?? best.group.id,
    targetCoords: { x: best.group.x, y: best.group.y },
    route: best.route.map((p) => ({ x: p.x, y: p.y })),
    priorityScore: best.entry.priorityScore,
    reason: buildReason(
      best.group,
      best.entry.priorityScore,
      best.travelTime,
      timeRemaining,
      freeSeats
    ),
    riskWarnings: buildRiskWarnings(best.route, predMap)
  };
}