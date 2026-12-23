import { getGameMode } from "#app/game-mode";
import { BattleType } from "#enums/battle-type";
import { BiomeId } from "#enums/biome-id";
import { GameModes } from "#enums/game-modes";
import { SpeciesId } from "#enums/species-id";
import { createInitialPokelockeSessionData } from "#pokelocke/run/run-generator";
import { GameManager } from "#test/framework/game-manager";
import { getPokemonSpecies } from "#utils/pokemon-utils";
import Phaser from "phaser";
import { describe, expect, it, vi } from "vitest";

describe("Pokelocke experience", () => {
  it("goes to everyone who is standing and below the level cap", () => {
    const { scene } = new GameManager(new Phaser.Game({ type: Phaser.HEADLESS }));
    scene.gameMode = getGameMode(GameModes.NUZLOCKE_ROGUELITE);
    scene.pokelocke = createInitialPokelockeSessionData("exp");
    scene.newArena(BiomeId.GRASS);
    const cap = scene.pokelocke.currentLevelCap;
    const add = (species: SpeciesId, level: number) => {
      const pokemon = scene.addPlayerPokemon(getPokemonSpecies(species), level);
      scene.getPlayerParty().push(pokemon);
      return pokemon;
    };
    add(SpeciesId.BULBASAUR, cap - 5);
    add(SpeciesId.CHARMANDER, cap);
    add(SpeciesId.SQUIRTLE, cap - 5).hp = 0;
    const rookie = add(SpeciesId.PIDGEY, cap - 5);
    vi.spyOn(scene, "currentBattle", "get").mockReturnValue({
      battleType: BattleType.TRAINER,
      playerParticipantIds: new Set<number>(),
    } as typeof scene.currentBattle);

    const queue = vi.spyOn(scene.phaseManager, "unshiftNew").mockImplementation(() => {});
    scene.applyPartyExp(100, true);
    expect(queue.mock.calls).toEqual([
      ["ShowPartyExpBarPhase", 0, 375],
      ["ShowPartyExpBarPhase", 3, 375],
    ]);

    // No amount of it goes past the cap
    rookie.addExp(1_000_000);
    expect(rookie.level).toBe(cap);
  });
});
