import { pokemonEvolutions, pokemonPrevolutions } from "#balance/pokemon-evolutions";
import { allMoves, allSpecies } from "#data/data-lists";
import { MoveId } from "#enums/move-id";
import { SpeciesId } from "#enums/species-id";
import { TrainerSlot } from "#enums/trainer-slot";
import type { EnemyPokemon } from "#field/pokemon";
import { buildCompetitiveSet, type CompetitiveSet, getSpeciesSets } from "#pokelocke/content/competitive-sets";
import { ELITE_FOUR_LEVEL_CAP, POKELOCKE_GYM_LEVEL_CAPS } from "#pokelocke/content/gym-plan";
import { getReminderLevel } from "#pokelocke/rules/move-levels";
import { createPlannedEnemy, hasCompetitiveSet } from "#pokelocke/run/battle-setup";
import { createInitialPokelockeSessionData } from "#pokelocke/run/run-generator";
import { PokelockeNodeKind } from "#pokelocke/run/run-node";
import { getPokelockeBattleSequence } from "#pokelocke/run/run-progress";
import { SeededPicker } from "#pokelocke/run/seeded-picker";
import { GameManager } from "#test/framework/game-manager";
import { getPokemonSpecies } from "#utils/pokemon-utils";
import Phaser from "phaser";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";

const LEVELS = [...POKELOCKE_GYM_LEVEL_CAPS, ELITE_FOUR_LEVEL_CAP];

