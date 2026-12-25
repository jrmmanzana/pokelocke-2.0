import { AbilityId } from "#enums/ability-id";
import { ArenaTagSide } from "#enums/arena-tag-side";
import { ArenaTagType } from "#enums/arena-tag-type";
import { MoveId } from "#enums/move-id";
import { MoveResult } from "#enums/move-result";
import { MoveUseMode } from "#enums/move-use-mode";
import { SpeciesId } from "#enums/species-id";
import { StatusEffect } from "#enums/status-effect";
import { TrainerSlot } from "#enums/trainer-slot";
import { WeatherType } from "#enums/weather-type";
import type { EnemyPokemon, PlayerPokemon } from "#field/pokemon";
import { PokemonMove } from "#moves/pokemon-move";
import { pickSwitch } from "#pokelocke/run/boss-moves";
import { getWeatherUse } from "#pokelocke/run/boss-strategy";
import { TYPICAL_ERROR } from "#pokelocke/run/judgement";
import type { PlaystyleId } from "#pokelocke/run/playstyles";
import { createInitialPokelockeSessionData } from "#pokelocke/run/run-generator";
import { getPokelockeBattleSequence } from "#pokelocke/run/run-progress";
import { withVisibleInfo } from "#pokelocke/run/visible-info";
import { GameManager } from "#test/framework/game-manager";
import { getPokemonSpecies } from "#utils/pokemon-utils";
import Phaser from "phaser";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

