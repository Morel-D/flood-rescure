/**
 * Route Monitor (Developer 2 — AI & Simulation).
 *
 * Detects whether the current boat path is still valid, and if not,
 * recalculates it using A*.
 *
 * Usage:
 *   const result = monitorAndRecalculateRoute(worldState);
 *   if (result.changed) { ... use result.route ... }
 */

import { findPath } from './Pathfinding.js';

/**
 * Checks whether every cell in `route` is currently passable.
 * @param {Array<{x:number,y:number}>} route
 * @param {import('../shared/WorldState.js').WorldState} worldState
 * @returns {{valid: boolean, blockedAt: {x:number,y:number}|null}}
 */
export function isRouteStillValid(route, worldState) {
  if (!Array.isArray(route)) return { valid: false, blockedAt: null };
  const gridSize = worldState.gridSize ?? worldState.grid.length ?? 0;

  for (const step of route) {
    if (step.x < 0 || step.y < 0 || step.x >= gridSize || step.y >= gridSize) {
      return { valid: false, blockedAt: step };
    }
    const cell = worldState.grid[step.y][step.x];
    if (!cell || !cell.passable) {
      return { valid: false, blockedAt: { x: step.x, y: step.y } };
    }
  }
  return { valid: true, blockedAt: null };
}

/**
 * Recomputes the boat path to its current target.
 *
 * @param {import('../shared/WorldState.js').WorldState} worldState
 * @returns {{
 *   changed: boolean,
 *   route: Array<{x:number,y:number}>|null,
 *   reason: string,
 *   blockedAt: {x:number,y:number}|null
 * }}
 */
export function monitorAndRecalculateRoute(worldState) {
  if (!worldState || !worldState.boat) {
    return { changed: false, route: null, reason: 'Invalid state', blockedAt: null };
  }
  const boat = worldState.boat;
  const currentRoute = boat.path || [];
  const target = boat.target;

  if (!target) {
    return { changed: false, route: currentRoute, reason: 'No target', blockedAt: null };
  }

  // 1. Is the current route still valid?
  const check = isRouteStillValid(currentRoute, worldState);
  if (check.valid) {
    return { changed: false, route: currentRoute, reason: 'Route still valid', blockedAt: null };
  }

  // 2. Route is blocked → recalculate with A*
  const newRoute = findPath(
    worldState,
    { x: boat.x, y: boat.y },
    { x: target.x, y: target.y }
  );

  if (newRoute === null) {
    return {
      changed: true,
      route: null,
      reason: `Route blocked at (${check.blockedAt?.x},${check.blockedAt?.y}) and no alternative`,
      blockedAt: check.blockedAt
    };
  }

  return {
    changed: true,
    route: newRoute,
    reason: `Route recalculated after blockage at (${check.blockedAt?.x},${check.blockedAt?.y})`,
    blockedAt: check.blockedAt
  };
}