import Phaser from "phaser";

export class MarketScene extends Phaser.Scene {
  static KEY = "MarketScene";

  constructor() {
    super(MarketScene.KEY);
  }

  create(): void {
    this.cameras.main.setBackgroundColor("#3c3046");
    this.add.text(24, 24, "Market Scene", { color: "#f5fff0", fontSize: "24px" });
    this.add.text(24, 56, "Press ESC to return", { color: "#d9cce5", fontSize: "14px" });
    window.dispatchEvent(new CustomEvent("scene:active", { detail: { key: MarketScene.KEY } }));
    this.input.keyboard?.on("keydown-ESC", () => this.scene.start("MainScene"));

    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      window.dispatchEvent(new CustomEvent("scene:active", { detail: { key: "MainScene" } }));
    });
  }
}

