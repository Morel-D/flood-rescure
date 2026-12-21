import {
  DOCK_COORDS,
  GAME_CONFIG,
  GAME_STATUS,
  getDifficultyConfig,
  GRID_SIZE,
  INITIAL_MAP_TYPES,
  INITIAL_SURVIVORS,
  TILE_TYPES
} from './constants.js';

/**
 * Shared WorldState contract between Developer 1 (Game Engine & UI)
 * and Developer 2 (Flood Simulation & AI Modules).
 */

/**
 * Builds the initial 12x12 grid of cell objects.
 * Each cell exposes floodDepth and riskLevel fields for Dev 2's modules.
 * @returns {Array<Array<GridCell>>}
 *
 * @typedef {Object} GridCell
 * @property {number} x
 * @property {number} y
 * @property {'water'|'road'|'house'|'blocked'|'dock'} type
 * @property {number} floodDepth   // 0..100 (managed/updated by Dev 2 FloodSimulator)
 * @property {number} riskLevel    // 0..1   (predicted by Dev 2 flood-risk logic)
 * @property {boolean} passable    // true if the boat can currently enter this cell
 */
function buildInitialGrid() {
  const grid = [];
  for (let y = 0; y < GRID_SIZE; y += 1) {
    const row = [];
    for (let x = 0; x < GRID_SIZE; x += 1) {
      const type = INITIAL_MAP_TYPES[y][x];
      const isWaterOrDock = type === TILE_TYPES.WATER || type === TILE_TYPES.DOCK;
      row.push({
        x,
        y,
        type,
        floodDepth: isWaterOrDock ? 35 : 0,
        riskLevel: 0,
        passable: isWaterOrDock
      });
    }
    grid.push(row);
  }
  return grid;
}

/**
 * Creates a fresh game WorldState.
 *
 * @typedef {Object} SurvivorGroup
 * @property {string} id
 * @property {string} label
 * @property {number} x
 * @property {number} y
 * @property {number} count        // Original group size
 * @property {number} remaining    // Survivors still waiting at this tile
 * @property {'critical'|'high'|'medium'} urgency
 * @property {boolean} rescued     // True when remaining === 0
 * @property {number} floodRisk    // 0..1 (updated by Dev 2)
 *
 * @typedef {Object} AIRecommendation
 * @property {string} targetId
 * @property {string} [targetLabel]
 * @property {{x: number, y: number}} [targetCoords]
 * @property {Array<{x: number, y: number}>} [route]
 * @property {number} [priorityScore]
 * @property {string} [reason]
 * @property {Array<string>} [riskWarnings]
 *
 * @typedef {Object} EmergencyAlert
 * @property {string} id
 * @property {'critical'|'warning'|'info'} severity
 * @property {string} title
 * @property {string} message
 * @property {number} expiresAt
 *
 * @typedef {Object} FloodEvent
 * @property {string} [id]
 * @property {string} [type]
 * @property {string} [message]
 * @property {Array<{x: number, y: number}>} [affectedCells]
 *
 * @returns {WorldState}
 */
