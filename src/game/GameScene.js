import Phaser from 'phaser';
import {
  COLORS,
  GAME_CONFIG,
  GAME_STATUS,
  GRID_SIZE,
  TILE_SIZE,
  TILE_TYPES
} from '../shared/constants.js';
import {
  cloneWorldState,
  createInitialWorldState,
  isCellPassable,
  isInBounds
} from '../shared/WorldState.js';
import { Boat } from './Boat.js';
import { Survivor } from './Survivor.js';
import {
  applyAIRecommendation,
  applyFloodUpdate,
  checkMissionCompletion,
  computeBasicClickPath,
  dismissAlert,
  handleDropOffAtDock,
  handleRescueAtCell,
  isPathBlocked,
  pruneExpiredAlerts,
  pushAlert,
  tickTimer
} from './GameSystems.js';

// Developer 2 module integration points (currently no-op contract stubs)
import { updateFloodSimulation } from '../simulation/FloodSimulator.js';
import { findPath } from '../ai/Pathfinding.js';
import { getRescueRecommendation } from '../ai/RescuePlanner.js';

/**
 * Main Phaser scene (Developer 1).
 * Owns rendering, map display, pointer input, boat/survivor visuals,
 * live WorldState updates, and integration hooks for Dev 2's modules.
 */
export class GameScene extends Phaser.Scene {
  constructor() {
    super('GameScene');
    this.state = createInitialWorldState();
    this.tileSprites = [];
    this.survivorEntities = new Map();
    this.boat = null;
    this.onStateChange = null;
    this.simAccumulator = 0;
    this.aiAccumulator = 0;
    this.uiAccumulator = 0;
  }

  /**
   * Registers a listener called whenever WorldState changes (used by HUD & AIAdvisor).
   */
  setStateChangeListener(callback) {
    this.onStateChange = callback;
    callback?.(this.state);
  }

  create() {
    this.createTileTextures();
    this.buildMap();

    this.riskGraphics = this.add.graphics().setDepth(4);
    this.aiRouteGraphics = this.add.graphics().setDepth(6);
    this.playerRouteGraphics = this.add.graphics().setDepth(7);

    // Hover cursor
    this.hoverBox = this.add
      .rectangle(0, 0, TILE_SIZE - 2, TILE_SIZE - 2, 0x38bdf8, 0.14)
      .setStrokeStyle(2, 0x38bdf8, 0.85)
      .setDepth(8)
      .setVisible(false);

    // Floating event text helper
    this.buildSurvivors();
    this.boat = new Boat(
      this,
      this.state.boat.x,
      this.state.boat.y,
      this.state.boat.maxCapacity
    );

    this.setupPointerInput();
    this.refreshOverlays();
    this.emitState();
  }

  update(_time, deltaMs) {
    if (this.state.status !== GAME_STATUS.PLAYING) return;

    const deltaSeconds = deltaMs / 1000;
    tickTimer(this.state, deltaSeconds);

    if (this.state.status === GAME_STATUS.LOST) {
      this.boat.stop();
      this.emitState();
      return;
    }

    // Periodic integration hook: Developer 2 FloodSimulator
    this.simAccumulator += deltaMs;
    if (this.simAccumulator >= GAME_CONFIG.SIMULATION_TICK_MS) {
      this.simAccumulator = 0;
      this.runFloodSimulationHook(GAME_CONFIG.SIMULATION_TICK_MS);
    }

    // Periodic integration hook: Developer 2 AI RescuePlanner
    this.aiAccumulator += deltaMs;
    if (this.aiAccumulator >= GAME_CONFIG.AI_UPDATE_TICK_MS) {
      this.aiAccumulator = 0;
      this.runAIRecommendationHook();
    }

    // Prune expired HUD emergency alerts
    const alertsPruned = pruneExpiredAlerts(this.state);

    // Throttle smooth HUD timer updates
    this.uiAccumulator += deltaMs;
    if (alertsPruned || this.uiAccumulator >= 120) {
      this.uiAccumulator = 0;
      this.emitState();
    }
  }

