/**
 * Flood Event Manager (Developer 2 — AI & Simulation).
 *
 * Generates periodic flood events that affect a circular area:
 *   - 'surge'    : sudden floodDepth bump in a radius
 *   - 'debris'   : blocks a cell temporarily
 *   - 'drain'    : slightly reduces floodDepth in a radius
 *
 * Deterministic: uses a seeded PRNG so tests are reproducible.
 *
 * Usage:
 *   const events = generateFloodEvents(worldState, elapsedSeconds, seed);
 *   const affected = computeAffectedArea(center, radius, worldState);
 */

/** Simple seeded PRNG (mulberry32) — deterministic. */
function makeRng(seed) {
  let a = seed >>> 0;
  return function rng() {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Computes all cells within `radius` (Manhattan) of `center`.
 * @param {{x:number,y:number}} center
 * @param {number} radius
 * @param {import('../shared/WorldState.js').WorldState} worldState
 * @returns {Array<{x:number,y:number}>}
 */
export function computeAffectedArea(center, radius, worldState) {
  const gridSize = worldState.gridSize ?? worldState.grid.length ?? 0;
  const cells = [];
  for (let dy = -radius; dy <= radius; dy += 1) {
    for (let dx = -radius; dx <= radius; dx += 1) {
      if (Math.abs(dx) + Math.abs(dy) > radius) continue;
      const x = center.x + dx;
      const y = center.y + dy;
      if (x < 0 || y < 0 || x >= gridSize || y >= gridSize) continue;
      cells.push({ x, y });
    }
  }
  return cells;
}

/**
 * Generates events at deterministic intervals.
 * @param {import('../shared/WorldState.js').WorldState} worldState
 * @param {number} elapsedSeconds
 * @param {number} [seed=42]
 * @returns {Array<{
 *   type: 'surge'|'debris'|'drain',
 *   center: {x:number,y:number},
 *   radius: number,
 *   magnitude: number,
 *   affectedCells: Array<{x:number,y:number}>,
 *   description: string
 * }>}
 */
export function generateFloodEvents(worldState, elapsedSeconds, seed = 42) {
  if (!worldState || !Array.isArray(worldState.grid)) return [];
  const gridSize = worldState.gridSize ?? worldState.grid.length ?? 0;
  if (gridSize === 0) return [];

  const rng = makeRng(seed);
  const events = [];

  // One event every 20 seconds, capped at 5 events
  const interval = 20;
  const maxEvents = 5;
  const count = Math.min(maxEvents, Math.floor(elapsedSeconds / interval));

  for (let i = 0; i < count; i += 1) {
    const roll = rng();
    const cx = Math.floor(rng() * gridSize);
    const cy = Math.floor(rng() * gridSize);
    const radius = 1 + Math.floor(rng() * 2); // 1..2

    let type = 'surge';
    if (roll < 0.2) type = 'drain';
    else if (roll < 0.4) type = 'debris';

    const magnitude = type === 'surge' ? 8 + Math.floor(rng() * 10)
      : type === 'drain' ? 5 + Math.floor(rng() * 5)
      : 0;

    const affectedCells = computeAffectedArea({ x: cx, y: cy }, radius, worldState);
    const description =
      type === 'surge' ? `Flood surge at (${cx},${cy}) +${magnitude} depth` :
      type === 'drain' ? `Drain at (${cx},${cy}) -${magnitude} depth` :
      `Debris at (${cx},${cy}) blocking ${affectedCells.length} cells`;

    events.push({ type, center: { x: cx, y: cy }, radius, magnitude, affectedCells, description });
  }

  return events;
}

/**
 * Applies an event to a patch list (does not mutate worldState).
 * @param {object} event
 * @param {import('../shared/WorldState.js').WorldState} worldState
 * @returns {Array<{x:number,y:number,floodDepth?:number,passable?:boolean}>}
 */
export function applyEventToPatches(event, worldState) {
  const patches = [];
  for (const cell of event.affectedCells) {
    const current = worldState.grid[cell.y][cell.x];
    if (!current) continue;

    if (event.type === 'surge') {
      const nextDepth = Math.min(100, (current.floodDepth || 0) + event.magnitude);
      patches.push({ x: cell.x, y: cell.y, floodDepth: nextDepth });
    } else if (event.type === 'drain') {
      const nextDepth = Math.max(0, (current.floodDepth || 0) - event.magnitude);
      patches.push({ x: cell.x, y: cell.y, floodDepth: nextDepth });
    } else if (event.type === 'debris') {
      patches.push({ x: cell.x, y: cell.y, passable: false });
    }
  }
  return patches;
}