describe("Pokelocke bosses with a plan", () => {
  // These are about what bosses make of their estimates, not about how good those are.
  const typicalError = { ...TYPICAL_ERROR };
  afterAll(() => void Object.assign(TYPICAL_ERROR, typicalError));

  let phaserGame: Phaser.Game;
  let game: GameManager;
  let enemy: EnemyPokemon;
  let player: PlayerPokemon;

  beforeAll(() => {
    Object.assign(TYPICAL_ERROR, { worst: 0, best: 0 });
    phaserGame = new Phaser.Game({ type: Phaser.HEADLESS });
  });

  beforeEach(() => {
    game = new GameManager(phaserGame);
    game.override
      .battleStyle("single")
      .ability(AbilityId.BALL_FETCH)
      .enemyAbility(AbilityId.BALL_FETCH)
      .startingLevel(60)
      .enemyLevel(60);
  });

  async function start(
    enemySpecies: SpeciesId,
    moves: MoveId[],
    playerSpecies: SpeciesId,
    bench: [SpeciesId, MoveId[]][] = [],
  ): Promise<void> {
    game.override.enemySpecies(enemySpecies).enemyMoveset(moves);
    await game.classicMode.startBattle(playerSpecies, SpeciesId.PIDGEOT, SpeciesId.LAPRAS, SpeciesId.ARCANINE);
    const { scene } = game;
    scene.gameMode.isNuzlockeRoguelite = true;
    scene.pokelocke = createInitialPokelockeSessionData("boss");
    const sequence = getPokelockeBattleSequence(scene.pokelocke.generatedPlan);
    scene.pokelocke.progress.nextBattleIndex =
      sequence.findIndex(battle => battle.step.opponent?.threatBand === "boss") + 1;
    enemy = game.field.getEnemyPokemon();
    player = game.field.getPlayerPokemon();
    for (const [speciesId, memberMoves] of bench) {
      const member = scene.addEnemyPokemon(getPokemonSpecies(speciesId), 60, TrainerSlot.TRAINER);
      member.moveset = memberMoves.map(moveId => new PokemonMove(moveId));
      enemy.trainerSlot = TrainerSlot.TRAINER;
      scene.getEnemyParty().push(member);
    }
  }

  function pickAs(playstyle: PlaystyleId): MoveId {
    const { pokelocke } = game.scene;
    const { step } = getPokelockeBattleSequence(pokelocke!.generatedPlan)[pokelocke!.progress.nextBattleIndex - 1];
    step.opponent!.playstyle = playstyle;
    return enemy.getNextMove().move;
  }

  describe("stalling", () => {
    const MOVES = [MoveId.TOXIC, MoveId.PROTECT, MoveId.RECOVER, MoveId.LIQUIDATION];

    it("poisons, protects while the poison works, and heals", async () => {
      await start(SpeciesId.TOXAPEX, MOVES, SpeciesId.SNORLAX);
      expect(pickAs("stall")).toBe(MoveId.TOXIC);

      player.doSetStatus(StatusEffect.TOXIC);
      expect(pickAs("stall")).toBe(MoveId.PROTECT);
      expect(pickAs("balanced")).toBe(MoveId.LIQUIDATION);

      enemy.hp = enemy.getMaxHp() >> 1;
      expect(pickAs("stall")).toBe(MoveId.RECOVER);
    });

    it("does not protect twice in a row, or for nothing", async () => {
      await start(SpeciesId.TOXAPEX, [MoveId.PROTECT, MoveId.LIQUIDATION], SpeciesId.SNORLAX);
      expect(pickAs("stall")).toBe(MoveId.LIQUIDATION);

      player.doSetStatus(StatusEffect.TOXIC);
      expect(pickAs("stall")).toBe(MoveId.PROTECT);
      enemy.pushMoveHistory({
        move: MoveId.PROTECT,
        targets: [enemy.getBattlerIndex()],
        useMode: MoveUseMode.NORMAL,
        result: MoveResult.SUCCESS,
      });
      expect(pickAs("stall")).toBe(MoveId.LIQUIDATION);
    });

    it("burns physical attackers", async () => {
      await start(SpeciesId.WEEZING, [MoveId.WILL_O_WISP, MoveId.SLUDGE_BOMB], SpeciesId.URSARING);
      expect(pickAs("stall")).toBe(MoveId.WILL_O_WISP);
      player.doSetStatus(StatusEffect.POISON);
      expect(pickAs("stall")).toBe(MoveId.SLUDGE_BOMB);
    });
  });

  describe("hazards", () => {
    it("a lead of a hyper offense team sets them even if it is about to faint", async () => {
      await start(SpeciesId.AERODACTYL, [MoveId.STEALTH_ROCK, MoveId.TAUNT, MoveId.STONE_EDGE], SpeciesId.STARMIE);
      enemy.hp = 5;
      expect(pickAs("hyperOffense")).toBe(MoveId.STEALTH_ROCK);
      expect(pickAs("balanced")).toBe(MoveId.STONE_EDGE);

      game.scene.arena.addTag(ArenaTagType.STEALTH_ROCK, 0, MoveId.STEALTH_ROCK, enemy.id, ArenaTagSide.PLAYER);
      expect(pickAs("hyperOffense")).toBe(MoveId.STONE_EDGE);
    });

    it("are pointless against the last Pokemon", async () => {
      await start(SpeciesId.FERROTHORN, [MoveId.STEALTH_ROCK, MoveId.GYRO_BALL], SpeciesId.BLISSEY);
      expect(pickAs("hyperOffense")).toBe(MoveId.STEALTH_ROCK);
      for (const member of game.scene.getPlayerParty().slice(1)) {
        member.hp = 0;
        member.doSetStatus(StatusEffect.FAINT);
      }
      expect(pickAs("hyperOffense")).toBe(MoveId.GYRO_BALL);
    });
  });

  it("sets up when it is safe, unless it would rather wait", async () => {
    const moves = [MoveId.EARTHQUAKE, MoveId.SWORDS_DANCE];
    await start(SpeciesId.GARCHOMP, moves, SpeciesId.SNORLAX);
    expect(pickAs("hyperOffense")).toBe(MoveId.SWORDS_DANCE);
    expect(pickAs("stall")).toBe(MoveId.EARTHQUAKE);
  });

  it("brings its weather once, for a team that uses it", async () => {
    await start(SpeciesId.POLITOED, [MoveId.RAIN_DANCE, MoveId.SURF], SpeciesId.BLISSEY, [
      [SpeciesId.KINGDRA, [MoveId.SURF]],
    ]);
    expect(pickAs("rain")).toBe(MoveId.RAIN_DANCE);
    game.scene.arena.trySetWeather(WeatherType.RAIN);
    expect(pickAs("rain")).toBe(MoveId.SURF);
  });

  it("does not know which weather suits a hidden ability", async () => {
    await start(SpeciesId.VENUSAUR, [MoveId.SUNNY_DAY], SpeciesId.VILEPLUME);
    game.override.ability(AbilityId.CHLOROPHYLL);
    const getUse = () => withVisibleInfo(() => getWeatherUse(player, WeatherType.SUNNY));
    expect(getUse()).toBe(0);
    player.waveData.abilityRevealed = true;
    expect(getUse()).toBe(2);
  });

  it("brings the sun before it attacks, but takes a knockout first", async () => {
    game.override.enemyAbility(AbilityId.CHLOROPHYLL);
    await start(SpeciesId.VENUSAUR, [MoveId.SUNNY_DAY, MoveId.SLUDGE_BOMB], SpeciesId.SNORLAX, [
      [SpeciesId.VILEPLUME, [MoveId.SLUDGE_BOMB]],
    ]);
    expect(pickAs("sun")).toBe(MoveId.SUNNY_DAY);
    player.hp = 5;
    expect(pickAs("sun")).toBe(MoveId.SLUDGE_BOMB);
  });

  it("does not switch out a lead that still has its job to do", async () => {
    await start(SpeciesId.FERROTHORN, [MoveId.STEALTH_ROCK, MoveId.TACKLE], SpeciesId.MILOTIC, [
      [SpeciesId.RAIKOU, [MoveId.THUNDERBOLT]],
    ]);
    // The moves of the lead would replace those of the whole team.
    vi.spyOn(game.scene.getEnemyParty()[1], "getMoveset").mockReturnValue([new PokemonMove(MoveId.THUNDERBOLT)]);
    vi.spyOn(game.scene, "randBattleSeedInt").mockReturnValue(0);
    expect(withVisibleInfo(() => pickSwitch(enemy))).toBeNull();
    game.override.enemyMoveset([MoveId.TACKLE]);
    expect(withVisibleInfo(() => pickSwitch(enemy))).toBe(1);
  });

  it("heals whatever its playstyle, as long as that gets it somewhere", async () => {
    await start(SpeciesId.MILOTIC, [MoveId.RECOVER, MoveId.SURF], SpeciesId.BLISSEY);
    enemy.hp = Math.floor(enemy.getMaxHp() * 0.4);
    expect(pickAs("balanced")).toBe(MoveId.RECOVER);
    enemy.hp = Math.floor(enemy.getMaxHp() * 0.9);
    expect(pickAs("balanced")).toBe(MoveId.SURF);
    enemy.hp = Math.floor(enemy.getMaxHp() * 0.4);
    player.hp = 5;
    expect(pickAs("balanced")).toBe(MoveId.SURF);
  });

  it("sets the first hazard early, whatever its playstyle", async () => {
    await start(SpeciesId.FERROTHORN, [MoveId.STEALTH_ROCK, MoveId.POWER_WHIP], SpeciesId.SNORLAX);
    expect(pickAs("balanced")).toBe(MoveId.STEALTH_ROCK);
  });

  it("does not try to leave with an attack that the target is immune to", async () => {
    await start(SpeciesId.JOLTEON, [MoveId.VOLT_SWITCH, MoveId.SWIFT], SpeciesId.STEELIX, [
      [SpeciesId.MILOTIC, [MoveId.SURF]],
    ]);
    expect(pickAs("pivot")).toBe(MoveId.SWIFT);
  });

  it("leaves with a pivoting attack instead of a plain switch", async () => {
    await start(SpeciesId.ROTOM, [MoveId.VOLT_SWITCH, MoveId.THUNDERBOLT], SpeciesId.SNORLAX, [
      [SpeciesId.MACHAMP, [MoveId.CLOSE_COMBAT]],
    ]);
    expect(pickAs("pivot")).toBe(MoveId.VOLT_SWITCH);
    expect(withVisibleInfo(() => pickSwitch(enemy))).toBeNull();
  });
});