  /**
   * Calls Dev 2's FloodSimulator and applies any returned state updates.
   * Safe no-op while Dev 2's module is still a stub returning null.
   */
  runFloodSimulationHook(elapsedMs) {
    if (typeof updateFloodSimulation !== 'function') return;
    const update = updateFloodSimulation(cloneWorldState(this.state), elapsedMs);
    if (!update) return;

    const { changed, passabilityChanged, events } = applyFloodUpdate(this.state, update);
    if (!changed) return;

    this.syncMapTiles();
    this.syncSurvivors();
    this.refreshRiskOverlay();

    if (events.length > 0) {
      this.playFloodEventEffects(events);
    }

    // Dynamic route adaptation: if a flood update blocked the boat's active path,
    // stop safely and ask Dev 2's A* Pathfinding for a new route.
    if (passabilityChanged && this.state.boat.isMoving && isPathBlocked(this.state, this.state.boat.path)) {
      const target = this.state.boat.target ? { ...this.state.boat.target } : null;
      this.boat.stop();
      this.state.boat.path = [];
      this.state.boat.isMoving = false;
      this.refreshPlayerRouteOverlay();

      if (target) {
        if (this.state.stats) this.state.stats.reroutes += 1;
        this.showFloatingText(this.state.boat.x, this.state.boat.y, 'REROUTING', '#fbbf24');
        pushAlert(this.state, {
          severity: 'warning',
          title: 'Route Blocked',
          message: 'Active route flooded — calculating a new path.'
        });
        this.moveBoatToCell(target.x, target.y, 'Route blocked — switched to an alternate path.');
      }
    }

    this.emitState();
  }

  /**
   * Plays visual ripple/flash effects on cells impacted by dynamic flood events
   * reported by Developer 2's FloodSimulator.
   */
  playFloodEventEffects(events) {
    for (const ev of events) {
      const cells = Array.isArray(ev.affectedCells) ? ev.affectedCells : [];
      for (const cell of cells) {
        if (!isInBounds(cell.x, cell.y, GRID_SIZE)) continue;
        const px = cell.x * TILE_SIZE + TILE_SIZE / 2;
        const py = cell.y * TILE_SIZE + TILE_SIZE / 2;
        const color = ev.severity === 'critical' ? 0xef4444 : 0x38bdf8;
        const pulse = this.add.rectangle(px, py, TILE_SIZE - 4, TILE_SIZE - 4, color, 0.45).setDepth(9);
        pulse.setStrokeStyle(2, 0xffffff, 0.8);

        this.tweens.add({
          targets: pulse,
          alpha: 0,
          scale: 1.12,
          duration: 900,
          ease: 'Cubic.easeOut',
          onComplete: () => pulse.destroy()
        });
      }
    }
  }

  /**
   * Calls Dev 2's RescuePlanner and updates the AI Advisor panel without
   * overriding player control.
   */
  runAIRecommendationHook() {
    if (typeof getRescueRecommendation !== 'function') return;
    const recommendation = getRescueRecommendation(cloneWorldState(this.state));
    if (!recommendation) return;

    const current = this.state.aiRecommendation;
    const isSameTarget = current?.targetId === recommendation.targetId;
    const isSameRouteLen = (current?.route?.length ?? 0) === (recommendation.route?.length ?? 0);

    // Keep player's ignore choice until the AI adapts target or route length
    if (isSameTarget && isSameRouteLen && this.state.aiStatus === 'ignored') return;

    // Avoid resetting "accepted" status if nothing meaningfully changed
    if (isSameTarget && isSameRouteLen && this.state.aiStatus === 'accepted') return;

    applyAIRecommendation(this.state, recommendation);
    this.refreshAIRouteOverlay();
    this.emitState();
  }

