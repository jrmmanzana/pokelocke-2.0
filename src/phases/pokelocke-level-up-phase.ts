import { globalScene } from "#app/global-scene";
import { initMoveAnim, loadMoveAnimAssets } from "#data/battle-anims";
import { allMoves } from "#data/data-lists";
import { getLevelTotalExp } from "#data/exp";
import type { MoveId } from "#enums/move-id";
import type { SpeciesId } from "#enums/species-id";
import { PlayerPartyMemberPokemonPhase } from "#phases/player-party-member-pokemon-phase";
import { noteNewMove } from "#pokelocke/rules/move-pool";
import { say } from "#pokelocke/ui/menu";

const MAX_MOVES = 4;

/**
 * Trains one party member straight to a level in town, evolving on the way.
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
      const { learned, available } = this.collectMoves(pokemon.getLevelMoves(previousLevel + 1).map(([, id]) => id));
      const learnedText = learned.length > 0 ? `$It learned ${learned.join(", ")}!` : "";
      const availableText = available.length > 0 ? `$New moves available: ${available.join(", ")}.` : "";
      await say(`${pokemon.getNameToRender()} grew to Lv. ${this.targetLevel}!${learnedText}${availableText}`);
    }

    // The player cancelled the last evolution if the species did not change.
    const evolution = speciesId === this.evolvedFrom || pokemon.pauseEvolutions ? null : pokemon.getEvolution();
    if (evolution) {
      phaseManager.unshiftNew("EvolutionPhase", pokemon, evolution, this.targetLevel);
      phaseManager.unshiftNew("PokelockeLevelUpPhase", this.partyMemberIndex, this.targetLevel, speciesId);
    }
    this.end();
  }

  /** Fill empty move slots, and note the other moves so that they can be swapped in at the PC. */
  private collectMoves(moveIds: readonly MoveId[]): { learned: string[]; available: string[] } {
    const pokemon = this.getPlayerPokemon();
    const learned: string[] = [];
    const available: string[] = [];
    for (const moveId of new Set(moveIds)) {
      if (pokemon.moveset.some(move => move.moveId === moveId)) {
        continue;
      }
      if (pokemon.moveset.length < MAX_MOVES) {
        pokemon.setMove(pokemon.moveset.length, moveId);
        void initMoveAnim(moveId).then(() => loadMoveAnimAssets([moveId], true));
        learned.push(allMoves[moveId].name);
      } else {
        noteNewMove(globalScene.pokelocke!, pokemon.id, moveId);
        available.push(allMoves[moveId].name);
      }
    }
    return { learned, available };
  }
}
