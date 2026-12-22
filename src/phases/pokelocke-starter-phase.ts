import { globalScene } from "#app/global-scene";
import { Phase } from "#app/phase";
import { SpeciesFormChangeMoveLearnedTrigger } from "#data/form-change-triggers";
import type { SpeciesId } from "#enums/species-id";
import { UiMode } from "#enums/ui-mode";
import { PokemonMove } from "#moves/pokemon-move";
import { chooseCarryOver, isCarryOverUndecided } from "#pokelocke/rules/legacy-starters";
import { createInitialPokelockeSessionData } from "#pokelocke/run/run-generator";
import { ListScreen } from "#pokelocke/ui/list-screen";
import { confirmChoice } from "#pokelocke/ui/menu";
import { StarterScreen } from "#pokelocke/ui/starter-screen";
import { SaveSlotUiMode } from "#ui/save-slot-select-ui-handler";
import { getPokemonSpecies } from "#utils/pokemon-utils";

const MAX_MOVES = 4;

/** Starter selection for a new Pokelocke run. */
export class PokelockeStarterPhase extends Phase {
  public readonly phaseName = "PokelockeStarterPhase";

  public override start(): void {
    super.start();
    // Picking a save slot reverts to the menu below it, which would otherwise bring the title menu back.
    globalScene.ui.resetModeChain();
    globalScene.playBgm("menu");
    void this.run();
  }

  private async run(): Promise<void> {
    await this.settleCarryOver();
    const screen = new StarterScreen(globalScene.gameData.pokelocke);
    const speciesId = await screen.pick();
    screen.close();
    if (speciesId === null) {
      return this.returnToTitle();
    }

    globalScene.ui.setMode(UiMode.SAVE_SLOT, SaveSlotUiMode.SAVE, (slotId: number) => {
      if (slotId === -1) {
        return this.returnToTitle();
      }
      globalScene.sessionSlotId = slotId;
      void this.beginRun(speciesId);
    });
  }

  /** Only one Pokemon comes along from the last run, so the player has to choose. */
  private async settleCarryOver(): Promise<void> {
    const system = globalScene.gameData.pokelocke;
    if (!isCarryOverUndecided(system)) {
      return;
    }
    const picker = new ListScreen<SpeciesId>({
      name: "carry-over",
      title: "Last run's catches",
      colors: { page: 0x389078, stripe: 0x449c84, panel: 0x185848 },
      tabs: [
        {
          name: "Pick one",
          icon: "pb",
          empty: "",
          entries: () =>
            system.previousRunLegacyStarterOptions.map(speciesId => ({
              label: getPokemonSpecies(speciesId).name,
              value: speciesId,
              description: "Only one of these joins your starter list for the next run. Which one should it be?",
              species: { id: speciesId },
            })),
        },
      ],
    });
    while (isCarryOverUndecided(system)) {
      const speciesId = await picker.ask();
      if (speciesId === null) {
        // The choice stays open until the next new game.
        break;
      }
      if (await confirmChoice(`Bring ${getPokemonSpecies(speciesId).name} along?`)) {
        chooseCarryOver(system, speciesId);
      }
    }
    picker.close();
  }

  private returnToTitle(): void {
    globalScene.phaseManager.toTitleScreen();
    this.end();
  }

  private async beginRun(speciesId: SpeciesId): Promise<void> {
    const session = createInitialPokelockeSessionData(globalScene.seed);
    session.caughtFamilies.push(speciesId);
    globalScene.pokelocke = session;
    globalScene.money = globalScene.gameMode.getStartingMoney();

    const starter = globalScene.addPlayerPokemon(
      getPokemonSpecies(speciesId),
      globalScene.gameMode.getStartingLevel(),
      0,
      0,
      undefined,
      false,
      0,
    );
    starter.setVisible(false);
    // Player Pokemon are created without moves
    const startingMoves = new Set(starter.getLevelMoves(1, true).map(([, moveId]) => moveId));
    starter.moveset = [...startingMoves].slice(-MAX_MOVES).map(moveId => new PokemonMove(moveId));
    globalScene.getPlayerParty().push(starter);
    await starter.loadAssets();
    globalScene.triggerPokemonFormChange(starter, SpeciesFormChangeMoveLearnedTrigger);

    globalScene.startPokelockePrep();
    globalScene.arena.init();
    globalScene.sessionPlayTime = 0;
    globalScene.lastSavePlayTime = 0;
    globalScene.playBgm();
    globalScene.phaseManager.pushNew("PokelockeTransitionPhase");
    this.end();
  }
}
