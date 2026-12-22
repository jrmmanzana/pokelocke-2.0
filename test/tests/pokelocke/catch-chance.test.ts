import { getGameMode } from "#app/game-mode";
import { getCatchChance } from "#data/pokeball";
import { Status } from "#data/status-effect";
import { GameModes } from "#enums/game-modes";
import { PokeballType } from "#enums/pokeball";
import { SpeciesId } from "#enums/species-id";
import { StatusEffect } from "#enums/status-effect";
import { GameManager } from "#test/framework/game-manager";
import { getPokemonSpecies } from "#utils/pokemon-utils";
import Phaser from "phaser";
import { describe, expect, it } from "vitest";

describe("Pokelocke catch chance", () => {
  const game = new GameManager(new Phaser.Game({ type: Phaser.HEADLESS }));
  game.scene.gameMode = getGameMode(GameModes.NUZLOCKE_ROGUELITE);
  const create = (species: SpeciesId) => game.scene.addPlayerPokemon(getPokemonSpecies(species), 30);

  it("rises for a weakened Rotom, a better ball and a status", () => {
    const rotom = create(SpeciesId.ROTOM);
    const full = getCatchChance(rotom, PokeballType.GREAT_BALL);
    expect(full).toBeGreaterThan(0.2);
    expect(full).toBeLessThan(0.3);
    rotom.hp = Math.ceil(rotom.getMaxHp() / 10);
    const weak = getCatchChance(rotom, PokeballType.GREAT_BALL);
    expect(weak).toBeGreaterThan(0.4);
    expect(getCatchChance(rotom, PokeballType.ULTRA_BALL)).toBeGreaterThan(weak);
    rotom.status = new Status(StatusEffect.SLEEP);
    expect(getCatchChance(rotom, PokeballType.GREAT_BALL)).toBeGreaterThan(0.7);
    expect(getCatchChance(rotom, PokeballType.MASTER_BALL)).toBe(1);
  });

  it("is certain for something that is easy to catch", () => {
    const caterpie = create(SpeciesId.CATERPIE);
    caterpie.hp = 1;
    expect(getCatchChance(caterpie, PokeballType.ULTRA_BALL)).toBe(1);
  });
});
