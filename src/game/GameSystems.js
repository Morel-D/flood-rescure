import { GAME_CONFIG, GAME_STATUS } from '../shared/constants.js';
import {
  getSurvivorAt,
  isCellPassable,
  isDockCell,
  isInBounds
} from '../shared/WorldState.js';

/**
 * Pure gameplay rules and state-transition helpers (Developer 1).
 * Contains NO simulation or AI intelligence — those belong to Developer 2.
 */

export function canMoveTo(state, x, y) {
  return isCellPassable(state, x, y);
}

/**
 * Checks whether any step along a planned route has become impassable.
 */
export function isPathBlocked(state, path) {
  if (!Array.isArray(path) || path.length === 0) return false;
  return path.some((step) => !isCellPassable(state, step.x, step.y));
}

let alertSeq = 1;

/**
 * Adds a warning/emergency alert to WorldState (deduplicated by title+message
 * while still active).
 */
export function pushAlert(state, alert, nowMs = Date.now()) {
  if (!alert || (!alert.message && !alert.title)) return null;
  if (!Array.isArray(state.alerts)) state.alerts = [];

  const severity =
    alert.severity === 'critical' || alert.severity === 'warning' || alert.severity === 'info'
      ? alert.severity
      : 'warning';
  const title = alert.title ?? (severity === 'critical' ? 'Critical Alert' : 'Alert');
  const message = alert.message ?? '';

  // Deduplicate active identical alert by refreshing its expiry
  const existing = state.alerts.find((a) => a.title === title && a.message === message);
  if (existing) {
    existing.expiresAt = nowMs + (alert.ttlMs ?? GAME_CONFIG.ALERT_TTL_MS);
    return existing;
  }

  const entry = {
    id: alert.id ?? `alert-${alertSeq++}`,
    severity,
    title,
    message,
    expiresAt: nowMs + (alert.ttlMs ?? GAME_CONFIG.ALERT_TTL_MS)
  };

  state.alerts.unshift(entry);
  if (state.stats) state.stats.alertsTriggered += 1;
  if (state.alerts.length > GAME_CONFIG.MAX_VISIBLE_ALERTS + 2) {
    state.alerts.length = GAME_CONFIG.MAX_VISIBLE_ALERTS + 2;
  }
  return entry;
}

/**
 * Removes an alert by id (e.g. when player dismisses it in HUD).
 */
export function dismissAlert(state, id) {
  if (!Array.isArray(state.alerts)) return;
  state.alerts = state.alerts.filter((a) => a.id !== id);
}

/**
 * Removes expired alerts. Returns true if any alert was removed.
 */
export function pruneExpiredAlerts(state, nowMs = Date.now()) {
  if (!Array.isArray(state.alerts) || state.alerts.length === 0) return false;
  const before = state.alerts.length;
  state.alerts = state.alerts.filter((a) => a.expiresAt > nowMs);
  return state.alerts.length !== before;
}

/**
 * Basic orthogonal shortest-path fallback used ONLY when Dev 2's
 * A* Pathfinding module is not yet connected (returns null).
 * Returns an array of {x, y} steps excluding start, or [] if unreachable.
 */
export function computeBasicClickPath(state, start, goal) {
  if (!isCellPassable(state, goal.x, goal.y)) return [];
  if (start.x === goal.x && start.y === goal.y) return [];

  const queue = [{ x: start.x, y: start.y }];
  const visited = new Set([`${start.x},${start.y}`]);
  const parent = new Map();
  const dirs = [
    { dx: 0, dy: -1 },
    { dx: 1, dy: 0 },
    { dx: 0, dy: 1 },
    { dx: -1, dy: 0 }
  ];

  while (queue.length > 0) {
    const current = queue.shift();
    if (current.x === goal.x && current.y === goal.y) {
      const path = [];
      let cursor = current;
      while (!(cursor.x === start.x && cursor.y === start.y)) {
        path.push({ x: cursor.x, y: cursor.y });
        cursor = parent.get(`${cursor.x},${cursor.y}`);
      }
      return path.reverse();
    }

    for (const dir of dirs) {
      const nx = current.x + dir.dx;
      const ny = current.y + dir.dy;
      const key = `${nx},${ny}`;
      if (visited.has(key)) continue;
      if (!isCellPassable(state, nx, ny)) continue;
      visited.add(key);
      parent.set(key, current);
      queue.push({ x: nx, y: ny });
    }
  }

  return [];
}