  setDifficulty(level) {
    if (this.state.status === GAME_STATUS.PLAYING) return;
    this.state = createInitialWorldState(level);
    this.boat.maxCapacity = this.state.boat.maxCapacity;
    this.boat.reset(this.state.boat.x, this.state.boat.y);
    this.syncMapTiles();
    this.buildSurvivors();
    this.refreshOverlays();
    this.emitState();
  }

  dismissAlert(id) {
    dismissAlert(this.state, id);
    this.emitState();
  }

  startMission(level = null) {
    if (level !== null) {
      this.state = createInitialWorldState(level);
      this.boat.maxCapacity = this.state.boat.maxCapacity;
      this.boat.reset(this.state.boat.x, this.state.boat.y);
      this.syncMapTiles();
      this.buildSurvivors();
      this.refreshOverlays();
    }
    this.state.status = GAME_STATUS.PLAYING;
    this.state.lastEventMessage = `Level ${this.state.difficulty} (${this.state.difficultyConfig.name}) active! Click any water tile to navigate.`;
    this.simAccumulator = 0;
    this.aiAccumulator = 0;
    this.emitState();
  }

  restartMission(level = null) {
    const nextLevel = level ?? this.state.difficulty;
    this.state = createInitialWorldState(nextLevel);
    this.state.status = GAME_STATUS.PLAYING;
    this.simAccumulator = 0;
    this.aiAccumulator = 0;
    this.uiAccumulator = 0;

    this.boat.maxCapacity = this.state.boat.maxCapacity;
    this.boat.reset(this.state.boat.x, this.state.boat.y);
    this.syncMapTiles();
    this.buildSurvivors();
    this.refreshOverlays();
    this.emitState();
  }

  /**
   * Called when the player clicks "Accept Route" in the AI Advisor panel.
   */
  acceptAIRecommendation() {
    const rec = this.state.aiRecommendation;
    if (!rec || this.state.status !== GAME_STATUS.PLAYING) return;

    this.state.aiStatus = 'accepted';
    if (this.state.stats) this.state.stats.aiAccepted += 1;
    const target = rec.targetCoords;

    // Prefer Dev 2's suggested route if valid; otherwise resolve path normally
    if (Array.isArray(rec.route) && rec.route.length > 0) {
      const normalized = this.normalizeRouteFromCurrentBoat(rec.route);
      if (normalized.length > 0) {
        this.commandBoatAlongPath(normalized, target ?? normalized[normalized.length - 1]);
        this.state.lastEventMessage = `Following AI route to ${rec.targetLabel}.`;
        this.emitState();
        return;
      }
    }

    if (target) {
      this.moveBoatToCell(target.x, target.y, `Following AI target: ${rec.targetLabel}.`);
    }
  }

  /**
   * Called when the player clicks "Ignore" in the AI Advisor panel.
   */
  ignoreAIRecommendation() {
    if (!this.state.aiRecommendation) return;
    this.state.aiStatus = 'ignored';
    if (this.state.stats) this.state.stats.aiIgnored += 1;
    this.aiRouteGraphics.clear();
    this.state.lastEventMessage = 'AI recommendation ignored. You remain in command.';
    this.emitState();
  }

  normalizeRouteFromCurrentBoat(route) {
    if (!Array.isArray(route)) return [];
    const [first, ...rest] = route;
    if (first && first.x === this.state.boat.x && first.y === this.state.boat.y) {
      return rest.filter((p) => isCellPassable(this.state, p.x, p.y));
    }
    return route.filter((p) => isCellPassable(this.state, p.x, p.y));
  }

