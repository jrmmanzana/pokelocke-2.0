import { allMoves } from "#data/data-lists";
import { AbilityId } from "#enums/ability-id";
import { MoveId } from "#enums/move-id";
import { MoveResult } from "#enums/move-result";
import { SpeciesId } from "#enums/species-id";
import { Stat } from "#enums/stat";
import { StatusEffect } from "#enums/status-effect";
import type { Pokemon } from "#field/pokemon";
import { createHeldItemModifier } from "#pokelocke/items/held-item-bridge";
import { getHeldItemRestriction } from "#pokelocke/items/held-item-effects";
import { GameManager } from "#test/framework/game-manager";
import { NumberHolder } from "#utils/common";
import Phaser from "phaser";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

/** Every number here is the main series' one, as of generation 9. */
describe("Pokelocke held items in battle", () => {
  let phaserGame: Phaser.Game;
  let game: GameManager;

  beforeAll(() => {
    phaserGame = new Phaser.Game({ type: Phaser.HEADLESS });
  });

  beforeEach(() => {
    game = new GameManager(phaserGame);
    game.override
      .battleStyle("single")
      .criticalHits(false)
      .ability(AbilityId.BALL_FETCH)
      .enemyAbility(AbilityId.BALL_FETCH)
      .enemySpecies(SpeciesId.SNORLAX)
      .enemyMoveset(MoveId.SPLASH)
      .startingLevel(50)
      .enemyLevel(50);
  });

  function give(pokemon: Pokemon, itemId: string): void {
    const modifier = createHeldItemModifier(itemId, pokemon)!;
    expect(modifier, itemId).not.toBeNull();
    if (pokemon.isPlayer()) {
      game.scene.addModifier(modifier, true, false, false, true);
    } else {
      void game.scene.addEnemyModifier(modifier, true, true);
    }
  }

  async function start(...species: SpeciesId[]): Promise<[Pokemon, Pokemon]> {
    await game.classicMode.startBattle(...((species.length > 0 ? species : [SpeciesId.SNORLAX]) as [SpeciesId]));
    game.scene.gameMode.isNuzlockeRoguelite = true;
    return [game.field.getPlayerPokemon(), game.field.getEnemyPokemon()];
  }

  const damage = (source: Pokemon, target: Pokemon, moveId: MoveId) =>
    target.getAttackDamage({ source, move: allMoves[moveId], simulated: true }).damage;

  it.each([
    ["choice-band", Stat.ATK],
    ["choice-specs", Stat.SPATK],
    ["choice-scarf", Stat.SPD],
    ["assault-vest", Stat.SPDEF],
  ] as const)("%s multiplies its stat by 1.5", async (itemId, stat) => {
    const [player] = await start();
    const before = player.getEffectiveStat(stat);
    give(player, itemId);
    expect(player.getEffectiveStat(stat)).toBe(Math.floor(before * 1.5));
  });

  it.each([
    ["life-orb", MoveId.BODY_SLAM, 1.3],
    ["muscle-band", MoveId.BODY_SLAM, 1.1],
    ["wise-glasses", MoveId.BODY_SLAM, 1],
    ["wise-glasses", MoveId.HYPER_VOICE, 1.1],
    ["expert-belt", MoveId.BODY_SLAM, 1],
    ["expert-belt", MoveId.AURA_SPHERE, 1.2],
    ["silk-scarf", MoveId.BODY_SLAM, 1.2],
  ] as const)("%s changes the damage of move %i by a factor of %f", async (itemId, moveId, factor) => {
    const [player, enemy] = await start();
    const before = damage(player, enemy, moveId);
    give(player, itemId);
    expect(damage(player, enemy, moveId) / before).toBeCloseTo(factor, 1);
  });

  it("Life Orb costs a tenth of the holder's HP per attack, and nothing for status moves", async () => {
    game.override.moveset([MoveId.TACKLE, MoveId.SPLASH]);
    const [player] = await start();
    give(player, "life-orb");
    game.move.select(MoveId.SPLASH);
    await game.toNextTurn();
    expect(player.hp).toBe(player.getMaxHp());
    game.move.select(MoveId.TACKLE);
    await game.toNextTurn();
    expect(player.getInverseHp()).toBe(Math.floor(player.getMaxHp() / 10));
  });

  it("Focus Sash saves the holder once, and only from full HP", async () => {
    game.override.moveset(MoveId.SPLASH);
    const [player] = await start();
    give(player, "focus-sash");
    player.damageAndUpdate(9999);
    expect(player.hp).toBe(1);
    expect(player.getHeldItems()).toHaveLength(0);
  });

  it("Rocky Helmet takes a sixth from attackers that make contact", async () => {
    game.override.moveset([MoveId.TACKLE, MoveId.SWIFT]);
    const [player, enemy] = await start();
    give(enemy, "rocky-helmet");
    game.move.select(MoveId.SWIFT);
    await game.toNextTurn();
    expect(player.hp).toBe(player.getMaxHp());
    game.move.select(MoveId.TACKLE);
    await game.toNextTurn();
    expect(player.getInverseHp()).toBe(Math.floor(player.getMaxHp() / 6));
  });

  it("Weakness Policy raises both attacks by two stages, once", async () => {
    game.override.moveset(MoveId.ROCK_SMASH).enemyLevel(100);
    const [, enemy] = await start(SpeciesId.MAGIKARP);
    give(enemy, "weakness-policy");
    game.move.select(MoveId.ROCK_SMASH);
    await game.toNextTurn();
    expect(enemy.getStatStage(Stat.ATK)).toBe(2);
    expect(enemy.getStatStage(Stat.SPATK)).toBe(2);
    expect(enemy.getHeldItems()).toHaveLength(0);
  });

  it("Black Sludge heals Poison types and hurts others", async () => {
    game.override.moveset(MoveId.SPLASH);
    const [player, enemy] = await start(SpeciesId.MUK);
    give(player, "black-sludge");
    give(enemy, "black-sludge");
    player.hp = 50;
    game.move.select(MoveId.SPLASH);
    await game.toNextTurn();
    expect(player.hp).toBe(50 + Math.floor(player.getMaxHp() / 16));
    expect(enemy.getInverseHp()).toBe(Math.floor(enemy.getMaxHp() / 8));
  });

  it("Choice items lock the first move until the holder switches out", async () => {
    game.override.moveset([MoveId.TACKLE, MoveId.SWIFT]);
    const [player] = await start(SpeciesId.SNORLAX, SpeciesId.MUK);
    give(player, "choice-band");
    expect(getHeldItemRestriction(player, MoveId.SWIFT)).toBeNull();
    game.move.select(MoveId.TACKLE);
    await game.toNextTurn();
    expect(player.isMoveSelectable(MoveId.SWIFT)[0]).toBe(false);
    expect(player.isMoveSelectable(MoveId.TACKLE)[0]).toBe(true);
    game.doSwitchPokemon(1);
    await game.toNextTurn();
    game.doSwitchPokemon(1);
    await game.toNextTurn();
    expect(player.isMoveSelectable(MoveId.SWIFT)[0]).toBe(true);
  });

  it("Assault Vest forbids status moves", async () => {
    game.override.moveset([MoveId.TACKLE, MoveId.SPLASH]);
    const [player] = await start();
    give(player, "assault-vest");
    expect(player.isMoveSelectable(MoveId.SPLASH)[0]).toBe(false);
    expect(player.isMoveSelectable(MoveId.TACKLE)[0]).toBe(true);
  });

  it("Sitrus Berry is eaten at half HP, before the turn is over", async () => {
    game.override.moveset(MoveId.SPLASH).enemyMoveset(MoveId.FALSE_SWIPE).enemyLevel(1);
    const [player] = await start();
    give(player, "sitrus-berry");
    player.hp = Math.floor(player.getMaxHp() / 2) + 1;
    game.move.select(MoveId.SPLASH);
    await game.phaseInterceptor.to("MoveEndPhase");
    await game.phaseInterceptor.to("MoveEndPhase");
    await game.phaseInterceptor.to("PokemonHealPhase");
    expect(player.hp).toBeGreaterThan(player.getMaxHp() / 2);
    expect(player.getHeldItems()).toHaveLength(0);
  });

  it("Lum Berry cures a status before the holder has to move", async () => {
    game.override.moveset(MoveId.TACKLE).enemyMoveset(MoveId.SPORE).enemySpecies(SpeciesId.NINJASK);
    const [player] = await start();
    give(player, "lum-berry");
    game.move.select(MoveId.TACKLE);
    await game.toEndOfTurn();
    expect(player.status?.effect ?? StatusEffect.NONE).toBe(StatusEffect.NONE);
    expect(player.getLastXMoves(1)[0].move).toBe(MoveId.TACKLE);
    expect(player.getLastXMoves(1)[0].result).toBe(MoveResult.SUCCESS);
  });

  it("Leftovers restore a sixteenth of the HP every turn", async () => {
    game.override.moveset(MoveId.SPLASH);
    const [player] = await start();
    give(player, "leftovers");
    player.hp = 50;
    game.move.select(MoveId.SPLASH);
    await game.toNextTurn();
    expect(player.hp).toBe(50 + Math.floor(player.getMaxHp() / 16));
  });

  it("Quick Claw works 20% of the time, and Wide Lens multiplies accuracy by 1.1", async () => {
    const [player] = await start();
    const claw = createHeldItemModifier("quick-claw", player)!;
    const roll = vi.spyOn(player, "randBattleSeedInt");
    expect(
      [0, 1, 2, 9].map(
        value => (roll.mockReturnValueOnce(value), player.removeTag("BYPASS_SPEED" as any), claw.apply(player)),
      ),
    ).toEqual([true, true, false, false]);

    const accuracy = new NumberHolder(70);
    createHeldItemModifier("wide-lens", player)!.apply(player, accuracy);
    expect(accuracy.value).toBe(77);
  });
});
