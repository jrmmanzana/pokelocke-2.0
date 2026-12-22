import { MAX_TERAS_PER_ARENA } from "#app/constants";
import { globalScene } from "#app/global-scene";
import { getTypeRgb } from "#data/type";
import { Button } from "#enums/buttons";
import { Command } from "#enums/command";
import { PokemonType } from "#enums/pokemon-type";
import { SpeciesFormKey } from "#enums/species-form-key";
import { TextStyle } from "#enums/text-style";
import { UiMode } from "#enums/ui-mode";
import type { CommandPhase } from "#phases/command-phase";
import { chooseBattleForm, getBattleForms } from "#pokelocke/rules/battle-forms";
import { BATTLE_POWERS, getUsablePowers } from "#pokelocke/rules/battle-powers";
import { PartyUiHandler, PartyUiMode } from "#ui/party-ui-handler";
import { addTextObject } from "#ui/text";
import { UiHandler } from "#ui/ui-handler";
import { getScreenArea, type Hotspot } from "#ui/utils/hotspots";
import { canTerastallize } from "#utils/pokemon-utils";
import i18next from "i18next";

export class CommandUiHandler extends UiHandler {
  private commandsContainer: Phaser.GameObjects.Container;
  private cursorObj: Phaser.GameObjects.Image | null;

  private teraButton: Phaser.GameObjects.Sprite;
  /** Buttons of the other special powers. */
  private powerButtons: Map<Command, Phaser.GameObjects.Image>;

  protected fieldIndex = 0;
  protected cursor2 = 0;

  constructor() {
    super(UiMode.COMMAND);
  }

  setup() {
    const ui = this.getUi();
    const commands = [
      i18next.t("commandUiHandler:fight"),
      i18next.t("commandUiHandler:ball"),
      i18next.t("commandUiHandler:pokemon"),
      i18next.t("commandUiHandler:run"),
    ];

    this.commandsContainer = globalScene.add.container(217, -38.7);
    this.commandsContainer.setName("commands");
    this.commandsContainer.setVisible(false);
    ui.add(this.commandsContainer);

    this.teraButton = globalScene.add.sprite(-32, 15, "button_tera");
    this.teraButton.setName("terastallize-button");
    this.teraButton.setScale(1.3);
    this.teraButton.setFrame("fire");
    this.teraButton.setPipeline(globalScene.spritePipeline, {
      tone: [0.0, 0.0, 0.0, 0.0],
      ignoreTimeTint: true,
      teraColor: getTypeRgb(PokemonType.FIRE),
      isTerastallized: false,
    });
    this.commandsContainer.add(this.teraButton);

    this.powerButtons = new Map(
      Object.values(BATTLE_POWERS)
        .filter(({ command }) => command !== Command.TERA)
        .map(({ command, icon }) => [command, globalScene.add.image(-32, 15, "items", icon).setVisible(false)]),
    );
    this.commandsContainer.add([...this.powerButtons.values()]);

    for (let c = 0; c < commands.length; c++) {
      const commandText = addTextObject(
        c % 2 === 0 ? 0 : 55.8,
        c < 2 ? 0 : 16,
        commands[c],
        TextStyle.WINDOW_BATTLE_COMMAND,
      );
      commandText.setName(commands[c]);
      this.commandsContainer.add(commandText);
    }
  }

  show(args: any[]): boolean {
    super.show(args);

    this.fieldIndex = args.length > 0 ? (args[0] as number) : 0;

    this.commandsContainer.setVisible(true);

    let commandPhase: CommandPhase;
    const currentPhase = globalScene.phaseManager.getCurrentPhase();
    if (currentPhase.is("CommandPhase")) {
      commandPhase = currentPhase;
    } else {
      commandPhase = globalScene.phaseManager.getStandbyPhase() as CommandPhase;
    }

    const powers = this.getPowers();
    if (this.getCursor() >= Command.TERA && !powers.includes(this.getCursor())) {
      this.setCursor(Command.FIGHT);
    }
    for (const [command, button] of this.powerButtons) {
      button.setVisible(powers.includes(command));
    }
    // One button has the space to itself, two share it.
    const isShared = powers.length > 1;
    powers.forEach((command, index) => {
      const button = command === Command.TERA ? this.teraButton : this.powerButtons.get(command);
      button?.setY(isShared ? 5 + index * 21 : 15);
    });
    this.teraButton.setScale(isShared ? 0.9 : 1.3);

    if (this.canTera()) {
      this.teraButton.setVisible(true);
      this.teraButton.setFrame(PokemonType[globalScene.getField()[this.fieldIndex].getTeraType()].toLowerCase());
    } else {
      this.teraButton.setVisible(false);
    }
    this.toggleTeraButton();

    const pokemonName = commandPhase.getPokemon().getNameToRender({ prependFormName: false });
    const messageHandler = this.getUi().getMessageHandler();
    messageHandler.bg.setVisible(true);
    messageHandler.commandWindow.setVisible(true);
    messageHandler.movesWindowContainer.setVisible(false);
    messageHandler.message.setWordWrapWidth(powers.length > 0 ? 910 : 1110);
    messageHandler.showText(i18next.t("commandUiHandler:actionMessage", { pokemonName }), 0);

    if (this.getCursor() === Command.POKEMON) {
      this.setCursor(Command.FIGHT);
    } else {
      this.setCursor(this.getCursor());
    }

    return true;
  }