  setupPointerInput() {
    this.input.on('pointermove', (pointer) => {
      if (this.state.status !== GAME_STATUS.PLAYING) {
        this.hoverBox.setVisible(false);
        return;
      }
      const x = Math.floor(pointer.x / TILE_SIZE);
      const y = Math.floor(pointer.y / TILE_SIZE);
      if (!isInBounds(x, y, GRID_SIZE)) {
        this.hoverBox.setVisible(false);
        return;
      }

      const passable = isCellPassable(this.state, x, y);
      this.hoverBox.setVisible(true);
      this.hoverBox.setPosition(x * TILE_SIZE + TILE_SIZE / 2, y * TILE_SIZE + TILE_SIZE / 2);
      const color = passable ? 0x38bdf8 : 0xf87171;
      this.hoverBox.setFillStyle(color, 0.16);
      this.hoverBox.setStrokeStyle(2, color, 0.85);
    });

    this.input.on('pointerout', () => {
      this.hoverBox.setVisible(false);
    });

    this.input.on('pointerdown', (pointer) => {
      if (this.state.status !== GAME_STATUS.PLAYING) return;
      const x = Math.floor(pointer.x / TILE_SIZE);
      const y = Math.floor(pointer.y / TILE_SIZE);
      if (!isInBounds(x, y, GRID_SIZE)) return;

      this.moveBoatToCell(x, y);
    });
  }

  moveBoatToCell(goalX, goalY, customMessage = null) {
    if (!isCellPassable(this.state, goalX, goalY)) {
      this.state.lastEventMessage = 'Cannot sail there — blocked or building tile.';
      this.emitState();
      return;
    }

    const start = { x: this.state.boat.x, y: this.state.boat.y };
    const goal = { x: goalX, y: goalY };
    if (start.x === goal.x && start.y === goal.y) return;

    // 1. Try Dev 2's A* Pathfinding module first
    let path = null;
    if (typeof findPath === 'function') {
      const aiPath = findPath(cloneWorldState(this.state), start, goal);
      if (Array.isArray(aiPath) && aiPath.length > 0) {
        path = this.normalizeRouteFromCurrentBoat(aiPath);
      }
    }

    // 2. Fall back to basic click-to-move navigation until Dev 2 delivers A*
    if (!path) {
      path = computeBasicClickPath(this.state, start, goal);
    }

    if (path.length === 0) {
      this.state.lastEventMessage = 'Destination is currently unreachable.';
      pushAlert(this.state, {
        severity: 'critical',
        title: 'Path Unreachable',
        message: 'No safe water route is available to that target.'
      });
      this.emitState();
      return;
    }

    if (customMessage) {
      this.state.lastEventMessage = customMessage;
    }
    this.commandBoatAlongPath(path, goal);
  }

  commandBoatAlongPath(path, goal) {
    this.state.boat.target = { ...goal };
    this.state.boat.path = path.map((p) => ({ ...p }));
    this.state.boat.isMoving = true;
    this.refreshPlayerRouteOverlay();

    this.boat.followPath(path, {
      onStep: (cell) => {
        if (this.state.status !== GAME_STATUS.PLAYING) return false;

        this.state.boat.x = cell.x;
        this.state.boat.y = cell.y;
        if (this.state.stats) this.state.stats.tilesTraveled += 1;
        this.state.boat.path.shift();
        this.refreshPlayerRouteOverlay();

        // Check if cell became impassable dynamically due to Dev 2 flood updates
        const rescueResult = handleRescueAtCell(this.state);
        if (rescueResult.pickedUp > 0) {
          this.boat.updatePassengers(this.state.boat.passengers);
          this.syncSurvivors();
          this.showFloatingText(cell.x, cell.y, `+${rescueResult.pickedUp}`, '#4ade80');
        }

        const dropResult = handleDropOffAtDock(this.state);
        if (dropResult.droppedOff > 0) {
          this.boat.updatePassengers(this.state.boat.passengers);
          this.showFloatingText(
            cell.x,
            cell.y,
            `SAFE +${dropResult.droppedOff * GAME_CONFIG.SCORE_PER_SURVIVOR}`,
            '#fbbf24'
          );
          checkMissionCompletion(this.state);
        }

        this.emitState();
        return this.state.status === GAME_STATUS.PLAYING;
      },
      onComplete: () => {
        this.state.boat.isMoving = false;
        this.state.boat.target = null;
        this.state.boat.path = [];
        this.refreshPlayerRouteOverlay();
        this.emitState();
      }
    });
  }

