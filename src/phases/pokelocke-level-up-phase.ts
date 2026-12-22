import { globalScene } from "#app/global-scene";
import { getLevelTotalExp } from "#data/exp";
import type { SpeciesId } from "#enums/species-id";
import { PlayerPartyMemberPokemonPhase } from "#phases/player-party-member-pokemon-phase";
import { say } from "#pokelocke/ui/menu";

/**
 * Trains one party member straight to a level in town, learning moves and evolving on the way.
 * Queues itself again after an evolution, because a single training session can span two of them.
 */
export class PokelockeLevelUpPhase extends PlayerPartyMemberPokemonPhase {
  public readonly phaseName = "PokelockeLevelUpPhase";
  private readonly targetLevel: number;
  /** The species before the evolution that queued this phase, if any. */
  private readonly evolvedFrom: SpeciesId | undefined;

  constructor(partyMemberIndex: number, targetLevel: number, evolvedFrom?: SpeciesId) {
    super(partyMemberIndex);
    this.targetLevel = targetLevel;
    this.evolvedFrom = evolvedFrom;
  }

  public override start(): void {
    super.start();
    void this.run();
  }

  private async run(): Promise<void> {
    const { phaseManager } = globalScene;
    const pokemon = this.getPlayerPokemon();
    const { speciesId } = pokemon.species;
    const previousLevel = pokemon.level;

    if (previousLevel < this.targetLevel) {
      pokemon.level = this.targetLevel;
      pokemon.exp = getLevelTotalExp(this.targetLevel, pokemon.species.growthRate);
      pokemon.calculateStats();
      await pokemon.updateInfo(true);
      globalScene.playSound("level_up_fanfare");
      await say(`${pokemon.getNameToRender()} trained up to Lv. ${this.targetLevel}!`);
      for (const [, moveId] of pokemon.getLevelMoves(previousLevel + 1)) {
        phaseManager.unshiftNew("LearnMovePhase", this.partyMemberIndex, moveId);
      }
    }

    // The player cancelled the last evolution if the species did not change.
    const evolution = speciesId === this.evolvedFrom || pokemon.pauseEvolutions ? null : pokemon.getEvolution();
    if (evolution) {
      phaseManager.unshiftNew("EvolutionPhase", pokemon, evolution, this.targetLevel);
      phaseManager.unshiftNew("PokelockeLevelUpPhase", this.partyMemberIndex, this.targetLevel, speciesId);
    }
    this.end();
  }
}
