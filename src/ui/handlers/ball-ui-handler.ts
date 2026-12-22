import { globalScene } from "#app/global-scene";
import { getCatchChance, getPokeballName } from "#data/pokeball";
import { BattleType } from "#enums/battle-type";
import { Button } from "#enums/buttons";
import { Command } from "#enums/command";
import { TextStyle } from "#enums/text-style";
import { UiMode } from "#enums/ui-mode";
import type { CommandPhase } from "#phases/command-phase";
import { getPokelockePokeballQuantity } from "#pokelocke/items/pokeball-bag";
import { canThrowBallOnCurrentPokelockeRoute } from "#pokelocke/run/route-catch-ledger";
import { addTextObject, getTextStyleOptions } from "#ui/text";
import { UiHandler } from "#ui/ui-handler";
import { addWindow } from "#ui/ui-theme";
import { getScreenArea, type Hotspot } from "#ui/utils/hotspots";
import i18next from "i18next";

export class BallUiHandler extends UiHandler {
  private pokeballSelectContainer: Phaser.GameObjects.Container;
  private pokeballSelectBg: Phaser.GameObjects.NineSlice;
  private countsText: Phaser.GameObjects.Text;

  /** Pokelocke only: how likely the selected ball is to work, below the list. */
  private chanceText: Phaser.GameObjects.Text;

  private cursorObj: Phaser.GameObjects.Image | null;

  private scale = 0.1666666667;

  constructor() {
    super(UiMode.BALL);
  }

  setup() {
    const ui = this.getUi();

    this.scale = getTextStyleOptions(TextStyle.WINDOW).scale;

    let optionsTextContent = "";

    for (let pb = 0; pb < Object.keys(globalScene.pokeballCounts).length; pb++) {
      optionsTextContent += `${getPokeballName(pb)}\n`;
    }
    optionsTextContent += i18next.t("commandUiHandler:ballCancel");
    const optionsText = addTextObject(0, 0, optionsTextContent, TextStyle.WINDOW, { align: "right", maxLines: 6 });
    const optionsTextWidth = optionsText.displayWidth;
    this.pokeballSelectContainer = globalScene.add.container(
      globalScene.scaledCanvas.width - 51 - Math.max(64, optionsTextWidth),
      -49,
    );
    this.pokeballSelectContainer.setVisible(false);
    ui.add(this.pokeballSelectContainer);

    this.pokeballSelectBg = addWindow(0, 0, 50 + Math.max(64, optionsTextWidth), 32 + 480 * this.scale);
    this.pokeballSelectBg.setOrigin(0, 1);
    this.pokeballSelectContainer.add(this.pokeballSelectBg);
    this.pokeballSelectContainer.add(optionsText);
    optionsText.setOrigin(0, 0);
    optionsText.setPositionRelative(this.pokeballSelectBg, 42, 9);
    optionsText.setLineSpacing(this.scale * 72);

    this.countsText = addTextObject(0, 0, "", TextStyle.WINDOW, {
      maxLines: 5,
    });
    this.countsText.setPositionRelative(this.pokeballSelectBg, 18, 9);
    this.countsText.setLineSpacing(this.scale * 72);
    this.pokeballSelectContainer.add(this.countsText);

    // In the message window, which is empty while choosing a ball
    this.chanceText = addTextObject(this.pokeballSelectBg.width / 2, 24, "", TextStyle.WINDOW).setOrigin(0.5);
    this.pokeballSelectContainer.add(this.chanceText);

    this.setCursor(0);
  }

  show(args: any[]): boolean {
    super.show(args);

    this.updateCounts();
    this.pokeballSelectContainer.setVisible(true);
    this.setCursor(this.cursor);

    return true;
  }

  processInput(button: Button): boolean {
    const ui = this.getUi();

    let success = false;

    const pokeballTypeCount = Object.keys(globalScene.pokeballCounts).length;

    if (button === Button.ACTION || button === Button.CANCEL) {
      const commandPhase = globalScene.phaseManager.getCurrentPhase() as CommandPhase;
      success = true;
      if (button === Button.ACTION && this.cursor < pokeballTypeCount) {
        if (this.getBallCount(this.cursor)) {
          if (commandPhase.handleCommand(Command.BALL, this.cursor)) {
            globalScene.ui.setMode(UiMode.COMMAND, commandPhase.getFieldIndex());
            globalScene.ui.setMode(UiMode.MESSAGE);
            success = true;
          }
        } else {
          ui.playError();
        }
      } else {
        ui.setMode(UiMode.COMMAND, commandPhase.getFieldIndex());
        success = true;
      }
    } else {
      switch (button) {
        case Button.UP:
          success = this.setCursor(this.cursor ? this.cursor - 1 : pokeballTypeCount);
          break;
        case Button.DOWN:
          success = this.setCursor(this.cursor < pokeballTypeCount ? this.cursor + 1 : 0);
          break;
      }
    }

    if (success) {
      ui.playSelect();
    }

    return success;
  }

  override getHotspots(): Hotspot[] {
    const { x, y, width } = getScreenArea(this.pokeballSelectBg);
    return Array.from({ length: Object.keys(globalScene.pokeballCounts).length + 1 }, (_, index) => ({
      x,
      y: y + 8 + index * 16,
      width,
      height: 16,
      selected: this.cursor === index,
      select: () => this.setCursor(index),
    }));
  }

  updateCounts() {
    this.countsText.setText(
      Object.keys(globalScene.pokeballCounts)
        .map(Number)
        .map(pokeballType => this.getBallCount(pokeballType))
        .map(c => `×${c}`)
        .join("\n"),
    );
  }

  private getBallCount(pokeballType: number): number {
    if (globalScene.gameMode.isNuzlockeRoguelite) {
      return getPokelockePokeballQuantity(globalScene.pokelocke, pokeballType);
    }

    return globalScene.pokeballCounts[pokeballType] ?? 0;
  }

  private updateChance(): void {
    const isBall = this.cursor < Object.keys(globalScene.pokeballCounts).length;
    const target = globalScene.getEnemyField?.(true)[0];
    const isShown =
      isBall
      && !!target
      && globalScene.gameMode?.isNuzlockeRoguelite
      && globalScene.currentBattle?.battleType === BattleType.WILD
      && canThrowBallOnCurrentPokelockeRoute(globalScene.pokelocke);
    this.chanceText.setVisible(isShown);
    if (isShown) {
      const percent = Math.floor(getCatchChance(target, this.cursor) * 100);
      this.chanceText.setText(`Catch: ${percent < 1 ? "<1" : percent}%`);
    }
  }

  setCursor(cursor: number): boolean {
    const ret = super.setCursor(cursor);
    this.updateChance();

    if (!this.cursorObj) {
      this.cursorObj = globalScene.add.image(0, 0, "cursor");
      this.pokeballSelectContainer.add(this.cursorObj);
    }

    this.cursorObj.setScale(this.scale * 6);
    this.cursorObj.setPositionRelative(this.pokeballSelectBg, 12, 15 + (6 + this.cursor * 96) * this.scale);

    return ret;
  }

  clear() {
    super.clear();
    this.pokeballSelectContainer.setVisible(false);
    this.eraseCursor();
  }

  eraseCursor() {
    if (this.cursorObj) {
      this.cursorObj.destroy();
    }
    this.cursorObj = null;
  }
}
