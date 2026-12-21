import { COLORS, TILE_SIZE, URGENCY_LEVELS } from '../shared/constants.js';

/**
 * Survivor group entity wrapper for Phaser (Developer 1).
 * Renders pixel-art stranded survivors on a small makeshift raft/island
 * with urgency pulse indicator and remaining count badge.
 */
export class Survivor {
  constructor(scene, groupData) {
    this.scene = scene;
    this.id = groupData.id;
    this.gridX = groupData.x;
    this.gridY = groupData.y;
    this.urgency = groupData.urgency;

    Survivor.ensureTexture(scene);

    const px = groupData.x * TILE_SIZE + TILE_SIZE / 2;
    const py = groupData.y * TILE_SIZE + TILE_SIZE / 2;
    this.container = scene.add.container(px, py).setDepth(10);

    // Pulsing urgency ring underneath the group
    const ringColor = Survivor.getUrgencyColor(groupData.urgency);
    this.ring = scene.add.circle(0, 0, 17, ringColor, 0.16);
    this.ring.setStrokeStyle(2, ringColor, 0.9);

    // Survivor pixel-art sprite
    this.sprite = scene.add.image(0, 0, 'survivor-group');

    // Remaining survivor count badge
    this.countBg = scene.add.rectangle(-13, -13, 18, 14, 0x0f172a, 0.92);
    this.countBg.setStrokeStyle(1, ringColor);
    this.countText = scene.add
      .text(-13, -13, String(groupData.remaining), {
        fontFamily: 'monospace',
        fontSize: '10px',
        color: '#fef08a',
        fontStyle: 'bold'
      })
      .setOrigin(0.5);

    // Flood-risk indicator badge (populated when Dev 2 sets floodRisk > 0)
    this.riskBadge = scene.add
      .text(13, -13, '!', {
        fontFamily: 'monospace',
        fontSize: '11px',
        color: '#f87171',
        backgroundColor: '#450a0a',
        padding: { x: 2, y: 0 },
        fontStyle: 'bold'
      })
      .setOrigin(0.5)
      .setVisible(false);

    // Checkmark shown once fully rescued
    this.rescuedMark = scene.add
      .text(0, 0, '✓', {
        fontFamily: 'monospace',
        fontSize: '18px',
        color: '#4ade80',
        fontStyle: 'bold'
      })
      .setOrigin(0.5)
      .setVisible(false);

    this.container.add([
      this.ring,
      this.sprite,
      this.countBg,
      this.countText,
      this.riskBadge,
      this.rescuedMark
    ]);

    this.pulseTween = scene.tweens.add({
      targets: this.ring,
      scale: 1.18,
      alpha: 0.4,
      duration: groupData.urgency === URGENCY_LEVELS.CRITICAL ? 650 : 1000,
      yoyo: true,
      repeat: -1,
      ease: 'Sine.easeInOut'
    });
  }

  static getUrgencyColor(urgency) {
    if (urgency === URGENCY_LEVELS.CRITICAL) return COLORS.URGENCY_CRITICAL;
    if (urgency === URGENCY_LEVELS.HIGH) return COLORS.URGENCY_HIGH;
    return COLORS.URGENCY_MEDIUM;
  }

  static ensureTexture(scene) {
    if (scene.textures.exists('survivor-group')) return;
    const g = scene.make.graphics({ x: 0, y: 0, add: false });

    // Wooden raft / rooftop platform (28x28)
    g.fillStyle(0x92400e, 1);
    g.fillRect(4, 14, 20, 10);
    g.fillStyle(0xb45309, 1);
    g.fillRect(5, 15, 18, 4);
    g.fillRect(5, 20, 18, 3);

    // Person 1 (left, orange life vest)
    g.fillStyle(0xfde68a, 1);
    g.fillRect(8, 8, 4, 4); // head
    g.fillStyle(0xf97316, 1);
    g.fillRect(7, 12, 6, 6); // vest
    g.fillStyle(0xfde68a, 1);
    g.fillRect(6, 9, 1, 4); // waving arm

    // Person 2 (right, yellow/blue vest)
    g.fillStyle(0xfed7aa, 1);
    g.fillRect(16, 7, 4, 4); // head
    g.fillStyle(0x38bdf8, 1);
    g.fillRect(15, 11, 6, 6); // shirt
    g.fillStyle(0xfed7aa, 1);
    g.fillRect(21, 8, 1, 4); // waving arm

    // Distress flag pole
    g.fillStyle(0xe2e8f0, 1);
    g.fillRect(13, 3, 2, 12);
    g.fillStyle(0xef4444, 1);
    g.fillRect(15, 3, 6, 4);

    g.generateTexture('survivor-group', 28, 28);
    g.destroy();
  }

  /**
   * Syncs visual display with latest WorldState survivor group data.
   */
  sync(groupData) {
    this.countText.setText(String(groupData.remaining));
    this.updateRiskIndicator(groupData.floodRisk ?? 0);

    if (groupData.rescued || groupData.remaining <= 0) {
      this.ring.setVisible(false);
      this.sprite.setVisible(false);
      this.countBg.setVisible(false);
      this.countText.setVisible(false);
      this.riskBadge.setVisible(false);
      this.rescuedMark.setVisible(true);
      this.pulseTween?.pause();
    } else {
      this.ring.setVisible(true);
      this.sprite.setVisible(true);
      this.countBg.setVisible(true);
      this.countText.setVisible(true);
      this.rescuedMark.setVisible(false);
      this.pulseTween?.resume();
    }
  }

  /**
   * Ready for Dev 2 flood-risk prediction values (0..1).
   */
  updateRiskIndicator(riskLevel) {
    this.riskBadge.setVisible(riskLevel >= 0.5);
  }

  destroy() {
    this.pulseTween?.stop();
    this.container.destroy();
  }
}