/**
 * Picks up survivors from the boat's current cell up to remaining boat capacity.
 * Returns { pickedUp, group, full }.
 */
export function handleRescueAtCell(state) {
  const { x, y } = state.boat;
  const group = getSurvivorAt(state, x, y);
  if (!group) return { pickedUp: 0, group: null, full: false };

  const freeSeats = state.boat.maxCapacity - state.boat.passengers;
  if (freeSeats <= 0) {
    state.lastEventMessage = `Boat is full (${state.boat.passengers}/${state.boat.maxCapacity})! Return to the Rescue Dock.`;
    return { pickedUp: 0, group, full: true };
  }

  const pickedUp = Math.min(freeSeats, group.remaining);
  group.remaining -= pickedUp;
  state.boat.passengers += pickedUp;

  if (group.remaining <= 0) {
    group.remaining = 0;
    group.rescued = true;
  }

  state.lastEventMessage =
    pickedUp > 0
      ? `Picked up ${pickedUp} survivor${pickedUp > 1 ? 's' : ''} from ${group.label}.`
      : '';

  if (state.boat.passengers >= state.boat.maxCapacity) {
    state.lastEventMessage += ' Boat full — return to the Dock!';
  }

  return { pickedUp, group, full: state.boat.passengers >= state.boat.maxCapacity };
}

/**
 * Unloads all onboard survivors when the boat arrives at the Rescue Dock.
 * Awards points for each safely delivered survivor.
 */
export function handleDropOffAtDock(state) {
  if (!isDockCell(state, state.boat.x, state.boat.y)) return { droppedOff: 0 };
  if (state.boat.passengers <= 0) return { droppedOff: 0 };

  const droppedOff = state.boat.passengers;
  const multiplier = state.difficultyConfig?.scoreMultiplier ?? 1;
  const points = Math.round(droppedOff * GAME_CONFIG.SCORE_PER_SURVIVOR * multiplier);
  state.boat.passengers = 0;
  state.rescuedCount += droppedOff;
  state.score += points;
  state.rescueScore = (state.rescueScore ?? 0) + points;
  if (state.stats) state.stats.tripsToDock += 1;
  state.lastEventMessage = `Dropped off ${droppedOff} survivor${droppedOff > 1 ? 's' : ''} safely at the Rescue Dock! (+${points} pts)`;

  return { droppedOff, points };
}

/**
 * Decrements the mission timer and transitions to LOST if time expires.
 */
export function tickTimer(state, deltaSeconds) {
  if (state.status !== GAME_STATUS.PLAYING) return;
  state.timeRemaining = Math.max(0, state.timeRemaining - deltaSeconds);
  if (state.stats) {
    state.stats.elapsedSeconds = state.difficultyConfig.timerSeconds - state.timeRemaining;
  }

  if (state.timeRemaining <= 20 && state.timeRemaining > 0 && !state.lowTimeAlertSent) {
    state.lowTimeAlertSent = true;
    pushAlert(state, {
      severity: 'warning',
      title: 'Low Time',
      message: 'Less than 20 seconds remaining — hurry to the dock!'
    });
  }

  if (state.timeRemaining <= 0) {
    state.timeRemaining = 0;
    state.status = GAME_STATUS.LOST;
    state.boat.path = [];
    state.boat.isMoving = false;
    state.lastEventMessage = 'Mission timer expired!';
  }
}

/**
 * Checks if all survivors have been safely delivered to the dock.
 * Adds the time bonus to the final score upon victory.
 */
export function checkMissionCompletion(state) {
  if (state.status !== GAME_STATUS.PLAYING) return false;
  if (state.rescuedCount >= state.totalSurvivors) {
    state.status = GAME_STATUS.WON;
    const multiplier = state.difficultyConfig?.scoreMultiplier ?? 1;
    state.timeBonus = Math.round(
      Math.floor(state.timeRemaining) * GAME_CONFIG.TIME_BONUS_PER_SECOND * multiplier
    );
    state.score += state.timeBonus;
    state.boat.path = [];
    state.boat.isMoving = false;
    state.lastEventMessage = `All ${state.totalSurvivors} survivors rescued! Time bonus: +${state.timeBonus} pts.`;
    return true;
  }
  return false;
}

