import {
  GAME_CONFIG,
  GRID_SIZE,
  TILE_TYPES
} from '../shared/constants.js';
import { isInBounds } from '../shared/WorldState.js';
import { getDifficultyConfig } from './DifficultyConfig.js';

/**
 * Flood Simulator module (Developer 2 — AI & Simulation).
 *
 * Contract with GameScene / GameSystems (Developer 1):
 *   updateFloodSimulation(worldState, deltaMs)
 *     -> { floodLevel, cellUpdates, survivorRiskUpdates } | null
 *
 * - The returned object is a set of PATCHES to be applied by
 *   GameSystems.applyFloodUpdate(state, update).
 * - This module NEVER mutates `worldState`.
 * - Returns `null` when there is nothing to do (deltaMs <= 0 or invalid input).
 *
 * Design decisions (validated with Developer 1):
 *   Q1: floodLevel grows linearly, rate depends on `worldState.difficultyLevel`
 *       (1..5, default 3 -> 0.5 units/second), capped at MAX_FLOOD_LEVEL.
 *   Q2: water/dock are always passable; road is passable only when floodDepth >= 20;
 *       house/blocked are never passable.
 *   Q3: per-cell floodDepth:
 *         water/dock -> floodLevel
 *         road       -> floodLevel / 2
 *         house/blocked -> 0
 *   Q4: survivor floodRisk = min(1, cell.floodDepth / 100) based on their own cell.
 *   Q5: FloodRiskPredictor is NOT used here (used by PriorityEngine & RescuePlanner).
 */

/** Minimum floodDepth for a ROAD cell to become passable (Q2). */
const ROAD_PASSABLE_DEPTH = 20;

/** Default flood growth rate per second when no difficulty is set (level 3). */
const DEFAULT_FLOOD_RATE_PER_SECOND = 0.5;

/**
 * Computes the flood growth rate from the world state's difficulty level.
 * @param {import('../shared/WorldState.js').WorldState} worldState
 * @returns {number}
 */
function getFloodRatePerSecond(worldState) {
  const level = worldState && typeof worldState.difficultyLevel === 'number'
    ? worldState.difficultyLevel
    : 3;
  const cfg = getDifficultyConfig(level);
  return cfg && typeof cfg.floodRatePerSecond === 'number'
    ? cfg.floodRatePerSecond
    : DEFAULT_FLOOD_RATE_PER_SECOND;
}

/**
 * Computes the target per-cell floodDepth for a given cell type and global level.
 * @param {string} type
 * @param {number} floodLevel
 * @returns {number}
 */
function computeCellFloodDepth(type, floodLevel) {
  switch (type) {
    case TILE_TYPES.WATER:
    case TILE_TYPES.DOCK:
      return floodLevel;
    case TILE_TYPES.ROAD:
      return floodLevel / 2;
    case TILE_TYPES.HOUSE:
    case TILE_TYPES.BLOCKED:
    default:
      return 0;
  }
}

/**
 * Computes passability for a cell given its type and floodDepth (Q2).
 * @param {string} type
 * @param {number} floodDepth
 * @returns {boolean}
 */
function computePassable(type, floodDepth) {
  switch (type) {
    case TILE_TYPES.WATER:
    case TILE_TYPES.DOCK:
      return true;
    case TILE_TYPES.ROAD:
      return floodDepth >= ROAD_PASSABLE_DEPTH;
    case TILE_TYPES.HOUSE:
    case TILE_TYPES.BLOCKED:
    default:
      return false;
  }
}

/**
 * Advances the flood simulation by `deltaMs` milliseconds.
 *
 * @param {import('../shared/WorldState.js').WorldState} worldState
 * @param {number} deltaMs - Elapsed milliseconds since the last tick.
 * @returns {{
 *   floodLevel: number,
 *   cellUpdates: Array<{ x: number, y: number, floodDepth: number, passable: boolean }>,
 *   survivorRiskUpdates: Array<{ id: string, floodRisk: number }>
 * } | null}
 */
export function updateFloodSimulation(worldState, deltaMs) {
  // --- Input validation ------------------------------------------------
  if (!worldState || !Array.isArray(worldState.grid)) return null;
  if (typeof deltaMs !== 'number' || !Number.isFinite(deltaMs) || deltaMs <= 0) {
    return null;
  }

  // --- Global flood level progression (Q1, difficulty-aware) ---------
  const currentLevel = typeof worldState.floodLevel === 'number' ? worldState.floodLevel : 0;
  const ratePerSecond = getFloodRatePerSecond(worldState);
  const deltaLevel = ratePerSecond * (deltaMs / 1000);
  const nextLevel = Math.min(GAME_CONFIG.MAX_FLOOD_LEVEL, currentLevel + deltaLevel);

  // If we're already at max and nothing can change, avoid useless patches
  if (nextLevel === currentLevel && currentLevel >= GAME_CONFIG.MAX_FLOOD_LEVEL) {
    return {
      floodLevel: nextLevel,
      cellUpdates: [],
      survivorRiskUpdates: []
    };
  }

  // --- Per-cell updates (Q2 + Q3) -------------------------------------
  const gridSize = worldState.gridSize ?? worldState.grid.length ?? GRID_SIZE;
  /** @type {Array<{ x:number, y:number, floodDepth:number, passable:boolean }>} */
  const cellUpdates = [];

  for (let y = 0; y < gridSize; y += 1) {
    const row = worldState.grid[y];
    if (!Array.isArray(row)) continue;
    for (let x = 0; x < gridSize; x += 1) {
      const cell = row[x];
      if (!cell) continue;
      if (!isInBounds(x, y, gridSize)) continue;

      const nextDepth = computeCellFloodDepth(cell.type, nextLevel);
      const nextPassable = computePassable(cell.type, nextDepth);

      const depthChanged = cell.floodDepth !== nextDepth;
      const passableChanged = cell.passable !== nextPassable;

      if (depthChanged || passableChanged) {
        cellUpdates.push({
          x,
          y,
          floodDepth: nextDepth,
          passable: nextPassable
        });
      }
    }
  }

  // --- Survivor risk updates (Q4) -------------------------------------
  /** @type {Array<{ id: string, floodRisk: number }>} */
  const survivorRiskUpdates = [];
  if (Array.isArray(worldState.survivors)) {
    for (const group of worldState.survivors) {
      if (!group || group.rescued) continue;
      if (typeof group.x !== 'number' || typeof group.y !== 'number') continue;
      if (!isInBounds(group.x, group.y, gridSize)) continue;

      const cell = worldState.grid[group.y][group.x];
      if (!cell) continue;

      const depth = computeCellFloodDepth(cell.type, nextLevel);
      const nextRisk = Math.max(0, Math.min(1, depth / 100));

      if (group.floodRisk !== nextRisk) {
        survivorRiskUpdates.push({ id: group.id, floodRisk: nextRisk });
      }
    }
  }

  return {
    floodLevel: nextLevel,
    cellUpdates,
    survivorRiskUpdates
  };
}