  showFloatingText(gridX, gridY, text, color) {
    const px = gridX * TILE_SIZE + TILE_SIZE / 2;
    const py = gridY * TILE_SIZE + 10;
    const label = this.add
      .text(px, py, text, {
        fontFamily: 'monospace',
        fontSize: '12px',
        fontStyle: 'bold',
        color,
        stroke: '#020617',
        strokeThickness: 3
      })
      .setOrigin(0.5)
      .setDepth(25);

    this.tweens.add({
      targets: label,
      y: py - 24,
      alpha: 0,
      duration: 950,
      ease: 'Cubic.easeOut',
      onComplete: () => label.destroy()
    });
  }

  buildMap() {
    this.tileSprites = [];
    for (let y = 0; y < GRID_SIZE; y += 1) {
      const row = [];
      for (let x = 0; x < GRID_SIZE; x += 1) {
        const cell = this.state.grid[y][x];
        const sprite = this.add
          .image(
            x * TILE_SIZE + TILE_SIZE / 2,
            y * TILE_SIZE + TILE_SIZE / 2,
            this.getTextureKeyForCell(cell)
          )
          .setDepth(1);
        row.push(sprite);
      }
      this.tileSprites.push(row);
    }

    // Subtle pixel grid lines for tactical readability
    const gridGfx = this.add.graphics().setDepth(2);
    gridGfx.lineStyle(1, 0x0b1929, 0.35);
    for (let i = 0; i <= GRID_SIZE; i += 1) {
      const pos = i * TILE_SIZE;
      gridGfx.lineBetween(pos, 0, pos, GRID_SIZE * TILE_SIZE);
      gridGfx.lineBetween(0, pos, GRID_SIZE * TILE_SIZE, pos);
    }

    // Rescue Dock beacon label
    const dockPx = this.state.dock.x * TILE_SIZE + TILE_SIZE / 2;
    const dockPy = this.state.dock.y * TILE_SIZE + TILE_SIZE - 9;
    this.add
      .text(dockPx, dockPy, 'DOCK', {
        fontFamily: 'monospace',
        fontSize: '9px',
        fontStyle: 'bold',
        color: '#fef3c7',
        backgroundColor: '#78350f',
        padding: { x: 2, y: 1 }
      })
      .setOrigin(0.5)
      .setDepth(5);
  }

  getTextureKeyForCell(cell) {
    if (cell.type === TILE_TYPES.DOCK) return 'tile-dock';
    if (cell.type === TILE_TYPES.HOUSE) return 'tile-house';
    if (cell.type === TILE_TYPES.BLOCKED) return 'tile-blocked';
    if (cell.type === TILE_TYPES.ROAD) {
      return cell.passable ? 'tile-road-flooded' : 'tile-road';
    }
    return cell.floodDepth >= 70 ? 'tile-water-deep' : 'tile-water';
  }

  syncMapTiles() {
    for (let y = 0; y < GRID_SIZE; y += 1) {
      for (let x = 0; x < GRID_SIZE; x += 1) {
        const cell = this.state.grid[y][x];
        this.tileSprites[y][x].setTexture(this.getTextureKeyForCell(cell));
      }
    }
  }

  buildSurvivors() {
    for (const entity of this.survivorEntities.values()) {
      entity.destroy();
    }
    this.survivorEntities.clear();

    for (const group of this.state.survivors) {
      const entity = new Survivor(this, group);
      this.survivorEntities.set(group.id, entity);
    }
  }

  syncSurvivors() {
    for (const group of this.state.survivors) {
      const entity = this.survivorEntities.get(group.id);
      if (entity) entity.sync(group);
    }
  }

  refreshOverlays() {
    this.refreshRiskOverlay();
    this.refreshAIRouteOverlay();
    this.refreshPlayerRouteOverlay();
  }

