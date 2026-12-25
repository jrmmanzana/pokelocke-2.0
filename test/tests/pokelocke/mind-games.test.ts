import { AbilityId } from "#enums/ability-id";
import { MoveId } from "#enums/move-id";
import { PokemonType } from "#enums/pokemon-type";
import { SpeciesId } from "#enums/species-id";
import { TrainerSlot } from "#enums/trainer-slot";
import type { EnemyPokemon } from "#field/pokemon";
import { PokemonMove } from "#moves/pokemon-move";
import { getImportance } from "#pokelocke/run/boss-moves";
import { getReader } from "#pokelocke/run/enemy-tactics";
import { TYPICAL_ERROR } from "#pokelocke/run/judgement";
import { getBelief, getEntryChances, getSwitchChance, READERS } from "#pokelocke/run/mind-games";
import { createInitialPokelockeSessionData } from "#pokelocke/run/run-generator";
import { getPokelockeBattleSequence } from "#pokelocke/run/run-progress";
import { withVisibleInfo } from "#pokelocke/run/visible-info";
import { GameManager } from "#test/framework/game-manager";
import { getPokemonSpecies } from "#utils/pokemon-utils";
import Phaser from "phaser";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

describe("Pokelocke bosses reading the player", () => {
  // These are about what bosses make of their estimates, not about how good those are.
  const typicalError = { ...TYPICAL_ERROR };
  beforeAll(() => void Object.assign(TYPICAL_ERROR, { worst: 0, best: 0 }));
  afterAll(() => void Object.assign(TYPICAL_ERROR, typicalError));

  describe("the guess", () => {
    const doomed = { peril: 1, counter: 0, hpRatio: 1, relief: 0.9, boosts: 0 };

    it("is a switch if staying means to faint and somebody can take the hit", () => {
      expect(getSwitchChance(doomed)).toBeGreaterThan(0.85);
      expect(getSwitchChance({ ...doomed, peril: 0 })).toBeLessThan(0.15);
      expect(getSwitchChance({ ...doomed, relief: 0 })).toBeLessThan(0.2);
      expect(getSwitchChance({ ...doomed, counter: 0.9 })).toBeLessThan(0.5);
      expect(getSwitchChance({ ...doomed, hpRatio: 0.1 })).toBeLessThan(getSwitchChance(doomed));
      expect(getSwitchChance({ ...doomed, boosts: 4 })).toBeLessThan(getSwitchChance(doomed));
    });

    it("counts for more the bolder the reader", () => {
      const beliefs = [READERS.straightforward, READERS.careful, READERS.even, READERS.hard] //
        .map(reader => getBelief(0.6, reader, 0));
      expect(beliefs[0]).toBe(0);
      expect(beliefs).toEqual(beliefs.toSorted((a, b) => a - b));
      expect(new Set(beliefs).size).toBe(4);
    });

    it("expects whoever takes the hit best", () => {
      const [good, bad] = getEntryChances([1, 0.2]);
      expect(good).toBeGreaterThan(0.9);
      expect(good + bad).toBeCloseTo(1);
    });
  });

  describe("in battle", () => {
    let phaserGame: Phaser.Game;
    let game: GameManager;
    let enemy: EnemyPokemon;

    beforeAll(() => {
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

    async function start(species: SpeciesId, moves: MoveId[], party: SpeciesId[], badges = 8): Promise<void> {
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
    }

    /** Let the boss think that it has seen the whole party. */
    function showParty(): void {
      for (const member of game.scene.getPlayerParty()) {
        game.scene.currentBattle.addParticipant(member);
      }
    }

    function setType(type: PokemonType): void {
      const { pokelocke } = game.scene;
      const { step } = getPokelockeBattleSequence(pokelocke!.generatedPlan)[pokelocke!.progress.nextBattleIndex - 1];
      step.opponent!.typeHint = type;
      step.opponent!.playstyle = "balanced";
    }

    /** The moves picked in the different moods of a boss of this type. */
    function pickAs(type: PokemonType): MoveId[] {
      setType(type);
      const picks = [0, 0.5, 0.99].map(roll => {
        vi.spyOn(game.scene, "randBattleSeedInt").mockImplementation(
          (range, min = 0) => min + Math.floor(range * roll),
        );
        return enemy.getNextMove().move;
      });
      return [...new Set(picks)];
    }

    // Thunderbolt knocks out Gyarados before it can act, and Garchomp does not mind Thunderbolt at all.
    const MOVES = [MoveId.THUNDERBOLT, MoveId.ICE_BEAM];

    it("a hard reader aims at whoever comes in, the others take the knockout", async () => {
      await start(SpeciesId.STARMIE, MOVES, [SpeciesId.GYARADOS, SpeciesId.GARCHOMP]);
      showParty();
      expect(pickAs(PokemonType.PSYCHIC)).toEqual([MoveId.ICE_BEAM]);
      expect(pickAs(PokemonType.ROCK)).toEqual([MoveId.THUNDERBOLT]);
    });

    it("takes the knockout if there is nobody to switch to", async () => {
      await start(SpeciesId.STARMIE, MOVES, [SpeciesId.GYARADOS]);
      expect(pickAs(PokemonType.PSYCHIC)).toEqual([MoveId.THUNDERBOLT]);
    });

    it("does not know who has not come out yet", async () => {
      await start(SpeciesId.STARMIE, MOVES, [SpeciesId.GYARADOS, SpeciesId.GARCHOMP]);
      expect(pickAs(PokemonType.PSYCHIC)).toEqual([MoveId.THUNDERBOLT]);
    });

    it("the first gym leaders take what they can get", async () => {
      await start(SpeciesId.STARMIE, MOVES, [SpeciesId.GYARADOS, SpeciesId.GARCHOMP], 0);
      showParty();
      expect(pickAs(PokemonType.PSYCHIC)).toEqual([MoveId.THUNDERBOLT]);
      setType(PokemonType.PSYCHIC);
      expect(getReader().trust).toBeLessThan(0.5);
    });

    it("uses the free turn of a switch", async () => {
      const party = [SpeciesId.GYARADOS, SpeciesId.GARCHOMP, SpeciesId.AMPHAROS, SpeciesId.LANTURN];
      await start(SpeciesId.STARMIE, [MoveId.THUNDERBOLT, MoveId.NASTY_PLOT], party);
      showParty();
      expect(pickAs(PokemonType.PSYCHIC)).toEqual([MoveId.NASTY_PLOT]);
      expect(pickAs(PokemonType.FIGHTING)).toEqual([MoveId.THUNDERBOLT]);
    });

    it("never looks at what the player's benched Pokemon are hiding", async () => {
      await start(SpeciesId.STARMIE, MOVES, [SpeciesId.GYARADOS, SpeciesId.GARCHOMP]);
      showParty();
      const [, benched] = game.scene.getPlayerParty();
      const { stats, hp } = benched;
      benched.stats = stats.map(stat => stat * 3);
      withVisibleInfo(() => expect(benched.stats[1]).toBeLessThan(stats[1] * 2));
      expect(benched.stats[1]).toBe(stats[1] * 3);
      expect(benched.hp).toBe(hp);
    });

    it("spares whoever does best against the rest of the player's team", async () => {
      await start(
        SpeciesId.MAGNEZONE,
        [MoveId.THUNDERBOLT],
        [SpeciesId.MACHAMP, SpeciesId.GYARADOS, SpeciesId.STARMIE],
      );
      const member = game.scene.addEnemyPokemon(getPokemonSpecies(SpeciesId.SLOWBRO), 60, TrainerSlot.TRAINER);
      member.moveset = [new PokemonMove(MoveId.PSYCHIC)];
      setType(PokemonType.WATER);
      expect(withVisibleInfo(() => getImportance([enemy, member])).size).toBe(0);

      showParty();
      const importance = withVisibleInfo(() => getImportance([enemy, member]));
      expect(importance.get(enemy)).toBeGreaterThan(1);
      expect(importance.get(member)).toBeLessThan(1);
    });
  });
});