describe("Pokelocke competitive sets", () => {
  let phaserGame: Phaser.Game;
  let game: GameManager;

  beforeAll(() => {
    phaserGame = new Phaser.Game({ type: Phaser.HEADLESS });
  });

  beforeEach(async () => {
    game = new GameManager(phaserGame);
    await game.classicMode.startBattle(SpeciesId.SNORLAX);
    game.scene.gameMode.isNuzlockeRoguelite = true;
    game.scene.pokelocke = createInitialPokelockeSessionData("sets");
    game.scene.pokelocke.badges = 8;
  });

  function create(speciesId: SpeciesId, level: number): EnemyPokemon {
    return game.scene.addEnemyPokemon(getPokemonSpecies(speciesId), level, TrainerSlot.TRAINER);
  }

  function build(speciesId: SpeciesId, level: number, seed = "set"): CompetitiveSet | null {
    return buildCompetitiveSet(create(speciesId, level), new SeededPicker(seed));
  }

  it("knows the ids of the game", () => {
    const { sets } = getSpeciesSets(SpeciesId.TOXAPEX)!;
    expect(sets[0].moves).toEqual([MoveId.HAZE, MoveId.LIQUIDATION, MoveId.RECOVER, MoveId.TOXIC, MoveId.TOXIC_SPIKES]);
    expect(getSpeciesSets(SpeciesId.ALOLA_NINETALES)).toBeDefined();
    // The newest moves come after some that are commented out in the enum.
    expect(getSpeciesSets(SpeciesId.GHOLDENGO)!.sets[0].moves).toContain(MoveId.MAKE_IT_RAIN);
    expect(getSpeciesSets(SpeciesId.WALKING_WAKE)!.sets[1].moves).toContain(MoveId.HYDRO_STEAM);
  });

  it("builds the same set for the same seed", () => {
    expect(build(SpeciesId.GARCHOMP, 70, "a")).toEqual(build(SpeciesId.GARCHOMP, 70, "a"));
  });

  it("gives a Pokemon of the final battles four moves from a real set", () => {
    const moves = getSpeciesSets(SpeciesId.GARCHOMP)!.sets.flatMap(set => set.moves);
    for (const seed of ["a", "b", "c", "d"]) {
      const set = build(SpeciesId.GARCHOMP, 70, seed)!;
      expect(new Set(set.moves).size).toBe(4);
      expect(moves).toEqual(expect.arrayContaining(set.moves));
    }
  });

  it("borrows from an evolution where there is nothing for a middle stage", () => {
    expect(getSpeciesSets(SpeciesId.MACHOKE)).toBeUndefined();
    expect(build(SpeciesId.MACHOKE, 42)?.isBorrowed).toBe(true);
  });

  it("never gives anybody a move before its level, or one that is unfair or does nothing", () => {
    // One Pokemon plays all the parts, because creating thousands of them takes a minute.
    const pokemon = create(SpeciesId.DITTO, 5);
    for (const species of allSpecies) {
      pokemon.species = species;
      pokemon.formIndex = 0;
      for (const level of LEVELS) {
        pokemon.level = level;
        const set = buildCompetitiveSet(pokemon, new SeededPicker(`${species.speciesId}-${level}`));
        for (const moveId of set?.moves ?? []) {
          const move = allMoves[moveId];
          const label = `${species.name} at ${level}: ${move.name}`;
          expect(getReminderLevel(pokemon, moveId), label).toBeLessThanOrEqual(level);
          expect(move.name, label).not.toContain(" (N)");
          expect(move.hasAttr("OneHitKOAttr") || move.hasAttr("SacrificialAttr"), label).toBe(false);
          expect(move.hasAttr("DestinyBondAttr") || move.hasAttr("SacrificialAttrOnHit"), label).toBe(false);
        }
        expect(new Set(set?.moves).size).toBe(set?.moves.length ?? 0);
      }
    }
  });

  describe("in the plan of a run", () => {
    function getBattles(seed: string) {
      game.scene.pokelocke = createInitialPokelockeSessionData(seed);
      return getPokelockeBattleSequence(game.scene.pokelocke.generatedPlan).filter(({ step }) => step.opponent);
    }

    it("belong to the aces of gym leaders and to everyone in the League", () => {
      for (const battle of getBattles("who").filter(({ step }) => !step.isRival)) {
        const { team, isPair, threatBand } = battle.step.opponent!;
        const count = team.filter((_, index) => hasCompetitiveSet(battle, index)).length;
        const isLeague = [PokelockeNodeKind.ELITE_FOUR, PokelockeNodeKind.CHAMPION].includes(battle.node.kind);
        const isLeader = battle.node.kind === PokelockeNodeKind.GYM && threatBand === "boss";
        expect(count, battle.step.id).toBe(isLeague ? team.length : isLeader ? (isPair ? 2 : 1) : 0);
        expect(hasCompetitiveSet(battle, team.length - 1), battle.step.id).toBe(isLeague || isLeader);
      }
    });

    it("are the same after a reload, and real ones for the Champion", () => {
      const battle = getBattles("reload").at(-1)!;
      battle.step.opponent!.team.forEach((_, index) => {
        const [first, second] = [0, 1].map(() => createPlannedEnemy(battle, index));
        const moves = first.moveset.map(move => move.moveId);
        expect(second.moveset.map(move => move.moveId)).toEqual(moves);
        expect([second.abilityIndex, second.nature]).toEqual([first.abilityIndex, first.nature]);
        const known = getSpeciesSets(first.species.speciesId)?.sets.flatMap(set => set.moves) ?? [];
        expect(moves.filter(moveId => known.includes(moveId)).length, first.name).toBeGreaterThanOrEqual(3);
      });
    });
  });

  // Run with COVERAGE_REPORT=1 to print it
  it.runIf(process.env.COVERAGE_REPORT)(
    "reports how many species it covers",
    () => {
      const rows: Record<string, unknown>[] = [];
      const stageOf = (id: SpeciesId) =>
        Object.hasOwn(pokemonEvolutions, id) ? (Object.hasOwn(pokemonPrevolutions, id) ? "middle" : "first") : "final";
      const missing: string[] = [];
      const late: string[] = [];
      // By stage: whether the data has sets
      for (const stage of ["first", "middle", "final"]) {
        const all = allSpecies.filter(s => stageOf(s.speciesId) === stage);
        const own = all.filter(s => getSpeciesSets(s.speciesId));
        rows.push({ stage, all: all.length, own: own.length });
        if (stage !== "middle") {
          missing.push(...all.filter(s => !getSpeciesSets(s.speciesId)).map(s => `${s.name}(${stage})`));
        }
      }
      // By gym: what trainers' species, evolved for the level, end up with
      for (const level of LEVELS) {
        const count = { own: 0, borrowed: 0, generated: 0, three: 0 };
        const roots = allSpecies.filter(
          s => !Object.hasOwn(pokemonPrevolutions, s.speciesId) && !s.legendary && !s.subLegendary && !s.mythical,
        );
        const pokemon = create(SpeciesId.DITTO, level);
        for (const root of roots) {
          const id = root.getTrainerSpeciesForLevel(level, true);
          pokemon.species = getPokemonSpecies(id);
          pokemon.formIndex = 0;
          const set = buildCompetitiveSet(pokemon, new SeededPicker(`${id}`));
          count[set ? (set.isBorrowed ? "borrowed" : "own") : "generated"]++;
          count.three += Number(!!set && set.moves.length < 4);
          if (!set && level === ELITE_FOUR_LEVEL_CAP) {
            late.push(getPokemonSpecies(id).name);
          }
        }
        rows.push({ level, total: roots.length, ...count });
      }
      process.stdout.write(`COVER ${JSON.stringify(rows)}\nMISSING ${missing.join(", ")}\nLATE ${late.join(", ")}\n`);
    },
    120_000,
  );
});
