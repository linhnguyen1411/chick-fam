import Phaser from "phaser";

export class ChickenScene extends Phaser.Scene {
  static KEY = "ChickenScene";

  constructor() {
    super(ChickenScene.KEY);
  }

  create(): void {
    this.cameras.main.setBackgroundColor("#384f23");
    this.add.text(24, 24, "Chicken Detail Scene", { color: "#f5fff0", fontSize: "24px" });
    this.add.text(24, 56, "Press ESC to return", { color: "#dbeccf", fontSize: "14px" });
    this.input.keyboard?.on("keydown-ESC", () => this.scene.start("MainScene"));
  }
}

