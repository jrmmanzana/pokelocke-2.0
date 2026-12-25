import { MAX_TERAS_PER_ARENA } from "#app/constants";
import { globalScene } from "#app/global-scene";
import { getTypeRgb } from "#data/type";
import { Button } from "#enums/buttons";
import { Command } from "#enums/command";
import { PokemonType } from "#enums/pokemon-type";
import { SpeciesFormKey } from "#enums/species-form-key";
import { UiMode } from "#enums/ui-mode";
import type { CommandPhase } from "#phases/command-phase";
import { chooseBattleForm, getBattleForms } from "#pokelocke/rules/battle-forms";
import { BATTLE_POWERS, getUsablePowers } from "#pokelocke/rules/battle-powers";
import { BattleButton, getButtonColor } from "#pokelocke/ui/battle-button";
import { getTypeName } from "#pokelocke/ui/menu";
import { PartyUiHandler, PartyUiMode } from "#ui/party-ui-handler";
import { UiHandler } from "#ui/ui-handler";
import type { Hotspot } from "#ui/utils/hotspots";
import { canTerastallize } from "#utils/pokemon-utils";
import i18next from "i18next";

const COMMANDS_X = 205;
const POWERS_X = -58;
const ROW_HEIGHT = 23;
const POWER_COLOR = 0x7850a8;
const COMMANDS = [
  { command: Command.FIGHT, key: "fight", color: 0xd04848 },
  { command: Command.BALL, key: "ball", color: 0xc88820 },
  { command: Command.POKEMON, key: "pokemon", color: 0x389858 },
  { command: Command.RUN, key: "run", color: 0x4878c8 },
] as const;

export class CommandUiHandler extends UiHandler {
  private commandsContainer: Phaser.GameObjects.Container;
  private buttons: Map<Command, BattleButton>;

  private question = "";
  /** Takes its place while the cursor is on the button for it. */
  private teraQuestion = "";

  protected fieldIndex = 0;
  protected cursor2 = 0;

  constructor() {
    super(UiMode.COMMAND);
  }

  setup() {
    const ui = this.getUi();

    this.commandsContainer = globalScene.add.container(COMMANDS_X, -46);
    this.commandsContainer.setName("commands");
    this.commandsContainer.setVisible(false);
    ui.add(this.commandsContainer);

    this.buttons = new Map(
      COMMANDS.map(({ command, key, color }, index) => [
        command,
        new BattleButton(
          (index % 2) * 57,
          index < 2 ? 0 : ROW_HEIGHT,
          55,
          21,
          i18next.t(`commandUiHandler:${key}`).toUpperCase(),
          color,
        ),
      ]),
    );
    for (const { command, shortLabel, icon } of Object.values(BATTLE_POWERS)) {
      const button = new BattleButton(POWERS_X, 0, 54, 21, shortLabel, POWER_COLOR);
      this.buttons.set(command, button.addIcon("items", icon, command === Command.Z_MOVE ? 0.7 : 0.5));
    }
    this.commandsContainer.add([...this.buttons.values()]);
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
    for (const { command } of Object.values(BATTLE_POWERS)) {
      this.buttons.get(command)?.setVisible(powers.includes(command));
    }
    powers.forEach((command, index) => {
      // One button is centred, two share the space, and three have to be flatter.
      const isTight = powers.length > 2;
      this.buttons
        .get(command)
        ?.resize(isTight ? 14 : 21)
        .setY(powers.length === 1 ? ROW_HEIGHT / 2 : index * (isTight ? 15 : ROW_HEIGHT));
    });

    const teraType = commandPhase.getPokemon().getTeraType();
    this.buttons
      .get(Command.TERA)
      ?.setColor(getButtonColor(getTypeRgb(teraType)))
      .setIconFrame(`${PokemonType[teraType].toLowerCase()}_tera_shard`);

    const pokemonName = commandPhase.getPokemon().getNameToRender({ prependFormName: false });
    this.question = i18next.t("commandUiHandler:actionMessage", { pokemonName });
    this.teraQuestion = `Terastallize into the\n${getTypeName(teraType)} type?`;
    const messageHandler = this.getUi().getMessageHandler();
    messageHandler.bg.setVisible(true);
    messageHandler.movesWindowContainer.setVisible(false);
    messageHandler.openCommandWindow(COMMANDS_X + (powers.length > 0 ? POWERS_X : 0));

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
          } else if (cursor >= Command.TERA && this.getPowers().indexOf(cursor) > 0) {
            success = this.setCursor(this.getPowers()[this.getPowers().indexOf(cursor) - 1]);
          }
          break;
        case Button.DOWN:
          if (cursor === Command.FIGHT || cursor === Command.BALL) {
            success = this.setCursor(cursor + 2);
          } else if (cursor >= Command.TERA && cursor !== this.getPowers().at(-1)) {
            success = this.setCursor(this.getPowers()[this.getPowers().indexOf(cursor) + 1]);
          }
          break;
        case Button.LEFT:
          if (cursor === Command.BALL || cursor === Command.RUN) {
            success = this.setCursor(cursor - 1);
          } else if ((cursor === Command.FIGHT || cursor === Command.POKEMON) && this.getPowers().length > 0) {
            const powers = this.getPowers();
            success = this.setCursor(cursor === Command.FIGHT ? powers[0] : powers.at(-1)!);
          }
          break;
        case Button.RIGHT:
          if (cursor === Command.FIGHT || cursor === Command.POKEMON) {
            success = this.setCursor(cursor + 1);
          } else if (cursor >= Command.TERA) {
            success = this.setCursor(Command.FIGHT);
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
    const top = globalScene.scaledCanvas.height + this.commandsContainer.y;
    return [...this.buttons]
      .filter(([, button]) => button.visible)
      .map(([command, { x, y, buttonWidth, buttonHeight }]) => ({
        x: this.commandsContainer.x + x,
        y: top + y,
        width: buttonWidth,
        height: buttonHeight,
        selected: this.getCursor() === command,
        select: () => this.setCursor(command),
      }));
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

  canTera(): boolean {
    const activePokemon = globalScene.getField()[this.fieldIndex];
    const currentTeras = globalScene.arena.playerTerasUsed;
    const canTera = activePokemon.isPlayer() && canTerastallize(activePokemon);
    const plannedTera = +(
      globalScene.currentBattle.preTurnCommands[0]?.command === Command.TERA && this.fieldIndex > 0
    );
    return canTera && currentTeras + plannedTera < MAX_TERAS_PER_ARENA;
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

    for (const [command, button] of this.buttons) {
      button.setSelected(command === cursor);
    }
    if (this.active) {
      const text = cursor === Command.TERA ? this.teraQuestion : this.question;
      this.getUi().getMessageHandler().showText(text, 0);
    }

    return changed;
  }

  clear(): void {
    super.clear();
    this.getUi().getMessageHandler().commandWindow.setVisible(false);
    this.commandsContainer.setVisible(false);
    this.getUi().getMessageHandler().clearText();
  }
}