/**
 * Integration hook for Developer 2's FloodSimulator output.
 * Safely merges floodLevel, per-cell updates, flood events, and emergency alerts into WorldState.
 *
 * Expected shape (all fields optional):
 * {
 *   floodLevel?: number,
 *   cellUpdates?: Array<{ x, y, floodDepth?, riskLevel?, passable?, type? }>,
 *   survivorRiskUpdates?: Array<{ id, floodRisk }>,
 *   floodEvents?: Array<{ id?, type?, message?, affectedCells?: Array<{x, y}> }>,
 *   alerts?: Array<{ id?, severity?: 'critical'|'warning'|'info', title?, message? }>
 * }
 *
 * Returns { changed: boolean, passabilityChanged: boolean, events: Array, alertsAdded: number }.
 */
export function applyFloodUpdate(state, update) {
  if (!update || typeof update !== 'object') {
    return { changed: false, passabilityChanged: false, events: [], alertsAdded: 0 };
  }

  let changed = false;
  let passabilityChanged = false;
  const events = [];
  let alertsAdded = 0;

  if (typeof update.floodLevel === 'number') {
    state.floodLevel = Math.max(0, Math.min(GAME_CONFIG.MAX_FLOOD_LEVEL, update.floodLevel));
    if (state.stats) {
      state.stats.peakFloodLevel = Math.max(state.stats.peakFloodLevel, state.floodLevel);
    }
    changed = true;
  }

  if (Array.isArray(update.cellUpdates)) {
    for (const patch of update.cellUpdates) {
      if (!isInBounds(patch.x, patch.y, state.gridSize)) continue;
      const cell = state.grid[patch.y][patch.x];
      if (typeof patch.floodDepth === 'number') cell.floodDepth = patch.floodDepth;
      if (typeof patch.riskLevel === 'number') cell.riskLevel = patch.riskLevel;
      if (typeof patch.passable === 'boolean' && cell.passable !== patch.passable) {
        cell.passable = patch.passable;
        passabilityChanged = true;
      }
      if (typeof patch.type === 'string') cell.type = patch.type;
      changed = true;
    }
  }

  if (Array.isArray(update.survivorRiskUpdates)) {
    for (const patch of update.survivorRiskUpdates) {
      const group = state.survivors.find((s) => s.id === patch.id);
      if (group && typeof patch.floodRisk === 'number') {
        group.floodRisk = Math.max(0, Math.min(1, patch.floodRisk));
        changed = true;
      }
    }
  }

  if (Array.isArray(update.floodEvents) && update.floodEvents.length > 0) {
    for (const ev of update.floodEvents) {
      events.push(ev);
      if (ev.message) {
        pushAlert(state, {
          severity: ev.severity ?? 'warning',
          title: ev.title ?? 'Flood Event',
          message: ev.message
        });
        alertsAdded += 1;
      }
    }
    state.floodEvents = events;
    changed = true;
  }

  if (Array.isArray(update.alerts) && update.alerts.length > 0) {
    for (const alert of update.alerts) {
      if (pushAlert(state, alert)) alertsAdded += 1;
    }
    changed = true;
  }

  return { changed, passabilityChanged, events, alertsAdded };
}

/**
 * Integration hook for Developer 2's RescuePlanner output.
 * Stores the AI recommendation without overriding player control.
 */
export function applyAIRecommendation(state, recommendation, nowMs = Date.now()) {
  if (!recommendation) {
    state.aiRecommendation = null;
    state.aiStatus = 'idle';
    return;
  }

  const prevTarget = state.aiRecommendation?.targetId;
  const prevLen = state.aiRecommendation?.route?.length ?? 0;
  const nextLen = recommendation.route?.length ?? 0;
  const adapted = prevTarget !== recommendation.targetId || prevLen !== nextLen;

  // Enrich with target label/coords from WorldState if Dev 2 only passed targetId
  const group = state.survivors.find((s) => s.id === recommendation.targetId);
  state.aiRecommendation = {
    ...recommendation,
    targetLabel: recommendation.targetLabel ?? group?.label ?? recommendation.targetId,
    targetCoords:
      recommendation.targetCoords ?? (group ? { x: group.x, y: group.y } : undefined)
  };
  state.aiStatus = 'active';

  if (adapted) {
    state.aiRevision = (state.aiRevision ?? 0) + 1;
    state.aiUpdatedAt = nowMs;
  }

  if (Array.isArray(recommendation.alerts)) {
    for (const alert of recommendation.alerts) {
      pushAlert(state, alert, nowMs);
    }
  }
}
