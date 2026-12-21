/**
 * Shared constants used by both Developer 1 (Game & UI)
 * and Developer 2 (Simulation & AI).
 */

export const GRID_SIZE = 12;
export const TILE_SIZE = 48;
export const CANVAS_SIZE = GRID_SIZE * TILE_SIZE; // 576 x 576 logical px

export const TILE_TYPES = {
  WATER: 'water',
  ROAD: 'road',
  HOUSE: 'house',
  BLOCKED: 'blocked',
  DOCK: 'dock'
};

export const URGENCY_LEVELS = {
  CRITICAL: 'critical',
  HIGH: 'high',
  MEDIUM: 'medium'
};

export const GAME_STATUS = {
  READY: 'ready',
  PLAYING: 'playing',
  WON: 'won',
  LOST: 'lost'
};

export const GAME_CONFIG = {
  INITIAL_TIMER_SECONDS: 120,
  MAX_BOAT_CAPACITY: 4,
  MAX_FLOOD_LEVEL: 100,
  BOAT_MOVE_DURATION_MS: 185,
  SCORE_PER_SURVIVOR: 100,
  TIME_BONUS_PER_SECOND: 10,
  SIMULATION_TICK_MS: 1000,
  AI_UPDATE_TICK_MS: 1000
};

export const DOCK_COORDS = { x: 0, y: 10 };

/**
 * 12x12 flooded neighborhood layout.
 * Legend:
 *   W = water (passable)
 *   R = road (dry/shallow at start; Dev 2 FloodSimulator may change floodDepth/passable)
 *   H = house (never passable)
 *   B = blocked/debris (never passable)
 *   D = rescue dock / safe drop-off base (passable)
 */
const MAP_BLUEPRINT = [
  'HHWWWWWRHHWW',
  'HHWRHHWWHHWW',
  'WWWWHHWWWWWW',
  'WHHWWWWHHWHH',
  'WHHWBBWHHWHH',
  'WWWWWWWWWWWW',
  'RRWHHWWWRWWW',
  'HWWHHWHHWWBB',
  'HWWWWWHHWWWW',
  'WWBWHHWWWHHW',
  'DWWWWWWWWWWW',
  'HHWWRRWWHHWW'
];

const CHAR_TO_TILE = {
  W: TILE_TYPES.WATER,
  R: TILE_TYPES.ROAD,
  H: TILE_TYPES.HOUSE,
  B: TILE_TYPES.BLOCKED,
  D: TILE_TYPES.DOCK
};

export const INITIAL_MAP_TYPES = MAP_BLUEPRINT.map((row) =>
  row.split('').map((ch) => CHAR_TO_TILE[ch] ?? TILE_TYPES.WATER)
);

/**
 * Three initial survivor groups placed at distinct accessible water cells.
 * Total = 9 survivors (boat capacity = 4 -> requires strategic trips back to dock).
 */
export const INITIAL_SURVIVORS = [
  {
    id: 'group-a',
    label: 'North-West Block',
    x: 2,
    y: 1,
    count: 3,
    urgency: URGENCY_LEVELS.HIGH
  },
  {
    id: 'group-b',
    label: 'East Market',
    x: 10,
    y: 2,
    count: 4,
    urgency: URGENCY_LEVELS.CRITICAL
  },
  {
    id: 'group-c',
    label: 'South Cul-de-sac',
    x: 11,
    y: 10,
    count: 2,
    urgency: URGENCY_LEVELS.MEDIUM
  }
];

export const COLORS = {
  WATER_DEEP: 0x165582,
  WATER_MID: 0x1e6b9e,
  WATER_LIGHT: 0x3b8ec4,
  ROAD: 0x5c6670,
  ROAD_MARK: 0x9aa5b1,
  HOUSE_ROOF: 0xb4533c,
  HOUSE_ROOF_DARK: 0x8a3a27,
  HOUSE_WALL: 0xd9c7b2,
  HOUSE_WINDOW: 0x26384d,
  BLOCKED: 0x3e4247,
  BLOCKED_ACCENT: 0x6b7280,
  DOCK_WOOD: 0xc28b4a,
  DOCK_DARK: 0x8c5e2a,
  BOAT_HULL: 0xf8fafc,
  BOAT_TRIM: 0xe11d48,
  BOAT_CABIN: 0x0284c7,
  ROUTE_PLAYER: 0x38bdf8,
  ROUTE_AI: 0xfbbf24,
  RISK_HIGH: 0xef4444,
  RISK_MED: 0xf59e0b,
  URGENCY_CRITICAL: 0xef4444,
  URGENCY_HIGH: 0xf97316,
  URGENCY_MEDIUM: 0xfacc15
};
