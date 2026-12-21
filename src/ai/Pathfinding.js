import { isCellPassable, isInBounds } from '../shared/WorldState.js';

/**
 * A* Pathfinding with weighted cost (Developer 2 — AI & Simulation).
 *
 * Difficulty-aware pathfinding: the cost of entering a cell is
 *   1 + (floodDepth / 100) * RISK_PENALTY
 * so the AI prefers safer, drier routes when possible.
 *
 * Heuristic: Manhattan distance (admissible because real cost >= 1).
 *
 * Contract with GameScene (Developer 1):
 *   findPath(worldState, start, goal) -> Array<{x, y}> | null
 *   - Returned path EXCLUDES `start` and INCLUDES `goal`
 *   - Returns `null` when no path exists or inputs are invalid
 *   - Returns `[]` when start === goal
 *   - NEVER mutates `worldState`
 */

const DIRECTIONS = [
  { dx: 0, dy: -1 },
  { dx: 1, dy: 0 },
  { dx: 0, dy: 1 },
  { dx: -1, dy: 0 }
];

const keyOf = (x, y) => `${x},${y}`;
const heuristic = (a, b) => Math.abs(a.x - b.x) + Math.abs(a.y - b.y);

/**
 * Penalty factor for flooded cells. 0 = ignore flood, 1 = strong avoidance.
 */
const RISK_PENALTY = 0.5;

function isValidCoord(p, gridSize) {
  return (
    p !== null &&
    typeof p === 'object' &&
    Number.isInteger(p.x) &&
    Number.isInteger(p.y) &&
    isInBounds(p.x, p.y, gridSize)
  );
}

/**
 * Computes the cost of entering a cell.
 * @param {object} cell
 * @returns {number}
 */
function entryCost(cell) {
  const depth = typeof cell.floodDepth === 'number' ? cell.floodDepth : 0;
  return 1 + (depth / 100) * RISK_PENALTY;
}

/**
 * Finds the shortest path from `start` to `goal` on the world grid using A*.
 *
 * @param {import('../shared/WorldState.js').WorldState} worldState
 * @param {{ x: number, y: number }} start
 * @param {{ x: number, y: number }} goal
 * @returns {Array<{ x: number, y: number }> | null}
 */
export function findPath(worldState, start, goal) {
  if (!worldState || !Array.isArray(worldState.grid)) return null;
  const gridSize = worldState.gridSize ?? worldState.grid.length;
  if (!isValidCoord(start, gridSize) || !isValidCoord(goal, gridSize)) return null;

  if (start.x === goal.x && start.y === goal.y) return [];

  if (!isCellPassable(worldState, start.x, start.y)) return null;
  if (!isCellPassable(worldState, goal.x, goal.y)) return null;

  const startKey = keyOf(start.x, start.y);
  const goalKey = keyOf(goal.x, goal.y);

  const gScore = new Map([[startKey, 0]]);
  const cameFrom = new Map();
  const closed = new Set();
  const open = [{ x: start.x, y: start.y, f: heuristic(start, goal) }];

  while (open.length > 0) {
    let bestIdx = 0;
    for (let i = 1; i < open.length; i += 1) {
      if (open[i].f < open[bestIdx].f) bestIdx = i;
    }
    const current = open.splice(bestIdx, 1)[0];
    const currentKey = keyOf(current.x, current.y);

    if (currentKey === goalKey) {
      const path = [];
      let cursor = { x: current.x, y: current.y };
      while (keyOf(cursor.x, cursor.y) !== startKey) {
        path.push({ x: cursor.x, y: cursor.y });
        cursor = cameFrom.get(keyOf(cursor.x, cursor.y));
        if (!cursor) return null;
      }
      path.reverse();
      return path;
    }

    closed.add(currentKey);
    const currentG = gScore.get(currentKey) ?? Infinity;

    for (const dir of DIRECTIONS) {
      const nx = current.x + dir.dx;
      const ny = current.y + dir.dy;
      if (!isInBounds(nx, ny, gridSize)) continue;
      if (!isCellPassable(worldState, nx, ny)) continue;

      const neighborKey = keyOf(nx, ny);
      if (closed.has(neighborKey)) continue;

      const neighborCell = worldState.grid[ny][nx];
      const stepCost = entryCost(neighborCell);
      const tentativeG = currentG + stepCost;
      const knownG = gScore.get(neighborKey);

      if (knownG === undefined || tentativeG < knownG) {
        gScore.set(neighborKey, tentativeG);
        cameFrom.set(neighborKey, { x: current.x, y: current.y });
        const f = tentativeG + heuristic({ x: nx, y: ny }, goal);

        const existing = open.find((n) => n.x === nx && n.y === ny);
        if (existing) {
          existing.f = f;
        } else {
          open.push({ x: nx, y: ny, f });
        }
      }
    }
  }

  return null;
}