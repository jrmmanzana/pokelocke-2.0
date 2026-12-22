import { AbilityId } from "#enums/ability-id";
import { BattlerIndex } from "#enums/battler-index";
import { Command } from "#enums/command";
import { MoveId } from "#enums/move-id";
import { MoveUseMode } from "#enums/move-use-mode";
import { SpeciesId } from "#enums/species-id";
import { Stat } from "#enums/stat";
import type { EnemyPokemon, PlayerPokemon } from "#field/pokemon";
import { createHeldItemModifier } from "#pokelocke/items/held-item-bridge";
import { createInitialPokelockeSessionData } from "#pokelocke/run/run-generator";
import { getPokelockeBattleSequence } from "#pokelocke/run/run-progress";
import { withVisibleInfo } from "#pokelocke/run/visible-info";
import { GameManager } from "#test/framework/game-manager";
import Phaser from "phaser";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

describe("Pokelocke bosses", () => {
  let phaserGame: Phaser.Game;
  let game: GameManager;

  beforeAll(() => {
    phaserGame = new Phaser.Game({ type: Phaser.HEADLESS });
  });

  beforeEach(() => {
    game = new GameManager(phaserGame);
    game.override
      .battleStyle("single")
      .ability(AbilityId.BALL_FETCH)
      .enemyAbility(AbilityId.BALL_FETCH)
      .startingLevel(50)
      .enemyLevel(50);
  });

  async function start(
    enemySpecies: SpeciesId,
    moves: MoveId[],
    playerSpecies: SpeciesId,
  ): Promise<[EnemyPokemon, PlayerPokemon]> {
    game.override.enemySpecies(enemySpecies).enemyMoveset(moves);
    await game.classicMode.startBattle(playerSpecies);
    const { scene } = game;
    scene.gameMode.isNuzlockeRoguelite = true;
    scene.pokelocke = createInitialPokelockeSessionData("boss");
    const sequence = getPokelockeBattleSequence(scene.pokelocke.generatedPlan);
    scene.pokelocke.progress.nextBattleIndex =
      sequence.findIndex(battle => battle.step.opponent?.threatBand === "boss") + 1;
    return [game.field.getEnemyPokemon(), game.field.getPlayerPokemon()];
  }

  /** The move picked with every possible roll of the dice, which has to be one and the same. */
  function pick(enemy: EnemyPokemon): MoveId {
    const picks = [0, 0.5, 0.99].map(roll => {
      vi.spyOn(game.scene, "randBattleSeedInt").mockImplementation((range, min = 0) => min + Math.floor(range * roll));
      return enemy.getNextMove().move;
    });
    expect(new Set(picks).size).toBe(1);
    return picks[0];
  }

  it.each([
    [
      "the super effective move",
      SpeciesId.STARMIE,
      [MoveId.SURF, MoveId.THUNDERBOLT, MoveId.PSYCHIC],
      SpeciesId.GYARADOS,
      MoveId.THUNDERBOLT,
    ],
    [
      "the move of its stronger stat",
      SpeciesId.MACHAMP,
      [MoveId.FOCUS_BLAST, MoveId.BRICK_BREAK],
      SpeciesId.SNORLAX,
      MoveId.BRICK_BREAK,
    ],
    [
      "the target's weaker defense",
      SpeciesId.MEW,
      [MoveId.BODY_SLAM, MoveId.HYPER_VOICE],
      SpeciesId.CLOYSTER,
      MoveId.HYPER_VOICE,
    ],
    [
      "no move the target is immune to",
      SpeciesId.GARCHOMP,
      [MoveId.EARTHQUAKE, MoveId.DRAGON_CLAW],
      SpeciesId.PIDGEOT,
      MoveId.DRAGON_CLAW,
    ],
    [
      "a single strong hit over one that needs a rest",
      SpeciesId.SNORLAX,
      [MoveId.GIGA_IMPACT, MoveId.BODY_SLAM],
      SpeciesId.SLOWBRO,
      MoveId.BODY_SLAM,
    ],
  ] as const)("always picks %s", async (_, species, moves, target, expected) => {
    const [enemy] = await start(species, [...moves], target);
    expect(pick(enemy)).toBe(expected);
  });

  it("takes a knockout with its most reliable move", async () => {
    const [enemy, player] = await start(
      SpeciesId.STARMIE,
      [MoveId.HYDRO_PUMP, MoveId.SURF, MoveId.THUNDER_WAVE, MoveId.RECOVER],
      SpeciesId.SNORLAX,
    );
    player.hp = 10;
    expect(pick(enemy)).toBe(MoveId.SURF);
  });

  it("strikes first when it would not survive to strike second", async () => {
    const [enemy, player] = await start(SpeciesId.SNORLAX, [MoveId.BODY_SLAM, MoveId.QUICK_ATTACK], SpeciesId.ALAKAZAM);
    expect(pick(enemy)).toBe(MoveId.BODY_SLAM);
    enemy.hp = 5;
    player.hp = 10;
    expect(pick(enemy)).toBe(MoveId.QUICK_ATTACK);
  });

  it("sets up only while it is safe", async () => {
    const [enemy] = await start(SpeciesId.SNORLAX, [MoveId.BODY_SLAM, MoveId.SWORDS_DANCE], SpeciesId.SHUCKLE);
    expect(pick(enemy)).toBe(MoveId.SWORDS_DANCE);
    enemy.setStatStage(Stat.ATK, 2);
    expect(pick(enemy)).toBe(MoveId.BODY_SLAM);
    enemy.setStatStage(Stat.ATK, 0);
    enemy.hp = Math.floor(enemy.getMaxHp() * 0.3);
    expect(pick(enemy)).toBe(MoveId.BODY_SLAM);
  });

  it("decides without exact stats, held items, hidden abilities or the player's choice", async () => {
    const [enemy, player] = await start(SpeciesId.MEW, [MoveId.BODY_SLAM, MoveId.PSYCHIC], SpeciesId.SNORLAX);
    const damage = () =>
      withVisibleInfo(() => player.getAttackDamage({ source: enemy, move: enemy.getMoveset()[1].getMove() }).damage);
    const before = damage();
    const { stats, hp } = player;

    game.scene.addModifier(createHeldItemModifier("assault-vest", player)!, true, false, false, true);
    player.stats = stats.map((stat, index) => (index === Stat.HP ? stat : stat * 3));
    game.override.ability(AbilityId.ICE_SCALES);
    const command = {
      command: Command.FIGHT,
      move: { move: MoveId.SPLASH, targets: [BattlerIndex.PLAYER], useMode: MoveUseMode.NORMAL },
    };
    game.scene.currentBattle.turnCommands[BattlerIndex.PLAYER] = command;

    expect(damage()).toBe(before);
    withVisibleInfo(() => {
      expect(player.getHeldItems()).toHaveLength(0);
      expect(game.scene.currentBattle.turnCommands[BattlerIndex.PLAYER]).toBeNull();
    });
    // Everything is back in place afterwards.
    expect(player.getHeldItems()).toHaveLength(1);
    expect(player.hp).toBe(hp);
    expect(player.stats[Stat.DEF]).toBe(stats[Stat.DEF] * 3);
    expect(game.scene.currentBattle.turnCommands[BattlerIndex.PLAYER]).toBe(command);
  });

  it("never holds a second item, not even a stolen one", async () => {
    const [enemy, player] = await start(SpeciesId.MEW, [MoveId.THIEF], SpeciesId.SNORLAX);
    const item = createHeldItemModifier("leftovers", player)!;
    game.scene.addModifier(item, true, false, false, true);
    void game.scene.addEnemyModifier(createHeldItemModifier("life-orb", enemy)!, true, true);
    expect(game.scene.tryTransferHeldItemModifier(item, enemy, false)).toBe(false);
    expect(enemy.getHeldItems()).toHaveLength(1);
    expect(player.getHeldItems()).toHaveLength(1);
  });
});
