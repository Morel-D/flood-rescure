import Phaser from "phaser";

export default class GameScene extends Phaser.Scene {
  constructor() {
    super("GameScene");
  }

  create() {
    this.add.text(350, 300, "Flood Rescue", {
      fontSize: "32px",
      color: "#ffffff",
    });
  }
}