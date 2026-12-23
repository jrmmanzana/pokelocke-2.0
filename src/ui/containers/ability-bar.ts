import { globalScene } from "#app/global-scene";
import { TextStyle } from "#enums/text-style";
import { addTextObject } from "#ui/text";
import i18next from "i18next";

/** Room for the name of the Pokemon and that of the ability. */
const HEIGHT = 30;
const MIN_WIDTH = 80;
const PADDING = 9;
/** How far the bar goes past the edge of the screen that it comes from, to hide its corners there. */
const BLEED = 6;
const BASE_Y = -116;

/** Slides in from the side of a Pokemon whose ability does something. It is as wide as its text. */
export class AbilityBar extends Phaser.GameObjects.Container {
  private bar: Phaser.GameObjects.NineSlice;
  private text: Phaser.GameObjects.Text;
  private player = true;
  private shown = false;
  private barWidth = MIN_WIDTH;

  constructor() {
    super(globalScene, 0, BASE_Y);
  }

  setup(): this {
    this.bar = globalScene.add
      .nineslice(0, 0, "namebox", globalScene.windowType, MIN_WIDTH + BLEED, HEIGHT, 8, 8, 8, 8)
      .setOrigin(0);
    this.text = addTextObject(PADDING, HEIGHT / 2, "", TextStyle.MESSAGE, { fontSize: "72px" }).setOrigin(0, 0.5);
    this.add([this.bar, this.text]);
    return this.setVisible(false).setX(this.getHiddenX());
  }

  public override setVisible(value: boolean): this {
    this.shown = value;
    return super.setVisible(value);
  }

  private getShownX(): number {
    return this.player ? 0 : globalScene.scaledCanvas.width - this.barWidth;
  }

  private getHiddenX(): number {
    return this.player ? -this.barWidth : globalScene.scaledCanvas.width;
  }

  private slide(config: { x: number; duration: number; ease: string; hold?: number }): Promise<void> {
    return new Promise(resolve => {
      globalScene.tweens.add({ targets: this, ...config, onComplete: () => resolve() });
    });
  }

  public async showAbility(pokemonName: string, abilityName: string, passive = false, player = true): Promise<void> {
    const content = i18next.t("fightUiHandler:abilityFlyInText", {
      pokemonName,
      passive: passive ? i18next.t("fightUiHandler:passive") : "",
      abilityName,
    });
    this.text.setText(
      content
        .split("\n")
        .map(line => line.trim())
        .join("\n"),
    );
    const isNew = !this.shown || player !== this.player;
    this.player = player;
    this.barWidth = Math.max(MIN_WIDTH, Math.ceil(this.text.displayWidth) + PADDING * 2);
    this.bar.setSize(this.barWidth + BLEED, HEIGHT).setX(player ? -BLEED : 0);
    if (isNew) {
      this.setX(this.getHiddenX());
    }

    const isDouble = globalScene.currentBattle.double;
    this.setY(BASE_Y + (player ? (isDouble ? 14 : 0) : isDouble ? -28 : -14));
    globalScene.fieldUI.bringToTop(this);
    this.setVisible(true);
    return this.slide({ x: this.getShownX(), duration: 500, ease: "Sine.easeOut", hold: 1000 });
  }

  public async hide(): Promise<void> {
    await this.slide({ x: this.getHiddenX(), duration: 200, ease: "Sine.easeIn" });
    this.setVisible(false);
  }

  public isVisible(): boolean {
    return this.shown;
  }
}
