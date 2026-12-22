import { globalScene } from "#app/global-scene";
import { BattlePhase } from "#phases/battle-phase";

export class NewBattlePhase extends BattlePhase {
  public readonly phaseName = "NewBattlePhase";
  /** Whether everything that happens between two Pokelocke battles has been dealt with. */
  private readonly pokelockeReady: boolean;

  constructor(pokelockeReady = false) {
    super();
    this.pokelockeReady = pokelockeReady;
  }

  start() {
    super.start();

    globalScene.phaseManager.removeAllPhasesOfType("NewBattlePhase");

    // Every way a battle can end leads here, so this is where Pokelocke runs take over.
    if (globalScene.gameMode.isNuzlockeRoguelite && !this.pokelockeReady) {
      globalScene.phaseManager.unshiftNew("PokelockeTransitionPhase");
      return this.end();
    }

    globalScene.newBattle();
    if (globalScene.gameMode.isNuzlockeRoguelite && !globalScene.pokelockeStaged) {
      globalScene.pokelockeStaged = true;
      globalScene.phaseManager.pushNew("EncounterPhase");
    }

    this.end();
  }
}
