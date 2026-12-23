import { globalScene } from "#app/global-scene";
import { Phase } from "#app/phase";
import { SpeciesFormChangeMoveLearnedTrigger } from "#data/form-change-triggers";
import { UiMode } from "#enums/ui-mode";
import { PokemonMove } from "#moves/pokemon-move";
import { seeOff, welcome } from "#pokelocke/encounters/intro";
import { isCarriedOver } from "#pokelocke/rules/legacy-starters";
import { createInitialPokelockeSessionData } from "#pokelocke/run/run-generator";
import { type PickedStarter, StarterScreen } from "#pokelocke/ui/starter-screen";
import { SaveSlotUiMode } from "#ui/save-slot-select-ui-handler";
import { getPokemonSpecies } from "#utils/pokemon-utils";

const MAX_MOVES = 4;
const PERFECT_IVS = [31, 31, 31, 31, 31, 31];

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
    await welcome();
    const screen = new StarterScreen(globalScene.gameData.pokelocke);
    const starter = await screen.pick();
    screen.close();
    if (starter === null) {
      return this.returnToTitle();
    }

    globalScene.ui.setMode(UiMode.SAVE_SLOT, SaveSlotUiMode.SAVE, (slotId: number) => {
      if (slotId === -1) {
        return this.returnToTitle();
      }
      globalScene.sessionSlotId = slotId;
      void this.beginRun(starter);
    });
  }

  private returnToTitle(): void {
    globalScene.phaseManager.toTitleScreen();
    this.end();
  }

  private async beginRun({ speciesId, abilityIndex }: PickedStarter): Promise<void> {
    const session = createInitialPokelockeSessionData(globalScene.seed);
    session.caughtFamilies.push(speciesId);
    globalScene.pokelocke = session;
    globalScene.money = globalScene.gameMode.getStartingMoney();

    const isFromLastRun = isCarriedOver(globalScene.gameData.pokelocke, speciesId);
    const starter = globalScene.addPlayerPokemon(
      getPokemonSpecies(speciesId),
      globalScene.gameMode.getStartingLevel(),
      abilityIndex,
      0,
      undefined,
      false,
      0,
      isFromLastRun ? [...PERFECT_IVS] : undefined,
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
    await seeOff(session, starter, isFromLastRun);
    globalScene.phaseManager.pushNew("PokelockeTransitionPhase");
    this.end();
  }
}
