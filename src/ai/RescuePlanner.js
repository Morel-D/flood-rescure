import { GAME_CONFIG, URGENCY_LEVELS } from '../shared/constants.js';
import { isInBounds } from '../shared/WorldState.js';
import { findPath } from './Pathfinding.js';
import { rankSurvivorGroups } from './PriorityEngine.js';
import { predictFloodRisk, getRiskLevel, RISK_THRESHOLDS } from '../simulation/FloodRiskPredictor.js';

/**
 * Rescue Planner — AI Recommendation Engine (Developer 2 — AI & Simulation).
 *
 * Contract with GameScene / GameSystems (Developer 1):
 *   getRescueRecommendation(worldState)
 *     -> {
 *          targetId: string,
 *          targetLabel: string,
 *          targetCoords: { x, y },
 *          route: Array<{ x, y }>,
 *          priorityScore: number,
 *          reason: string,
 *          riskWarnings: Array<string>
 *        } | null
 *
 * Design decisions (validated with Developer 1):
 *   Q1: single exported function `getRescueRecommendation`.
 *   Q2: tie-break on equal priorityScore -> shortest route.
 *   Q3: riskWarnings = array of human-readable strings from FloodRiskPredictor.
 *   Q4: feasibility requires path !== null AND boat has free seats
 *       AND remaining time >= estimated travel time.
 *   Q5: travel time = route.length * (BOAT_MOVE_DURATION_MS / 1000) seconds.
 *
 * This module NEVER mutates `worldState`.
 */

/**
 * Estimates travel time in seconds for a route.
 * @param {Array<{x:number,y:number}>} route
 * @returns {number}
 */
function estimateTravelTime(route) {
  const stepSeconds = GAME_CONFIG.BOAT_MOVE_DURATION_MS / 1000;
  return Math.round(route.length * stepSeconds * 100) / 100;
}

/**
 * Builds a list of risk warnings relevant to a route.
 * Checks every cell of the route against FloodRiskPredictor at horizon 60s.
 * @param {Array<{x:number,y:number}>} route
 * @param {Map<string, {predictedRisk:number, riskLevel:string, predictedInaccessibility:boolean}>} predMap
 * @returns {Array<string>}
 */
function buildRiskWarnings(route, predMap) {
  const warnings = [];
  /** @type {Set<string>} */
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

/**
 * Builds a human-readable reason from real computed data.
 * @param {object} group
 * @param {number} priorityScore
 * @param {number} travelTime
 * @param {number} timeRemaining
 * @param {number} freeSeats
 * @returns {string}
 */
function buildReason(group, priorityScore, travelTime, timeRemaining, freeSeats) {
  const parts = [];

  if (group.urgency === URGENCY_LEVELS.CRITICAL) {
    parts.push('Critical urgency');
  } else if (group.urgency === URGENCY_LEVELS.HIGH) {
    parts.push('High urgency');
  }

  if (priorityScore >= 75) parts.push(`priority score ${priorityScore}/100`);
  else if (priorityScore >= 50) parts.push(`priority score ${priorityScore}/100`);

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

/**
 * Computes the best rescue recommendation for the current world state.
 *
 * @param {import('../shared/WorldState.js').WorldState} worldState
 * @returns {{
 *   targetId: string,
 *   targetLabel: string,
 *   targetCoords: { x: number, y: number },
 *   route: Array<{ x: number, y: number }>,
 *   priorityScore: number,
 *   reason: string,
 *   riskWarnings: Array<string>
 * } | null}
 */
export function getRescueRecommendation(worldState) {
  // --- Input validation ------------------------------------------------
  if (!worldState || !Array.isArray(worldState.survivors)) return null;
  if (!Array.isArray(worldState.grid)) return null;
  if (!worldState.boat) return null;

  const gridSize = worldState.gridSize ?? worldState.grid.length ?? 0;
  const boat = worldState.boat;
  const maxCapacity = boat.maxCapacity || 1;
  const freeSeats = maxCapacity - (boat.passengers || 0);

  // Q4: boat must have at least 1 free seat
  if (freeSeats <= 0) return null;

  // --- Step 1: get priority ranking (already sorted DESC) -------------
  const ranked = rankSurvivorGroups(worldState);
  if (ranked.length === 0) return null;

  // --- Step 2: precompute risk predictions at 60s horizon -------------
  const predictions = predictFloodRisk(worldState, 60);
  /** @type {Map<string, {predictedRisk:number, riskLevel:string, predictedInaccessibility:boolean}>} */
  const predMap = new Map();
  for (const p of predictions) {
    predMap.set(`${p.x},${p.y}`, {
      predictedRisk: p.predictedRisk,
      riskLevel: p.riskLevel,
      predictedInaccessibility: p.predictedInaccessibility
    });
  }

  // --- Step 3: iterate candidates, apply feasibility & tie-break ------
  const timeRemaining = typeof worldState.timeRemaining === 'number'
    ? worldState.timeRemaining
    : 0;

  /** @type {Array<{ entry: {id:string, priorityScore:number, reason:string}, group: object, route: Array<{x:number,y:number}>, travelTime: number }>} */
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

    // Q4: path must exist
    if (route === null) continue;

    const travelTime = estimateTravelTime(route);

    // Q4: remaining time must cover the trip
    if (timeRemaining < travelTime) continue;

    feasible.push({ entry, group, route, travelTime });
  }

  if (feasible.length === 0) return null;

  // --- Step 4: select best (Q2 tie-break: shortest route) -------------
  // Primary sort: priorityScore DESC. Secondary: travelTime ASC.
  feasible.sort((a, b) => {
    if (b.entry.priorityScore !== a.entry.priorityScore) {
      return b.entry.priorityScore - a.entry.priorityScore;
    }
    return a.travelTime - b.travelTime;
  });

  const best = feasible[0];

  // --- Step 5: build warnings and reason ------------------------------
  const riskWarnings = buildRiskWarnings(best.route, predMap);
  const reason = buildReason(
    best.group,
    best.entry.priorityScore,
    best.travelTime,
    timeRemaining,
    freeSeats
  );

  return {
    targetId: best.group.id,
    targetLabel: best.group.label ?? best.group.id,
    targetCoords: { x: best.group.x, y: best.group.y },
    route: best.route.map((p) => ({ x: p.x, y: p.y })),
    priorityScore: best.entry.priorityScore,
    reason,
    riskWarnings
  };
}