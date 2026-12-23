import { getGameMode } from "#app/game-mode";
import { allMoves } from "#data/data-lists";
import { BiomeId } from "#enums/biome-id";
import { GameModes } from "#enums/game-modes";
import { MoveId } from "#enums/move-id";
import { SpeciesId } from "#enums/species-id";
import { endPractice, isPractice, setUpPractice } from "#pokelocke/practice";
import { isTownDue, peekNextPokelockeBattle } from "#pokelocke/run/run-progress";
import { GameManager } from "#test/framework/game-manager";
import { getPokemonSpecies } from "#utils/pokemon-utils";
import Phaser from "phaser";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

describe("Pokelocke practice", () => {
  let phaserGame: Phaser.Game;
  let game: GameManager;

  beforeAll(() => {
    phaserGame = new Phaser.Game({ type: Phaser.HEADLESS });
  });

  beforeEach(() => {
    game = new GameManager(phaserGame);
    game.scene.gameMode = getGameMode(GameModes.NUZLOCKE_ROGUELITE);
    game.scene.newArena(BiomeId.GRASS);
  });

  // Other test files may run in the same process, and they expect the game to save.
  afterEach(endPractice);

  const getTeam = () => game.scene.getPlayerParty().map(p => [p.species.speciesId, ...p.moveset.map(m => m.moveId)]);

  it.each([
    ["gym8", "gym-8", 60],
    ["elite4", "elite-four", 70],
  ] as const)("%s starts in town with a full team, and never saves", async (goal, nodeId, level) => {
    const { scene } = game;
    await setUpPractice(goal, "test");
    const session = scene.pokelocke!;
    expect(peekNextPokelockeBattle(session)!.node.id).toBe(nodeId);
    expect(isTownDue(session)).toBe(true);
    const party = scene.getPlayerParty();
    expect(party).toHaveLength(6);
    for (const pokemon of party) {
      expect(pokemon.level).toBe(level);
      expect(pokemon.moveset.length).toBeGreaterThan(1);
      expect(pokemon.getHeldItems()).toHaveLength(1);
    }
    expect(session.livingBox).toHaveLength(4);

    expect(isPractice()).toBe(true);
    scene.startPokelockePrep();
    const write = vi.spyOn(Storage.prototype, "setItem");
    const remove = vi.spyOn(Storage.prototype, "removeItem");
    await scene.gameData.saveAll(true, true);
    await scene.gameData.saveSystem();
    await scene.gameData.saveRunHistory(scene.gameData.getSessionSaveData(), false);
    await scene.gameData.tryClearSession(0);
    expect(write).not.toHaveBeenCalled();
    expect(remove).not.toHaveBeenCalled();
  });

  it("can make up a moveset with Retaliate before there is a battle", () => {
    const { scene } = game;
    scene.currentBattle = null!;
    const pokemon = scene.addPlayerPokemon(getPokemonSpecies(SpeciesId.STOUTLAND), 60);
    expect(() => allMoves[MoveId.RETALIATE].calculateBattlePower(pokemon, pokemon)).not.toThrow();
    expect(() => pokemon.generateAndPopulateMoveset()).not.toThrow();
  });

  it("repeats a team from its seed", async () => {
    await setUpPractice("gym8", "again");
    const first = getTeam();
    game.scene.getPlayerParty().length = 0;
    await setUpPractice("gym8", "again");
    expect(getTeam()).toEqual(first);
  });
});
