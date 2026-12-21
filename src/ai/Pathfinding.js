import { isCellPassable, isInBounds } from '../shared/WorldState.js';

/**
 * A* Pathfinding module (Developer 2 — AI & Simulation).
 *
 * Contract with GameScene (Developer 1):
 *   findPath(worldState, start, goal) -> Array<{x, y}> | null
 *   - Returned path EXCLUDES `start` and INCLUDES `goal`
 *     (matches GameSystems.computeBasicClickPath fallback behavior).
 *   - Returns `null` when no path exists or inputs are invalid.
 *   - Returns `[]` when start === goal.
 *   - NEVER mutates `worldState` (caller may pass a clone, but we stay pure).
 *
 * Algorithm:
 *   A* with Manhattan heuristic and 4-directional movement (up/down/left/right).
 *   f(n) = g(n) + h(n), cost per step = 1, heuristic = |dx| + |dy| (admissible).
 */

const DIRECTIONS = [
  { dx: 0, dy: -1 }, // up
  { dx: 1, dy: 0 },  // right
  { dx: 0, dy: 1 },  // down
  { dx: -1, dy: 0 }  // left
];

const keyOf = (x, y) => `${x},${y}`;

const heuristic = (a, b) => Math.abs(a.x - b.x) + Math.abs(a.y - b.y);

/**
 * Validates a coordinate object against the world grid bounds.
 * @param {unknown} p
 * @param {number} gridSize
 * @returns {boolean}
 */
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
 * Finds the shortest path from `start` to `goal` on the world grid using A*.
 *
 * @param {import('../shared/WorldState.js').WorldState} worldState - Read-only snapshot
 * @param {{ x: number, y: number }} start - Starting cell (boat position)
 * @param {{ x: number, y: number }} goal  - Target cell
 * @returns {Array<{ x: number, y: number }> | null}
 */
export function findPath(worldState, start, goal) {
  // --- Input validation -------------------------------------------------
  if (!worldState || !Array.isArray(worldState.grid)) return null;
  const gridSize = worldState.gridSize ?? worldState.grid.length;
  if (!isValidCoord(start, gridSize) || !isValidCoord(goal, gridSize)) return null;

  // Trivial case: already at goal
  if (start.x === goal.x && start.y === goal.y) return [];

  // Start must be passable (boat is there) and goal must be passable
  if (!isCellPassable(worldState, start.x, start.y)) return null;
  if (!isCellPassable(worldState, goal.x, goal.y)) return null;

  // --- A* search --------------------------------------------------------
  const startKey = keyOf(start.x, start.y);
  const goalKey = keyOf(goal.x, goal.y);

  /** @type {Map<string, number>} gScore: best known cost from start */
  const gScore = new Map([[startKey, 0]]);

  /** @type {Map<string, {x:number,y:number}>} cameFrom: parent pointers */
  const cameFrom = new Map();

  /** @type {Set<string>} closed set (already expanded) */
  const closed = new Set();

  /** @type {Array<{x:number,y:number, f:number}>} open list (simple array; grid is 12x12) */
  const open = [{ x: start.x, y: start.y, f: heuristic(start, goal) }];

  while (open.length > 0) {
    // Pick the node with lowest f (tiny grid → linear scan is fine)
    let bestIdx = 0;
    for (let i = 1; i < open.length; i += 1) {
      if (open[i].f < open[bestIdx].f) bestIdx = i;
    }
    const current = open.splice(bestIdx, 1)[0];
    const currentKey = keyOf(current.x, current.y);

    // Goal reached → reconstruct path
    if (currentKey === goalKey) {
      const path = [];
      let cursor = { x: current.x, y: current.y };
      while (keyOf(cursor.x, cursor.y) !== startKey) {
        path.push({ x: cursor.x, y: cursor.y });
        cursor = cameFrom.get(keyOf(cursor.x, cursor.y));
        if (!cursor) return null; // defensive (should never happen)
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

      const tentativeG = currentG + 1;
      const knownG = gScore.get(neighborKey);

      if (knownG === undefined || tentativeG < knownG) {
        gScore.set(neighborKey, tentativeG);
        cameFrom.set(neighborKey, { x: current.x, y: current.y });
        const f = tentativeG + heuristic({ x: nx, y: ny }, goal);

        // Update existing open entry if present, else push
        const existing = open.find((n) => n.x === nx && n.y === ny);
        if (existing) {
          existing.f = f;
        } else {
          open.push({ x: nx, y: ny, f });
        }
      }
    }
  }

  // Open list exhausted → no path
  return null;
}