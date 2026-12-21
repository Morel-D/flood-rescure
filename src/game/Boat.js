import { COLORS, GAME_CONFIG, TILE_SIZE } from '../shared/constants.js';

/**
 * Boat entity wrapper for Phaser (Developer 1).
 * Uses a procedurally generated pixel-art texture and handles
 * smooth tile-by-tile movement, facing rotation, and passenger badge.
 */
export class Boat {
  constructor(scene, gridX, gridY, maxCapacity = GAME_CONFIG.MAX_BOAT_CAPACITY) {
    this.scene = scene;
    this.gridX = gridX;
    this.gridY = gridY;
    this.maxCapacity = maxCapacity;
    this.passengers = 0;
    this.path = [];
    this.isMoving = false;
    this.activeTween = null;

    Boat.ensureTexture(scene);

    const { px, py } = this.gridToWorld(gridX, gridY);
    this.container = scene.add.container(px, py).setDepth(15);

    // Subtle pixel wake shadow
    this.shadow = scene.add.rectangle(2, 4, 30, 18, 0x072336, 0.45);

    // Main boat pixel-art sprite
    this.sprite = scene.add.image(0, 0, 'rescue-boat');

    // Passenger badge floating above the boat
    this.badgeBg = scene.add.rectangle(14, -14, 22, 14, 0x0f172a, 0.9);
    this.badgeBg.setStrokeStyle(1, 0x38bdf8);
    this.badgeText = scene.add
      .text(14, -14, `0/${maxCapacity}`, {
        fontFamily: 'monospace',
        fontSize: '9px',
        color: '#f8fafc',
        fontStyle: 'bold'
      })
      .setOrigin(0.5);

    this.container.add([this.shadow, this.sprite, this.badgeBg, this.badgeText]);

    // Gentle idle bobbing on water
    scene.tweens.add({
      targets: [this.sprite, this.shadow],
      y: '+=2',
      duration: 900,
      yoyo: true,
      repeat: -1,
      ease: 'Sine.easeInOut'
    });
  }

  static ensureTexture(scene) {
    if (scene.textures.exists('rescue-boat')) return;
    const g = scene.make.graphics({ x: 0, y: 0, add: false });

    // 32x32 pixel-art rescue boat facing RIGHT (east)
    // Hull outline / body
    g.fillStyle(COLORS.BOAT_HULL, 1);
    g.fillRect(4, 9, 20, 14);
    g.fillRect(24, 11, 4, 10);
    g.fillRect(28, 13, 2, 6);

    // Red rescue trim stripe
    g.fillStyle(COLORS.BOAT_TRIM, 1);
    g.fillRect(4, 8, 20, 2);
    g.fillRect(4, 22, 20, 2);
    g.fillRect(24, 10, 4, 2);
    g.fillRect(24, 20, 4, 2);
    g.fillRect(2, 10, 2, 12);

    // Deck interior
    g.fillStyle(0xcbd5e1, 1);
    g.fillRect(6, 11, 17, 10);

    // Cabin / cockpit
    g.fillStyle(COLORS.BOAT_CABIN, 1);
    g.fillRect(9, 12, 9, 8);
    g.fillStyle(0xbae6fd, 1);
    g.fillRect(15, 13, 3, 6);

    // Rescue cross emblem on bow
    g.fillStyle(COLORS.BOAT_TRIM, 1);
    g.fillRect(21, 14, 2, 4);
    g.fillRect(20, 15, 4, 2);

    g.generateTexture('rescue-boat', 32, 32);
    g.destroy();
  }

  gridToWorld(x, y) {
    return {
      px: x * TILE_SIZE + TILE_SIZE / 2,
      py: y * TILE_SIZE + TILE_SIZE / 2
    };
  }

  updatePassengers(count) {
    this.passengers = count;
    this.badgeText.setText(`${count}/${this.maxCapacity}`);
    if (count >= this.maxCapacity) {
      this.badgeBg.setFillStyle(0x854d0e, 0.95);
      this.badgeBg.setStrokeStyle(1, 0xfbbf24);
      this.badgeText.setColor('#fef08a');
    } else if (count > 0) {
      this.badgeBg.setFillStyle(0x14532d, 0.92);
      this.badgeBg.setStrokeStyle(1, 0x4ade80);
      this.badgeText.setColor('#dcfce7');
    } else {
      this.badgeBg.setFillStyle(0x0f172a, 0.9);
      this.badgeBg.setStrokeStyle(1, 0x38bdf8);
      this.badgeText.setColor('#f8fafc');
    }
  }

  reset(gridX, gridY) {
    if (this.activeTween) {
      this.activeTween.stop();
      this.activeTween = null;
    }
    this.path = [];
    this.isMoving = false;
    this.gridX = gridX;
    this.gridY = gridY;
    const { px, py } = this.gridToWorld(gridX, gridY);
    this.container.setPosition(px, py);
    this.sprite.setAngle(0);
    this.updatePassengers(0);
  }

  /**
   * Starts moving along a list of {x, y} grid cells.
   * Calls onStep(cell) upon entering each cell and onComplete() at the end.
   */
  followPath(path, { onStep, onComplete } = {}) {
    if (!Array.isArray(path) || path.length === 0) {
      this.path = [];
      this.isMoving = false;
      onComplete?.();
      return;
    }

    this.path = [...path];
    this.onStep = onStep;
    this.onComplete = onComplete;

    if (!this.isMoving) {
      this.moveNextStep();
    }
  }

  stop() {
    this.path = [];
  }

  moveNextStep() {
    if (this.path.length === 0) {
      this.isMoving = false;
      this.activeTween = null;
      const done = this.onComplete;
      this.onComplete = null;
      done?.();
      return;
    }

    const next = this.path.shift();
    const dx = next.x - this.gridX;
    const dy = next.y - this.gridY;

    // Orient sprite toward movement direction
    if (dx > 0) this.sprite.setAngle(0);
    else if (dx < 0) this.sprite.setAngle(180);
    else if (dy > 0) this.sprite.setAngle(90);
    else if (dy < 0) this.sprite.setAngle(-90);

    const { px, py } = this.gridToWorld(next.x, next.y);
    this.isMoving = true;

    this.activeTween = this.scene.tweens.add({
      targets: this.container,
      x: px,
      y: py,
      duration: GAME_CONFIG.BOAT_MOVE_DURATION_MS,
      ease: 'Linear',
      onComplete: () => {
        this.gridX = next.x;
        this.gridY = next.y;
        const shouldContinue = this.onStep ? this.onStep(next) !== false : true;
        if (shouldContinue) {
          this.moveNextStep();
        } else {
          this.path = [];
          this.isMoving = false;
          this.activeTween = null;
        }
      }
    });
  }

  destroy() {
    if (this.activeTween) this.activeTween.stop();
    this.container.destroy();
  }
}
