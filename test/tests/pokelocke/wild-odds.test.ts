import { RELEARN_MOVE } from "#app/constants";
import { getGameMode } from "#app/game-mode";
import { pokemonSpeciesLevelMoves } from "#balance/pokemon-level-moves";
import { BiomeId } from "#enums/biome-id";
import { GameModes } from "#enums/game-modes";
import { MoveId } from "#enums/move-id";
import { PokemonType } from "#enums/pokemon-type";
import { SpeciesId } from "#enums/species-id";
import { TrainerSlot } from "#enums/trainer-slot";
import { Arena } from "#field/arena";
import { EnemyPokemon } from "#field/pokemon";
import { getRouteBiomePool } from "#pokelocke/content/biome-route-pools";
import { isLegendary } from "#pokelocke/content/legendaries";
import { getCommonTypes, getWildTypeOdds, isVariedChoice, WILD_TIER_ODDS } from "#pokelocke/content/wild-odds";
import { getReminderLevel } from "#pokelocke/rules/move-levels";
import { getForgottenMoves, getSpareMoves } from "#pokelocke/rules/move-pool";
import { createInitialPokelockeSessionData, generatePokelockeRunPlan } from "#pokelocke/run/run-generator";
import { GameManager } from "#test/framework/game-manager";
import { getPokemonSpecies } from "#utils/pokemon-utils";
import Phaser from "phaser";
import { beforeAll, describe, expect, it } from "vitest";

let game: GameManager;

beforeAll(() => {
  game = new GameManager(new Phaser.Game({ type: Phaser.HEADLESS }));
  game.scene.gameMode = getGameMode(GameModes.NUZLOCKE_ROGUELITE);
});

describe("Pokelocke route choices", () => {
  it("never offer the same kind of place three times", () => {
    for (let seed = 0; seed < 40; seed++) {
      for (const { biomeChoices } of generatePokelockeRunPlan(`varied-${seed}`).nodes) {
        if (!biomeChoices) {
          continue;
        }
        expect(new Set(biomeChoices).size).toBe(3);
        expect(isVariedChoice(biomeChoices)).toBe(true);
        const watery = biomeChoices.filter(biome => getCommonTypes(biome)[0] === PokemonType.WATER);
        expect(watery.length).toBeLessThanOrEqual(1);
      }
    }
  });

  it("still let every place come up", () => {
    const offered = new Set<BiomeId>();
    for (let seed = 0; seed < 150; seed++) {
      for (const { biomeChoices = [] } of generatePokelockeRunPlan(`all-${seed}`).nodes) {
        biomeChoices.forEach(biome => offered.add(biome));
      }
    }
    for (let badges = 0; badges < 8; badges++) {
      expect(getRouteBiomePool(badges).filter(biome => !offered.has(biome))).toEqual([]);
    }
  });
});

describe("Pokelocke wild odds", () => {
  it("know how the engine picks a tier", () => {
    const arena = new Arena(BiomeId.LAKE);
    const counts = new Map<number, number>();
    for (let roll = 0; roll < 512; roll++) {
      const tier = arena["generateNonBossBiomeTier"](roll);
      counts.set(tier, (counts.get(tier) ?? 0) + 1);
    }
    expect([...counts].sort(([a], [b]) => a - b)).toEqual(WILD_TIER_ODDS.map(entry => [...entry]));
  });

  it.each([
    ["lake", BiomeId.LAKE, 12],
    ["cave", BiomeId.CAVE, 20],
    ["swamp", BiomeId.SWAMP, 34],
  ] as const)("match thousands of real encounters in the %s", (_name, biome, level) => {
    const { scene } = game;
    const owned = [SpeciesId.PSYDUCK, SpeciesId.ZUBAT];
    const arena = new Arena(biome);
    const odds = getWildTypeOdds(biome, arena.getTimeOfDay(), {
      owned,
      evolve: id => getPokemonSpecies(id).getWildSpeciesForLevel(level, true, false, scene.gameMode),
    });
    const counts = new Map<PokemonType, number>();
    let total = 0;
    for (let i = 0; i < 6000; i++) {
      const species = arena.randomSpecies(1, level);
      if (isLegendary(species) || owned.includes(species.getRootSpeciesId(true))) {
        continue;
      }
      total++;
      for (const type of new Set([species.type1, species.type2])) {
        if (type !== null) {
          counts.set(type, (counts.get(type) ?? 0) + 1);
        }
      }
    }
    for (const { type, chance } of odds) {
      expect(Math.abs((counts.get(type) ?? 0) / total - chance), PokemonType[type]).toBeLessThan(0.05);
    }
    const listed = odds.map(({ type }) => type);
    expect([...counts.keys()].filter(type => !listed.includes(type))).toEqual([]);
  });
});

