import { globalScene } from "#app/global-scene";
import { Phase } from "#app/phase";
import { SpeciesFormChangeMoveLearnedTrigger } from "#data/form-change-triggers";
import type { SpeciesId } from "#enums/species-id";
import { UiMode } from "#enums/ui-mode";
import type { PlayerPokemon } from "#field/pokemon";
import { PokemonMove } from "#moves/pokemon-move";
import { getCoopHost } from "#pokelocke/coop/coop-host";
import { shareStartingBag } from "#pokelocke/coop/owners";
import { shareEarnings } from "#pokelocke/coop/purse";
import { seeOff, welcome } from "#pokelocke/encounters/intro";
import { isCarriedOver } from "#pokelocke/rules/legacy-starters";
import { createInitialPokelockeSessionData } from "#pokelocke/run/run-generator";
import type { PokelockeSessionData } from "#pokelocke/run/run-state";
import { say } from "#pokelocke/ui/menu";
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
    const coopHost = getCoopHost();
    let partners: PickedStarter | null = null;
    if (coopHost) {
      partners = (await coopHost.pickStarter(starter.speciesId)) ?? (await this.pickForPartner(starter.speciesId));
      if (partners === null) {
        return this.returnToTitle();
      }
    }

    globalScene.ui.setMode(UiMode.SAVE_SLOT, SaveSlotUiMode.SAVE, (slotId: number) => {
      if (slotId === -1) {
        return this.returnToTitle();
      }
      globalScene.sessionSlotId = slotId;
      void this.beginRun(starter, partners);
    });
  }

  private returnToTitle(): void {
    globalScene.phaseManager.toTitleScreen();
    this.end();
  }

  private async pickForPartner(taken: SpeciesId): Promise<PickedStarter | null> {
    await say("Your friend isn't here, so pick their first Pokemon as well.");
    const screen = new StarterScreen(globalScene.gameData.pokelocke);
    let starter = await screen.pick();
    while (starter?.speciesId === taken) {
      await say("You already have that one. Pick another.");
      starter = await screen.pick();
    }
    screen.close();
    return starter;
  }

  private async beginRun(picked: PickedStarter, partners: PickedStarter | null): Promise<void> {
    const session = createInitialPokelockeSessionData(globalScene.seed);
    globalScene.pokelocke = session;
    globalScene.money = globalScene.gameMode.getStartingMoney();

    const system = globalScene.gameData.pokelocke;
    const isFromLastRun = isCarriedOver(system, picked.speciesId);
    const isSameAgain = system.lastStarter === picked.speciesId;
    system.lastStarter = picked.speciesId;
    const starter = await this.addStarter(session, picked, isFromLastRun);
    if (partners) {
      const { id } = await this.addStarter(session, partners, false);
      session.coop = { partnerIds: [id] };
      globalScene.money = shareEarnings(globalScene.money, session);
      shareStartingBag(session);
    }

    globalScene.startPokelockePrep();
    globalScene.arena.init();
    globalScene.sessionPlayTime = 0;
    globalScene.lastSavePlayTime = 0;
    globalScene.playBgm();
    await seeOff(session, starter, isFromLastRun, isSameAgain);
    globalScene.phaseManager.pushNew("PokelockeTransitionPhase");
    this.end();
  }

  private async addStarter(
    session: PokelockeSessionData,
    { speciesId, abilityIndex, isShiny }: PickedStarter,
    isPerfect: boolean,
  ): Promise<PlayerPokemon> {
    session.caughtFamilies.push(speciesId);
    const starter = globalScene.addPlayerPokemon(
      getPokemonSpecies(speciesId),
      globalScene.gameMode.getStartingLevel(),
      abilityIndex,
      0,
      undefined,
      isShiny,
      0,
      isPerfect ? [...PERFECT_IVS] : undefined,
    );
    // Being shiny is for looks only.
    starter.luck = 0;
    starter.setVisible(false);
    // Player Pokemon are created without moves
    const startingMoves = new Set(starter.getLevelMoves(1, true).map(([, moveId]) => moveId));
    starter.moveset = [...startingMoves].slice(-MAX_MOVES).map(moveId => new PokemonMove(moveId));
    globalScene.getPlayerParty().push(starter);
    await starter.loadAssets();
    globalScene.triggerPokemonFormChange(starter, SpeciesFormChangeMoveLearnedTrigger);
    return starter;
  }
}