  refreshRiskOverlay() {
    this.riskGraphics.clear();
    for (let y = 0; y < GRID_SIZE; y += 1) {
      for (let x = 0; x < GRID_SIZE; x += 1) {
        const risk = this.state.grid[y][x].riskLevel ?? 0;
        if (risk <= 0.15) continue;
        const color = risk >= 0.6 ? COLORS.RISK_HIGH : COLORS.RISK_MED;
        const alpha = Math.min(0.45, risk * 0.45);
        this.riskGraphics.fillStyle(color, alpha);
        this.riskGraphics.fillRect(
          x * TILE_SIZE + 2,
          y * TILE_SIZE + 2,
          TILE_SIZE - 4,
          TILE_SIZE - 4
        );
      }
    }
  }

  refreshPlayerRouteOverlay() {
    this.playerRouteGraphics.clear();
    const path = this.state.boat.path;
    if (!Array.isArray(path) || path.length === 0) return;

    this.playerRouteGraphics.lineStyle(3, COLORS.ROUTE_PLAYER, 0.85);
    this.playerRouteGraphics.beginPath();
    this.playerRouteGraphics.moveTo(
      this.state.boat.x * TILE_SIZE + TILE_SIZE / 2,
      this.state.boat.y * TILE_SIZE + TILE_SIZE / 2
    );
    for (const step of path) {
      this.playerRouteGraphics.lineTo(
        step.x * TILE_SIZE + TILE_SIZE / 2,
        step.y * TILE_SIZE + TILE_SIZE / 2
      );
    }
    this.playerRouteGraphics.strokePath();

    const goal = path[path.length - 1];
    this.playerRouteGraphics.fillStyle(COLORS.ROUTE_PLAYER, 0.9);
    this.playerRouteGraphics.fillCircle(
      goal.x * TILE_SIZE + TILE_SIZE / 2,
      goal.y * TILE_SIZE + TILE_SIZE / 2,
      5
    );
  }

  refreshAIRouteOverlay() {
    this.aiRouteGraphics.clear();
    if (this.state.aiStatus === 'ignored') return;
    const route = this.state.aiRecommendation?.route;
    if (!Array.isArray(route) || route.length < 2) return;

    this.aiRouteGraphics.lineStyle(4, COLORS.ROUTE_AI, 0.75);
    this.aiRouteGraphics.beginPath();
    this.aiRouteGraphics.moveTo(
      route[0].x * TILE_SIZE + TILE_SIZE / 2,
      route[0].y * TILE_SIZE + TILE_SIZE / 2
    );
    for (let i = 1; i < route.length; i += 1) {
      this.aiRouteGraphics.lineTo(
        route[i].x * TILE_SIZE + TILE_SIZE / 2,
        route[i].y * TILE_SIZE + TILE_SIZE / 2
      );
    }
    this.aiRouteGraphics.strokePath();
  }

  emitState() {
    this.onStateChange?.(this.state);
  }

