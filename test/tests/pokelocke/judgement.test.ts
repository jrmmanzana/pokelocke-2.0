/*
 * SPDX-FileCopyrightText: 2026 Pokelocke contributors
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { allMoves } from "#data/data-lists";
import { AbilityId } from "#enums/ability-id";
import { MoveId } from "#enums/move-id";
import { PokemonType } from "#enums/pokemon-type";
import { SpeciesId } from "#enums/species-id";
import { Stat } from "#enums/stat";
import type { EnemyPokemon, PlayerPokemon } from "#field/pokemon";
import { getDanger } from "#pokelocke/run/battle-odds";
import { getJudgement, getTypicalError } from "#pokelocke/run/judgement";
import { getResistance, READERS } from "#pokelocke/run/mind-games";
import { createInitialPokelockeSessionData } from "#pokelocke/run/run-generator";
import { getPokelockeBattleSequence } from "#pokelocke/run/run-progress";
import { withVisibleInfo } from "#pokelocke/run/visible-info";
import { GameManager } from "#test/framework/game-manager";
import Phaser from "phaser";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

describe("Pokelocke bosses misjudging damage", () => {
  let phaserGame: Phaser.Game;
  let game: GameManager;
  let enemy: EnemyPokemon;
  let player: PlayerPokemon;

  beforeAll(() => {
    phaserGame = new Phaser.Game({ type: Phaser.HEADLESS });
  });

  beforeEach(() => {
    game = new GameManager(phaserGame);
    game.override
      .battleStyle("single")
      .ability(AbilityId.BALL_FETCH)
      .enemyAbility(AbilityId.BALL_FETCH)
      .criticalHits(false)
      .startingLevel(50)
      .enemyLevel(50);
  });

  async function start(species: SpeciesId, moves: MoveId[], party: SpeciesId[], badges: number): Promise<void> {
    game.override.enemySpecies(species).enemyMoveset(moves);
    await game.classicMode.startBattle(...(party as [SpeciesId]));
    const { scene } = game;
    scene.gameMode.isNuzlockeRoguelite = true;
    scene.pokelocke = createInitialPokelockeSessionData("boss");
    const sequence = getPokelockeBattleSequence(scene.pokelocke.generatedPlan);
    scene.pokelocke.progress.nextBattleIndex =
      sequence.findIndex(battle => battle.step.opponent?.threatBand === "boss") + 1;
    scene.pokelocke.badges = badges;
    enemy = game.field.getEnemyPokemon();
    player = game.field.getPlayerPokemon();
  }

  /** The misjudgements of the same two Pokemon in many different runs. */
  function judgeOften(): number[] {
    return Array.from({ length: 300 }, (_, index) => {
      game.scene.pokelocke!.runSeed = `run-${index}`;
      return getJudgement(enemy, player, true, allMoves[MoveId.TACKLE]);
    });
  }

  it("gets better with every badge", async () => {
    expect(getTypicalError(8)).toBeGreaterThan(0);
    await start(SpeciesId.SNORLAX, [MoveId.SPLASH], [SpeciesId.SNORLAX], 0);
    const early = judgeOften();
    game.scene.pokelocke!.badges = 8;
    const late = judgeOften();
    const spread = (values: number[]) => Math.sqrt(values.reduce((a, b) => a + (b - 1) ** 2, 0) / values.length);
    expect(spread(early)).toBeCloseTo(getTypicalError(0), 1);
    expect(spread(late)).toBeLessThan(spread(early) / 2);
    expect(Math.min(...early)).toBeGreaterThan(0.4);
    // It errs on both sides.
    expect(early.filter(value => value < 1).length).toBeGreaterThan(100);
    expect(early.filter(value => value > 1).length).toBeGreaterThan(100);
  });

  it("sticks with a wrong guess until it sees real damage", async () => {
    await start(SpeciesId.SNORLAX, [MoveId.SPLASH], [SpeciesId.ALAKAZAM], 0);
    game.move.use(MoveId.SPLASH);
    await game.toNextTurn();
    const guess = getJudgement(enemy, player, false, allMoves[MoveId.PSYCHIC]);
    game.move.use(MoveId.SPLASH);
    await game.toNextTurn();
    expect(getJudgement(enemy, player, false, allMoves[MoveId.PSYCHIC])).toBe(guess);

    game.move.use(MoveId.PSYCHIC);
    await game.toNextTurn();
    const lesson = getJudgement(enemy, player, false, allMoves[MoveId.PSYCHIC]);
    expect(lesson).not.toBe(guess);
    // Physical attacks, and other Pokemon, are still a guess.
    expect(getJudgement(enemy, player, false, allMoves[MoveId.TACKLE])).toBe(guess);
  });

  it("falls for hidden power once, then respects it", async () => {
    await start(SpeciesId.SNORLAX, [MoveId.SPLASH], [SpeciesId.ALAKAZAM], 8);
    player.waveData.movesShown.add(MoveId.PSYCHIC);
    // As good as Choice Specs with a helpful nature
    player.stats[Stat.SPATK] *= 1.7;
    const expected = () => withVisibleInfo(() => getDanger(enemy, player)).share * enemy.hp;
    const naive = expected();
    game.move.use(MoveId.PSYCHIC);
    await game.toNextTurn();
    const dealt = enemy.getInverseHp();
    expect(naive).toBeLessThan(0.85 * dealt);
    expect(expected() * 0.925).toBeCloseTo(dealt, -1);
  });

  it("learns nothing in battles that are not against a boss", async () => {
    await start(SpeciesId.SNORLAX, [MoveId.SPLASH], [SpeciesId.ALAKAZAM], 0);
    game.scene.pokelocke!.progress.nextBattleIndex = 1;
    const guess = getJudgement(enemy, player, false, allMoves[MoveId.PSYCHIC]);
    game.move.use(MoveId.PSYCHIC);
    await game.toNextTurn();
    expect(getJudgement(enemy, player, false, allMoves[MoveId.PSYCHIC])).toBe(guess);
  });

  it("is tempted by a weakened Pokemon, some more than others", () => {
    const { hard, even, careful, straightforward } = READERS;
    const temptations = [hard, even, careful, straightforward].map(reader => getResistance(reader, 1, 0.1));
    expect(temptations).toEqual(temptations.toSorted((a, b) => b - a));
    expect(getResistance(even, 1, 1)).toBe(1);
    expect(getResistance(even, 0, 0.1)).toBe(1);
  });

  it("takes the bait", async () => {
    game.override.enemyLevel(60);
    await start(
      SpeciesId.STARMIE,
      [MoveId.THUNDERBOLT, MoveId.EARTHQUAKE],
      [SpeciesId.GYARADOS, SpeciesId.MAGNEZONE],
      8,
    );
    const { scene } = game;
    for (const member of scene.getPlayerParty()) {
      scene.currentBattle.addParticipant(member);
    }
    const { opponent } = getPokelockeBattleSequence(scene.pokelocke!.generatedPlan)[
      scene.pokelocke!.progress.nextBattleIndex - 1
    ].step;
    opponent!.typeHint = PokemonType.ELECTRIC;
    opponent!.playstyle = "balanced";
    vi.spyOn(scene, "randBattleSeedInt").mockImplementation((range, min = 0) => min + Math.floor(range / 2));

    // A healthy Gyarados is about to leave, and the boss knows it. A weak one looks like a free knockout.
    expect(enemy.getNextMove().move).toBe(MoveId.EARTHQUAKE);
    player.hp = Math.ceil(player.getMaxHp() * 0.15);
    expect(enemy.getNextMove().move).toBe(MoveId.THUNDERBOLT);
  });
});