  processInput(button: Button): boolean {
    const ui = this.getUi();

    let success = false;

    const cursor = this.getCursor();

    if (button === Button.CANCEL || button === Button.ACTION) {
      if (button === Button.ACTION) {
        switch (cursor) {
          // Fight
          case Command.FIGHT:
            ui.setMode(UiMode.FIGHT, (globalScene.phaseManager.getCurrentPhase() as CommandPhase).getFieldIndex());
            success = true;
            break;
          // Ball
          case Command.BALL:
            ui.setModeWithoutClear(UiMode.BALL);
            success = true;
            break;
          // Pokemon
          case Command.POKEMON:
            ui.setMode(
              UiMode.PARTY,
              PartyUiMode.SWITCH,
              (globalScene.phaseManager.getCurrentPhase() as CommandPhase).getPokemon().getFieldIndex(),
              null,
              PartyUiHandler.FilterNonFainted,
            );
            success = true;
            break;
          // Run
          case Command.RUN:
            (globalScene.phaseManager.getCurrentPhase() as CommandPhase).handleCommand(Command.RUN, 0);
            success = true;
            break;
          case Command.TERA:
          case Command.Z_MOVE:
            ui.setMode(UiMode.FIGHT, this.fieldIndex, cursor);
            success = true;
            break;
          case Command.MEGA:
          case Command.DYNAMAX:
            this.openBattleForms(cursor);
            success = true;
            break;
        }
      } else {
        (globalScene.phaseManager.getCurrentPhase() as CommandPhase).cancel();
      }
    } else {
      switch (button) {
        case Button.UP:
          if (cursor === Command.POKEMON || cursor === Command.RUN) {
            success = this.setCursor(cursor - 2);
          } else if (cursor >= Command.TERA && cursor === this.getPowers()[1]) {
            success = this.selectCommand(this.getPowers()[0]);
          }
          break;
        case Button.DOWN:
          if (cursor === Command.FIGHT || cursor === Command.BALL) {
            success = this.setCursor(cursor + 2);
          } else if (cursor >= Command.TERA && this.getPowers().length > 1 && cursor === this.getPowers()[0]) {
            success = this.selectCommand(this.getPowers()[1]);
          }
          break;
        case Button.LEFT:
          if (cursor === Command.BALL || cursor === Command.RUN) {
            success = this.setCursor(cursor - 1);
          } else if ((cursor === Command.FIGHT || cursor === Command.POKEMON) && this.getPowers().length > 0) {
            const powers = this.getPowers();
            success = this.selectCommand(cursor === Command.FIGHT ? powers[0] : powers.at(-1)!);
          }
          break;
        case Button.RIGHT:
          if (cursor === Command.FIGHT || cursor === Command.POKEMON) {
            success = this.setCursor(cursor + 1);
          } else if (cursor >= Command.TERA) {
            success = this.selectCommand(Command.FIGHT);
          }
          break;
      }
    }

    if (success) {
      ui.playSelect();
    }

    return success;
  }