  /**
   * Generates crisp 48x48 pixel-art tile textures procedurally.
   */
  createTileTextures() {
    const s = TILE_SIZE;

    const make = (key, draw) => {
      if (this.textures.exists(key)) return;
      const g = this.make.graphics({ x: 0, y: 0, add: false });
      draw(g);
      g.generateTexture(key, s, s);
      g.destroy();
    };

    // Standard passable flood water
    make('tile-water', (g) => {
      g.fillStyle(COLORS.WATER_MID, 1);
      g.fillRect(0, 0, s, s);
      g.fillStyle(COLORS.WATER_DEEP, 0.45);
      g.fillRect(0, 32, s, 16);
      // Pixel ripples
      g.fillStyle(COLORS.WATER_LIGHT, 0.75);
      g.fillRect(8, 12, 12, 3);
      g.fillRect(26, 26, 14, 3);
      g.fillRect(10, 38, 10, 2);
    });

    // Deeper flood water
    make('tile-water-deep', (g) => {
      g.fillStyle(COLORS.WATER_DEEP, 1);
      g.fillRect(0, 0, s, s);
      g.fillStyle(COLORS.WATER_MID, 0.65);
      g.fillRect(6, 10, 14, 3);
      g.fillRect(24, 30, 16, 3);
    });

    // Dry road
    make('tile-road', (g) => {
      g.fillStyle(COLORS.ROAD, 1);
      g.fillRect(0, 0, s, s);
      g.fillStyle(0x4b5563, 1);
      g.fillRect(0, 0, s, 4);
      g.fillRect(0, s - 4, s, 4);
      // Dashed lane mark
      g.fillStyle(COLORS.ROAD_MARK, 0.85);
      g.fillRect(6, 22, 12, 4);
      g.fillRect(30, 22, 12, 4);
    });

    // Flooded road (if Dev 2 marks a road passable)
    make('tile-road-flooded', (g) => {
      g.fillStyle(0x3a647f, 1);
      g.fillRect(0, 0, s, s);
      g.fillStyle(COLORS.ROAD_MARK, 0.35);
      g.fillRect(6, 22, 12, 4);
      g.fillRect(30, 22, 12, 4);
      g.fillStyle(COLORS.WATER_LIGHT, 0.45);
      g.fillRect(12, 10, 14, 3);
      g.fillRect(22, 34, 16, 3);
    });

    // House / building
    make('tile-house', (g) => {
      g.fillStyle(0x2a4d66, 1);
      g.fillRect(0, 0, s, s);
      // Wall base
      g.fillStyle(COLORS.HOUSE_WALL, 1);
      g.fillRect(6, 20, 36, 22);
      // Windows
      g.fillStyle(COLORS.HOUSE_WINDOW, 1);
      g.fillRect(11, 26, 8, 8);
      g.fillRect(29, 26, 8, 8);
      // Roof
      g.fillStyle(COLORS.HOUSE_ROOF, 1);
      g.fillRect(4, 6, 40, 16);
      g.fillStyle(COLORS.HOUSE_ROOF_DARK, 1);
      g.fillRect(4, 18, 40, 4);
      g.fillRect(8, 2, 32, 6);
    });

    // Blocked debris area
    make('tile-blocked', (g) => {
      g.fillStyle(COLORS.BLOCKED, 1);
      g.fillRect(0, 0, s, s);
      // Hazard stripes
      g.fillStyle(0xf59e0b, 0.7);
      g.fillRect(4, 4, 8, 8);
      g.fillRect(20, 4, 8, 8);
      g.fillRect(36, 4, 8, 8);
      // Concrete rubble chunks
      g.fillStyle(COLORS.BLOCKED_ACCENT, 1);
      g.fillRect(8, 18, 14, 12);
      g.fillRect(26, 24, 14, 14);
      g.fillRect(12, 32, 10, 10);
    });

    // Rescue Dock / safe base
    make('tile-dock', (g) => {
      g.fillStyle(COLORS.WATER_MID, 1);
      g.fillRect(0, 0, s, s);
      // Wooden pier planks
      g.fillStyle(COLORS.DOCK_DARK, 1);
      g.fillRect(4, 4, 40, 40);
      g.fillStyle(COLORS.DOCK_WOOD, 1);
      for (let y = 6; y < 40; y += 8) {
        g.fillRect(6, y, 36, 6);
      }
      // Corner bollards
      g.fillStyle(0x451a03, 1);
      g.fillRect(4, 4, 6, 6);
      g.fillRect(38, 4, 6, 6);
      g.fillRect(4, 38, 6, 6);
      g.fillRect(38, 38, 6, 6);
      // Green safe cross
      g.fillStyle(0x4ade80, 1);
      g.fillRect(21, 13, 6, 16);
      g.fillRect(16, 18, 16, 6);
    });
  }
}
