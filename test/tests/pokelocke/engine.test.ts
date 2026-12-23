import { getGameMode } from "#app/game-mode";
import { BattleType } from "#enums/battle-type";
import { BiomeId } from "#enums/biome-id";
import { GameModes } from "#enums/game-modes";
import { SpeciesId } from "#enums/species-id";
import * as Modifier from "#modifiers/modifier";
import { createHeldItemModifier } from "#pokelocke/items/held-item-bridge";
import { POKELOCKE_ITEM_CATALOG } from "#pokelocke/items/item-catalog";
import { createPlannedEnemy, getCurrentPokelockeBattle } from "#pokelocke/run/battle-setup";
import { createInitialPokelockeSessionData } from "#pokelocke/run/run-generator";
import { getPokelockeBattleSequence } from "#pokelocke/run/run-progress";
import { ModifierData as PersistentModifierData } from "#system/modifier-data";
import { GameManager } from "#test/framework/game-manager";
import { getPokemonSpecies } from "#utils/pokemon-utils";
import Phaser from "phaser";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";

describe("Pokelocke engine hooks", () => {
  let phaserGame: Phaser.Game;
  let game: GameManager;

  beforeAll(() => {
    phaserGame = new Phaser.Game({ type: Phaser.HEADLESS });
  });

  beforeEach(() => {
    game = new GameManager(phaserGame);
    const { scene } = game;
    scene.gameMode = getGameMode(GameModes.NUZLOCKE_ROGUELITE);
    scene.pokelocke = createInitialPokelockeSessionData("engine");
    scene.newArena(BiomeId.GRASS);
    scene.startPokelockePrep();
  });

  it("starts battles from the plan, with the planned trainer and levels", () => {
    const { scene } = game;
    const sequence = getPokelockeBattleSequence(scene.pokelocke!.generatedPlan).slice(1);
    // The rival
    scene.newBattle();

    const wild = scene.newBattle();
    expect(wild.battleType).toBe(BattleType.WILD);
    expect(wild.enemyLevels).toEqual([sequence[0].step.wildLevel]);

    const trainer = scene.newBattle();
    const plan = sequence[1].step.opponent!;
    expect(trainer.battleType).toBe(BattleType.TRAINER);
    expect(trainer.double).toBe(false);
    expect(trainer.trainer?.config.trainerType).toBe(plan.trainerType);
    expect(trainer.enemyLevels).toEqual(plan.team.map(member => member.level));
  });

  it("creates the same enemies each time a battle is loaded", () => {
    const { scene } = game;
    scene.newBattle();
    const battle = getCurrentPokelockeBattle()!;
    const first = createPlannedEnemy(battle, 0);
    const second = createPlannedEnemy(battle, 0);
    expect(second.species.speciesId).toBe(first.species.speciesId);
    expect(second.level).toBe(first.level);
  });

  it("rerolls wild Pokemon whose family is already owned", () => {
    const { scene } = game;
    // The rival
    scene.newBattle();
    scene.newBattle();
    const battle = getCurrentPokelockeBattle()!;
    const original = createPlannedEnemy(battle, 0).species.getRootSpeciesId(true);

    scene.pokelocke!.caughtFamilies.push(original);
    expect(createPlannedEnemy(battle, 0).species.getRootSpeciesId(true)).not.toBe(original);
  });

  it("never gives enemies boss health bars and caps levels at the plan's cap", () => {
    const { scene } = game;
    expect(scene.getEncounterBossSegments(200, 100, getPokemonSpecies(SpeciesId.MEWTWO))).toBe(0);
    expect(scene.gameMode.isBoss(10)).toBe(false);
    expect(scene.getMaxExpLevel()).toBe(scene.pokelocke!.currentLevelCap);
  });

  it("saves no battle while in town, so that loading returns to town", () => {
    const { scene } = game;
    const data = scene.gameData.getSessionSaveData();
    expect(data.pokelocke?.progress.inPrep).toBe(true);
    expect(data.enemyParty).toEqual([]);
    expect(data.trainer).toBeNull();
  });

  it.each(
    Object.keys(POKELOCKE_ITEM_CATALOG).filter(id => POKELOCKE_ITEM_CATALOG[id].category === "heldItem"),
  )("keeps %s through saving and loading", itemId => {
    const pokemon = game.scene.addPlayerPokemon(getPokemonSpecies(SpeciesId.EEVEE), 20);
    game.scene.getPlayerParty().push(pokemon);
    const modifier = createHeldItemModifier(itemId, pokemon)!;

    const saved = JSON.parse(JSON.stringify(new PersistentModifierData(modifier, true)));
    const loaded = new PersistentModifierData(saved, true).toModifier(Modifier[saved.className]);
    expect(loaded).not.toBeNull();
    expect(loaded!.match(modifier)).toBe(true);
  });

  it("gets the whole run back from a saved session", () => {
    const { scene } = game;
    scene.newBattle();
    const data = scene.gameData.getSessionSaveData();
    const json = JSON.stringify(data, (_, value) => (typeof value === "bigint" ? value.toString() : value));
    expect(scene.gameData.parseSessionData(json).pokelocke).toEqual(scene.pokelocke);
  });

  it("leaves other modes alone", () => {
    const { scene } = game;
    scene.gameMode = getGameMode(GameModes.CLASSIC);
    expect(getCurrentPokelockeBattle()).toBeNull();
    expect(scene.gameMode.isBoss(10)).toBe(true);
    expect(scene.getMaxExpLevel()).not.toBe(scene.pokelocke!.currentLevelCap);
  });
});