  override getHotspots(): Hotspot[] {
    const { x, y } = this.commandsContainer;
    const top = globalScene.scaledCanvas.height + y;
    const hotspots: Hotspot[] = [Command.FIGHT, Command.BALL, Command.POKEMON, Command.RUN].map(command => ({
      x: x - 10 + (command % 2) * 56,
      y: top + (command >= 2 ? 16 : 0),
      width: 56,
      height: 16,
      selected: this.getCursor() === command,
      select: () => this.selectCommand(command),
    }));
    if (this.canTera()) {
      hotspots.push({
        ...getScreenArea(this.teraButton),
        selected: this.getCursor() === Command.TERA,
        select: () => this.selectCommand(Command.TERA),
      });
    }
    for (const command of this.getPowers()) {
      const button = this.powerButtons.get(command);
      if (button) {
        hotspots.push({
          ...getScreenArea(button),
          selected: this.getCursor() === command,
          select: () => this.selectCommand(command),
        });
      }
    }
    return hotspots;
  }

  /** The special powers that are ready to use. */
  private getPowers(): Command[] {
    const pokemon = globalScene.getField()[this.fieldIndex];
    const others = pokemon?.isPlayer() ? getUsablePowers(pokemon) : [];
    return [...(this.canTera() ? [Command.TERA] : []), ...others];
  }

  /** Pick a move to go with the new form, after picking the form if there are two. */
  private openBattleForms(command: Command.MEGA | Command.DYNAMAX): void {
    const ui = this.getUi();
    const { fieldIndex } = this;
    const pokemon = globalScene.getPlayerField()[fieldIndex];
    const forms = getBattleForms(pokemon, command === Command.MEGA ? "mega" : "dynamax");
    if (forms.length < 2) {
      ui.setMode(UiMode.FIGHT, fieldIndex, command);
      return;
    }
    const options = forms.map(form => ({
      label: form.formKey === SpeciesFormKey.MEGA_X ? "Mega X" : "Mega Y",
      handler: () => {
        chooseBattleForm(pokemon, form);
        ui.setMode(UiMode.FIGHT, fieldIndex, command);
        return true;
      },
    }));
    const back = {
      label: "Back",
      handler: () => {
        ui.setMode(UiMode.COMMAND, fieldIndex);
        return true;
      },
    };
    ui.setMode(UiMode.OPTION_SELECT, { options: [...options, back] });
  }

  private selectCommand(command: Command): boolean {
    const changed = this.setCursor(command);
    if (this.canTera()) {
      this.toggleTeraButton();
    }
    return changed;
  }

  canTera(): boolean {
    const activePokemon = globalScene.getField()[this.fieldIndex];
    const currentTeras = globalScene.arena.playerTerasUsed;
    const canTera = activePokemon.isPlayer() && canTerastallize(activePokemon);
    const plannedTera = +(
      globalScene.currentBattle.preTurnCommands[0]?.command === Command.TERA && this.fieldIndex > 0
    );
    return canTera && currentTeras + plannedTera < MAX_TERAS_PER_ARENA;
  }

  toggleTeraButton() {
    this.teraButton.setPipeline(globalScene.spritePipeline, {
      tone: [0.0, 0.0, 0.0, 0.0],
      ignoreTimeTint: true,
      teraColor: getTypeRgb(globalScene.getField()[this.fieldIndex].getTeraType()),
      isTerastallized: this.getCursor() === Command.TERA,
    });
  }

  getCursor(): number {
    return this.fieldIndex ? this.cursor2 : this.cursor;
  }

  setCursor(cursor: number): boolean {
    const changed = this.getCursor() !== cursor;
    if (changed) {
      if (this.fieldIndex) {
        this.cursor2 = cursor;
      } else {
        this.cursor = cursor;
      }
    }

    if (!this.cursorObj) {
      this.cursorObj = globalScene.add.image(0, 0, "cursor");
      this.commandsContainer.add(this.cursorObj);
    }

    for (const [command, button] of this.powerButtons) {
      button.setAlpha(command === cursor ? 1 : 0.65).setScale(command === cursor ? 1.1 : 0.85);
    }
    if (cursor >= Command.TERA) {
      this.cursorObj.setVisible(false);
    } else {
      this.cursorObj.setPosition(-5 + (cursor % 2 === 1 ? 56 : 0), 8 + (cursor >= 2 ? 16 : 0));
      this.cursorObj.setVisible(true);
    }

    return changed;
  }

  clear(): void {
    super.clear();
    this.getUi().getMessageHandler().commandWindow.setVisible(false);
    this.commandsContainer.setVisible(false);
    this.getUi().getMessageHandler().clearText();
    this.eraseCursor();
  }

  eraseCursor(): void {
    if (this.cursorObj) {
      this.cursorObj.destroy();
    }
    this.cursorObj = null;
  }
}
