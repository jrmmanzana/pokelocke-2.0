import { globalScene } from "#app/global-scene";
import { Phase } from "#app/phase";
import { SpeciesFormChangeMoveLearnedTrigger } from "#data/form-change-triggers";
import type { SpeciesId } from "#enums/species-id";
import { UiMode } from "#enums/ui-mode";
import { PokemonMove } from "#moves/pokemon-move";
import { getStarterOptions, type PokelockeStarterOption, STARTER_UNLOCKS } from "#pokelocke/rules/legacy-starters";
import { createInitialPokelockeSessionData } from "#pokelocke/run/run-generator";
import { choose, confirmChoice, getTypeName, InfoPanel } from "#pokelocke/ui/menu";
import { SaveSlotUiMode } from "#ui/save-slot-select-ui-handler";
import { getPokemonSpecies } from "#utils/pokemon-utils";

const SOURCE_NOTES: Record<PokelockeStarterOption["source"], string> = {
  legacy: "Carried over from your last run",
  unlocked: "Permanently unlocked",
  base: "Always available",
};

const MAX_MOVES = 4;

/** Starter selection for a new Pokelocke run. */
export class PokelockeStarterPhase extends Phase {
  public readonly phaseName = "PokelockeStarterPhase";
  private sprite: Phaser.GameObjects.Sprite | null = null;
  private panel: InfoPanel | null = null;
  private previewed: SpeciesId | null = null;

  public override start(): void {
    super.start();
    // Picking a save slot reverts to the menu below it, which would otherwise bring the title menu back.
    globalScene.ui.resetModeChain();
    globalScene.playBgm("menu");
    void this.run();
  }

  private async run(): Promise<void> {
    const speciesId = await this.chooseStarter();
    this.clearPreview();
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

  private async chooseStarter(): Promise<SpeciesId | null> {
    const system = globalScene.gameData.pokelocke;
    while (true) {
      const speciesId = await choose<SpeciesId | null>("Choose your partner for this run.", [
        ...getStarterOptions(system).map(option => ({
          label: `${getPokemonSpecies(option.speciesId).getName()}${option.source === "base" ? "" : " *"}`,
          value: option.speciesId,
          onHover: () => void this.preview(option),
        })),
        { label: "Back", value: null, onHover: () => this.clearPreview() },
      ]);
      if (speciesId === null || (await confirmChoice(`Begin with ${getPokemonSpecies(speciesId).getName()}?`))) {
        return speciesId;
      }
    }
  }

  private async preview({ speciesId, source }: PokelockeStarterOption): Promise<void> {
    this.clearPreview();
    this.previewed = speciesId;
    const species = getPokemonSpecies(speciesId);
    const remaining = STARTER_UNLOCKS.filter(
      unlock => !globalScene.gameData.pokelocke.permanentStarterUnlocks.includes(unlock.speciesId),
    );
    this.panel = new InfoPanel([
      species.getName(),
      [species.type1, species.type2]
        .filter(type => type !== null)
        .map(getTypeName)
        .join(" / "),
      SOURCE_NOTES[source],
      ...(remaining.length > 0
        ? [`Next unlock: ${getPokemonSpecies(remaining[0].speciesId).getName()}`, `  ${remaining[0].description}`]
        : []),
    ]);

    await species.loadAssets(false, 0, false, 0, true);
    if (this.previewed !== speciesId) {
      return;
    }
    this.sprite = globalScene.add.sprite(90, -56, species.getSpriteKey(false, 0, false, 0)).setOrigin(0.5, 1);
    globalScene.ui.add(this.sprite);
    this.sprite.play(species.getSpriteKey(false, 0, false, 0));
  }

  private clearPreview(): void {
    this.previewed = null;
    this.panel?.destroy();
    this.panel = null;
    this.sprite?.destroy();
    this.sprite = null;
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
