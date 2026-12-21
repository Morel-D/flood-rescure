import Phaser from "phaser";
import GameScene from "./game/GameScene";

const config = {
  type: Phaser.AUTO,

  width: 1000,
  height: 650,

  backgroundColor: "#1e293b",

  scene: [GameScene],

  physics: {
    default: "arcade",
    arcade: {
      debug: false,
    },
  },
};

export default config;