/**
 * Emergency Alert Engine (Developer 2 — AI & Simulation).
 *
 * Detects dangerous situations and generates structured alerts:
 *   - 'critical-survivor'   : survivor in critical flood risk
 *   - 'route-cut'           : current route blocked
 *   - 'time-low'            : remaining time below threshold
 *   - 'boat-full'           : boat at capacity
 *   - 'survivor-stranded'   : survivor unreachable
 *
 * Alerts are returned as an array — Developer 1 decides how to display them.
 *
 * Usage:
 *   const alerts = detectAlerts(worldState);
 */

import { findPath } from './Pathfinding.js';
import { predictFloodRisk } from '../simulation/FloodRiskPredictor.js';

/**
 * @param {import('../shared/WorldState.js').WorldState} worldState
 * @returns {Array<{
 *   severity: 'info'|'warning'|'critical',
 *   type: string,
 *   message: string,
 *   data: object
 * }>}
 */
export function detectAlerts(worldState) {
  if (!worldState || !Array.isArray(worldState.survivors)) return [];

  const alerts = [];
  const gridSize = worldState.gridSize ?? worldState.grid.length ?? 0;
  const boat = worldState.boat || { x: 0, y: 0, passengers: 0, maxCapacity: 1 };

  // --- 1. Critical survivors -----------------------------------------
  const predictions = predictFloodRisk(worldState, 60);
  const predMap = new Map();
  for (const p of predictions) predMap.set(`${p.x},${p.y}`, p);

  for (const group of worldState.survivors) {
    if (group.rescued || group.remaining <= 0) continue;
    const pred = predMap.get(`${group.x},${group.y}`);
    if (pred && pred.riskLevel === 'CRITICAL') {
      alerts.push({
        severity: 'critical',
        type: 'critical-survivor',
        message: `${group.label || group.id} is in critical flood risk`,
        data: { survivorId: group.id, predictedRisk: pred.predictedRisk }
      });
    }
  }

  // --- 2. Route cut ---------------------------------------------------
  if (boat.path && boat.path.length > 0) {
    const blockedStep = boat.path.find((p) => {
      const c = worldState.grid[p.y]?.[p.x];
      return !c || !c.passable;
    });
    if (blockedStep) {
      alerts.push({
        severity: 'warning',
        type: 'route-cut',
        message: `Route blocked at (${blockedStep.x},${blockedStep.y})`,
        data: { blockedAt: blockedStep }
      });
    }
  }

  // --- 3. Time low ----------------------------------------------------
  if (typeof worldState.timeRemaining === 'number' && worldState.timeRemaining < 15) {
    alerts.push({
      severity: worldState.timeRemaining < 5 ? 'critical' : 'warning',
      type: 'time-low',
      message: `Only ${Math.round(worldState.timeRemaining)}s remaining`,
      data: { timeRemaining: worldState.timeRemaining }
    });
  }

  // --- 4. Boat full ---------------------------------------------------
  const freeSeats = (boat.maxCapacity || 1) - (boat.passengers || 0);
  if (freeSeats <= 0) {
    alerts.push({
      severity: 'warning',
      type: 'boat-full',
      message: 'Boat is full — return to dock to drop off survivors',
      data: { passengers: boat.passengers, maxCapacity: boat.maxCapacity }
    });
  }

  // --- 5. Stranded survivors -----------------------------------------
  for (const group of worldState.survivors) {
    if (group.rescued || group.remaining <= 0) continue;
    const path = findPath(worldState, { x: boat.x, y: boat.y }, { x: group.x, y: group.y });
    if (path === null) {
      alerts.push({
        severity: 'critical',
        type: 'survivor-stranded',
        message: `${group.label || group.id} is currently unreachable`,
        data: { survivorId: group.id }
      });
    }
  }

  // Sort: critical first, then warning, then info
  const order = { critical: 0, warning: 1, info: 2 };
  alerts.sort((a, b) => order[a.severity] - order[b.severity]);

  return alerts;
}