import Phaser from 'phaser';
import { phaserConfig } from './config.js';
import { HUD } from './ui/HUD.js';
import { AIAdvisor } from './ui/AIAdvisor.js';

/**
 * Application entry point (Developer 1).
 * Connects Phaser GameScene with the DOM HUD and AIAdvisor panels.
 */
const game = new Phaser.Game(phaserConfig);

function getActiveScene() {
  return game.scene.getScene('GameScene');
}

const hud = new HUD('hud-container', {
  onStart: (level) => getActiveScene()?.startMission(level),
  onRestart: (level) => getActiveScene()?.restartMission(level),
  onDifficultyChange: (level) => getActiveScene()?.setDifficulty(level),
  onDismissAlert: (id) => getActiveScene()?.dismissAlert(id)
});

const aiAdvisor = new AIAdvisor('ai-advisor-container', {
  onAccept: () => getActiveScene()?.acceptAIRecommendation(),
  onIgnore: () => getActiveScene()?.ignoreAIRecommendation()
});

game.events.once('ready', () => {
  const scene = getActiveScene();
  if (!scene) return;

  scene.setStateChangeListener((state) => {
    hud.update(state);
    aiAdvisor.update(state);
  });
});