export function createInitialWorldState(difficulty = GAME_CONFIG.DEFAULT_DIFFICULTY) {
  const difficultyConfig = getDifficultyConfig(difficulty);
  const survivorTemplate = Array.isArray(difficultyConfig.survivors)
    ? difficultyConfig.survivors
    : INITIAL_SURVIVORS;

  const survivors = survivorTemplate.map((group) => ({
    ...group,
    remaining: group.count,
    rescued: false,
    floodRisk: 0
  }));

  const totalSurvivors = survivors.reduce((sum, group) => sum + group.count, 0);

  return {
    gridSize: GRID_SIZE,
    grid: buildInitialGrid(),
    dock: { ...DOCK_COORDS },
    difficulty: difficultyConfig.level,
    difficultyLevel: difficultyConfig.level, // Alias read by Dev 2 FloodSimulator & PriorityEngine
    difficultyConfig: {
      level: difficultyConfig.level,
      name: difficultyConfig.name,
      timerSeconds: difficultyConfig.timerSeconds,
      maxBoatCapacity: difficultyConfig.maxBoatCapacity,
      initialFloodLevel: difficultyConfig.initialFloodLevel,
      scoreMultiplier: difficultyConfig.scoreMultiplier
    },
    boat: {
      x: DOCK_COORDS.x,
      y: DOCK_COORDS.y,
      passengers: 0,
      maxCapacity: difficultyConfig.maxBoatCapacity,
      target: null,
      path: [],
      isMoving: false
    },
    survivors,
    floodLevel: difficultyConfig.initialFloodLevel,
    floodEvents: [],
    alerts: [],
    timeRemaining: difficultyConfig.timerSeconds,
    rescuedCount: 0,
    totalSurvivors,
    score: 0,
    rescueScore: 0,
    timeBonus: 0,
    status: GAME_STATUS.READY,
    aiRecommendation: null,
    aiStatus: 'idle', // 'idle' | 'active' | 'accepted' | 'ignored'
    aiRevision: 0,
    aiUpdatedAt: 0,
    lowTimeAlertSent: false,
    stats: {
      tilesTraveled: 0,
      tripsToDock: 0,
      peakFloodLevel: difficultyConfig.initialFloodLevel,
      aiAccepted: 0,
      aiIgnored: 0,
      reroutes: 0,
      alertsTriggered: 0,
      elapsedSeconds: 0
    },
    lastEventMessage: 'Click any blue water cell to move the rescue boat.'
  };
}

/**
 * Returns a deep-enough plain JSON clone of WorldState so Dev 2 modules
 * can inspect the world safely without mutating the live game state.
 */
export function cloneWorldState(state) {
  return {
    gridSize: state.gridSize,
    grid: state.grid.map((row) => row.map((cell) => ({ ...cell }))),
    dock: { ...state.dock },
    difficulty: state.difficulty,
    difficultyLevel: state.difficulty,
    difficultyConfig: { ...state.difficultyConfig },
    boat: {
      ...state.boat,
      target: state.boat.target ? { ...state.boat.target } : null,
      path: state.boat.path.map((p) => ({ ...p }))
    },
    survivors: state.survivors.map((s) => ({ ...s })),
    floodLevel: state.floodLevel,
    floodEvents: Array.isArray(state.floodEvents)
      ? state.floodEvents.map((ev) => ({
          ...ev,
          affectedCells: Array.isArray(ev.affectedCells)
            ? ev.affectedCells.map((c) => ({ ...c }))
            : undefined
        }))
      : [],
    alerts: Array.isArray(state.alerts)
      ? state.alerts.map((a) => ({ ...a }))
      : [],
    timeRemaining: state.timeRemaining,
    rescuedCount: state.rescuedCount,
    totalSurvivors: state.totalSurvivors,
    score: state.score,
    timeBonus: state.timeBonus,
    status: state.status,
    aiRecommendation: state.aiRecommendation
      ? {
          ...state.aiRecommendation,
          targetCoords: state.aiRecommendation.targetCoords
            ? { ...state.aiRecommendation.targetCoords }
            : undefined,
          route: state.aiRecommendation.route
            ? state.aiRecommendation.route.map((p) => ({ ...p }))
            : undefined,
          riskWarnings: state.aiRecommendation.riskWarnings
            ? [...state.aiRecommendation.riskWarnings]
            : undefined
        }
      : null,
    aiStatus: state.aiStatus
  };
}

/**
 * Bounds check helper.
 */
export function isInBounds(x, y, gridSize = GRID_SIZE) {
  return x >= 0 && y >= 0 && x < gridSize && y < gridSize;
}

/**
 * Returns true if the boat can enter grid cell (x, y).
 */
export function isCellPassable(state, x, y) {
  if (!isInBounds(x, y, state.gridSize)) return false;
  const cell = state.grid[y][x];
  return Boolean(cell && cell.passable);
}

/**
 * Returns the unrescued survivor group at (x, y), or null.
 */
export function getSurvivorAt(state, x, y) {
  return (
    state.survivors.find((group) => !group.rescued && group.x === x && group.y === y) ?? null
  );
}

/**
 * Returns true if (x, y) is the Rescue Dock.
 */
export function isDockCell(state, x, y) {
  return state.dock.x === x && state.dock.y === y;
}
