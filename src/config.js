import Phaser from 'phaser';
import { CANVAS_SIZE } from './shared/constants.js';
import { GameScene } from './game/GameScene.js';

/**
 * Phaser 3 game configuration.
 */
export const phaserConfig = {
  type: Phaser.AUTO,
  parent: 'game-container',
  width: CANVAS_SIZE,
  height: CANVAS_SIZE,
  backgroundColor: '#0d2137',
  pixelArt: true,
  roundPixels: true,
  scene: [GameScene]
};