describe("Pokelocke opponents' moves", () => {
  const getMoves = (badges: number, species: SpeciesId, level: number, slot: TrainerSlot) => {
    const { scene } = game;
    scene.pokelocke = createInitialPokelockeSessionData("moves");
    scene.pokelocke.badges = badges;
    scene.newArena(BiomeId.GRASS);
    const moves = new Set<MoveId>();
    for (let i = 0; i < 40; i++) {
      const enemy = new EnemyPokemon(getPokemonSpecies(species), level, slot, false);
      enemy.generateAndPopulateMoveset();
      expect(enemy.moveset.length).toBeGreaterThan(0);
      enemy.moveset.forEach(({ moveId }) => moves.add(moveId));
    }
    return moves;
  };

  it.each([
    [SpeciesId.GEODUDE, 36],
    [SpeciesId.VOLTORB, 36],
    [SpeciesId.KOFFING, 36],
  ])("do not include explosions before badge 3 (%i)", (species, level) => {
    for (const slot of [TrainerSlot.NONE, TrainerSlot.TRAINER]) {
      const early = getMoves(2, species, level, slot);
      expect(early.has(MoveId.EXPLOSION) || early.has(MoveId.SELF_DESTRUCT)).toBe(false);
    }
    const later = getMoves(3, species, level, TrainerSlot.NONE);
    expect(later.has(MoveId.EXPLOSION) || later.has(MoveId.SELF_DESTRUCT)).toBe(true);
  });

  it("never include one-hit knockouts", () => {
    expect(getMoves(8, SpeciesId.LAPRAS, 60, TrainerSlot.NONE).has(MoveId.SHEER_COLD)).toBe(false);
  });
});

describe("Pokelocke move levels", () => {
  const create = (species: SpeciesId, level: number) => {
    game.scene.pokelocke = createInitialPokelockeSessionData("levels");
    return game.scene.addPlayerPokemon(getPokemonSpecies(species), level);
  };
  /** Every player Pokemon whose species has a move for the reminder only. */
  const getReminded = (moveId: MoveId) =>
    Object.entries(pokemonSpeciesLevelMoves)
      .filter(([, moves]) => moves.some(([level, move]) => level === RELEARN_MOVE && move === moveId))
      .map(([id]) => Number(id) as SpeciesId);

  it("keep Flamethrower from everyone at level 14", () => {
    const species = getReminded(MoveId.FLAMETHROWER);
    expect(species.length).toBeGreaterThan(0);
    for (const id of species) {
      const young = getForgottenMoves(create(id, 14)).find(({ moveId }) => moveId === MoveId.FLAMETHROWER);
      expect(young?.level, SpeciesId[id]).toBeGreaterThan(20);
      expect(getSpareMoves(create(id, 14))).not.toContain(MoveId.FLAMETHROWER);
    }
  });

  it("never let a stone evolution skip ahead, but keep basic moves", () => {
    const arcanine = getSpareMoves(create(SpeciesId.ARCANINE, 14));
    expect(arcanine).not.toContain(MoveId.FLARE_BLITZ);
    expect(arcanine).not.toContain(MoveId.CRUNCH);
    expect(getReminderLevel(create(SpeciesId.WOBBUFFET, 15), MoveId.COUNTER)).toBeLessThan(2);
    expect(getReminderLevel(create(SpeciesId.CHARMELEON, 16), MoveId.EMBER)).toBe(4);
  });

  it("hold for opponents too", () => {
    const [id] = getReminded(MoveId.FLAMETHROWER);
    const { scene } = game;
    scene.newArena(BiomeId.GRASS);
    for (let i = 0; i < 40; i++) {
      const enemy = new EnemyPokemon(getPokemonSpecies(id), 14, TrainerSlot.TRAINER, false);
      enemy.generateAndPopulateMoveset();
      expect(enemy.moveset.map(({ moveId }) => moveId)).not.toContain(MoveId.FLAMETHROWER);
    }
  });
});
