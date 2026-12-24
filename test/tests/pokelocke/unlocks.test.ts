import { defaultStarterSpecies } from "#app/constants";
import { allBiomes } from "#data/data-lists";
import { PokemonType } from "#enums/pokemon-type";
import { SpeciesId } from "#enums/species-id";
import { getLegendaryPool, isLegendary } from "#pokelocke/content/legendaries";
import { POKELOCKE_ACHIEVEMENTS } from "#pokelocke/rules/achievements";
import { getStarterOptions, isCarriedOver, recordFinishedRun } from "#pokelocke/rules/legacy-starters";
import {
  getAllStarterSpecies,
  getFirstStage,
  getStartersOf,
  importCaughtStarters,
  isLegendaryStarter,
  recordCatches,
  recordClearedNode,
} from "#pokelocke/rules/unlocks";
import { createInitialPokelockeSessionData } from "#pokelocke/run/run-generator";
import { getPokelockeBattleSequence } from "#pokelocke/run/run-progress";
import type { PokelockeSessionData, PokelockeSystemData } from "#pokelocke/run/run-state";
import { filterStarters, type StarterFilters } from "#pokelocke/ui/starter-screen";
import { getEnumValues } from "#utils/enums";
import { getPokemonSpecies } from "#utils/pokemon-utils";
import { describe, expect, it } from "vitest";

function createSystem(): PokelockeSystemData {
  return {
    previousRunCaughtFamilies: [],
    permanentStarterUnlocks: [],
    townUpgradeUnlocks: [],
    achievementProgress: {},
  };
}

function createSession(seed: string, ...catches: SpeciesId[]): PokelockeSessionData {
  const session = createInitialPokelockeSessionData(seed);
  session.caughtFamilies.push(SpeciesId.CHARMANDER);
  catches.forEach((familyId, index) => {
    session.routeCatchLedger.push({ routeNodeId: `route-${index + 1}`, familyId, speciesId: familyId, caught: true });
  });
  return session;
}

function clearNode(system: PokelockeSystemData, session: PokelockeSessionData, nodeId: string, team: SpeciesId[] = []) {
  const battle = getPokelockeBattleSequence(session.generatedPlan).findLast(({ node }) => node.id === nodeId)!;
  return recordClearedNode(system, session, battle, team).flatMap(event =>
    event.kind === "achievement" ? [event.achievement.speciesId] : [],
  );
}

const getSource = (system: PokelockeSystemData, speciesId: SpeciesId) =>
  getStarterOptions(system).find(option => option.speciesId === speciesId)?.source;

describe("Pokelocke achievements", () => {
  it("cover exactly the species that nobody can catch, each with a goal of its own", () => {
    const wild = [...allBiomes.values()].flatMap(({ pokemonPool }) =>
      Object.values(pokemonPool).flatMap(byTime => Object.values(byTime).flat()),
    );
    const catchable = new Set(
      [
        ...wild.filter(id => !isLegendary(getPokemonSpecies(id))),
        ...getLegendaryPool(680).map(({ speciesId }) => speciesId),
      ].flatMap(getStartersOf),
    );
    const missing = getAllStarterSpecies().filter(id => !catchable.has(id) && !defaultStarterSpecies.includes(id));
    const covered = POKELOCKE_ACHIEVEMENTS.map(achievement => achievement.speciesId);
    expect([...covered].sort((x, y) => x - y)).toEqual(missing.sort((x, y) => x - y));

    const goals = POKELOCKE_ACHIEVEMENTS.map(({ counter, goal }) => `${counter}:${goal}`);
    expect(new Set(goals).size).toBe(goals.length);
  });

  it("all take a win in a run with a caught legendary", () => {
    const easy = POKELOCKE_ACHIEVEMENTS.filter(({ counter }) => !counter.startsWith("legend-"));
    expect(easy.map(({ description }) => description)).toEqual([]);
  });

  it("can all be earned", () => {
    const system = createSystem();
    for (const type of getEnumValues(PokemonType).filter(t => t >= 0 && t < PokemonType.STELLAR)) {
      const ofType = getAllStarterSpecies().filter(id => getPokemonSpecies(id).isOfType(type));
      const legendary = ofType.find(id => {
        const { legendary, subLegendary, mythical, baseTotal } = getPokemonSpecies(id);
        return (legendary || subLegendary) && !mythical && baseTotal >= 570 && baseTotal <= 680;
      });
      expect(legendary, PokemonType[type]).toBeDefined();
      const session = createSession("all", legendary!);
      session.caughtFamilies = [ofType[0]];
      const team = [legendary!, ...ofType.filter(id => id !== legendary).slice(0, 5)];
      clearNode(system, session, "champion", team);
      clearNode(system, session, "champion", team);
    }
    const missing = POKELOCKE_ACHIEVEMENTS.filter(
      ({ speciesId }) => isLegendaryStarter(speciesId) && !system.permanentStarterUnlocks.includes(speciesId),
    );
    expect(missing.map(({ description }) => description)).toEqual([]);
  });

  describe("for legendaries", () => {
    const team = [SpeciesId.CHARIZARD, SpeciesId.ZAPDOS, SpeciesId.GYARADOS];
    const lose = (session: PokelockeSessionData, count: number) => {
      session.deathBox = Array.from({ length: count }, () => ({}) as PokelockeSessionData["deathBox"][number]);
    };
    const win = (losses: number, party = team, ...catches: SpeciesId[]) => {
      const system = createSystem();
      const session = createSession("champion", ...catches);
      lose(session, losses);
      clearNode(system, session, "champion", party);
      return system.achievementProgress;
    };

    it("need one to be caught in the same run", () => {
      const system = createSystem();
      clearNode(system, createSession("none", SpeciesId.PIDGEY), "champion", team);
      const escaped = createSession("escaped", SpeciesId.ZAPDOS);
      escaped.routeCatchLedger[0].caught = false;
      clearNode(system, escaped, "champion", team);
      expect(system.achievementProgress).toEqual({});
    });

    it("look at the starter, the losses and the team", () => {
      const progress = win(3, team, SpeciesId.ZAPDOS);
      expect(progress).toMatchObject({
        "legend-wins": 1,
        "legend-losing-3": 1,
        [`legend-start-${PokemonType.FIRE}`]: 1,
        [`legend-start-${PokemonType.FIRE}-losing-3`]: 1,
        [`legend-of-type-${PokemonType.ELECTRIC}`]: 1,
      });
      expect(progress).not.toHaveProperty("legend-losing-2");
      expect(progress).not.toHaveProperty(`legend-start-${PokemonType.FIRE}-losing-1`);
      expect(progress).not.toHaveProperty(`legend-start-${PokemonType.WATER}`);
      expect(progress).not.toHaveProperty(`legend-team-${PokemonType.FLYING}`);

      const themed = win(9, [...team, SpeciesId.PIDGEOT], SpeciesId.ZAPDOS);
      expect(themed).toHaveProperty(`legend-team-${PokemonType.FLYING}`, 1);
      expect(themed).not.toHaveProperty(`legend-team-${PokemonType.FLYING}-losing-3`);
      expect(themed).not.toHaveProperty(`legend-full-team-${PokemonType.FLYING}`);
    });

    it("want the legendary itself on the team where they say so", () => {
      const progress = win(0, [SpeciesId.CHARIZARD, SpeciesId.PIKACHU], SpeciesId.ZAPDOS);
      expect(progress).toHaveProperty("legend-losing-0", 1);
      expect(progress).not.toHaveProperty(`legend-of-type-${PokemonType.ELECTRIC}`);
    });
  });
});

describe("Pokelocke hidden abilities", () => {
  it("open up for a starter that wins a run, once", () => {
    const system = createSystem();
    const session = createSession("hidden");
    const { node, ...battle } = getPokelockeBattleSequence(session.generatedPlan).at(-1)!;
    const win = () => recordClearedNode(system, session, { node, ...battle }, []);
    recordClearedNode(system, session, getPokelockeBattleSequence(session.generatedPlan)[0], []);
    expect(system.hiddenAbilityUnlocks ?? []).toEqual([]);
    expect(win()).toContainEqual({ kind: "hiddenAbility", speciesId: SpeciesId.CHARMANDER });
    expect(system.hiddenAbilityUnlocks).toEqual([SpeciesId.CHARMANDER]);
    expect(win().filter(({ kind }) => kind === "hiddenAbility")).toEqual([]);
  });
});

describe("Pokelocke catches", () => {
  it("can be starters for good, legendaries included", () => {
    const system = createSystem();
    const first = createSession("first", SpeciesId.RIOLU, SpeciesId.MEWTWO, SpeciesId.BULBASAUR);
    expect(getSource(system, SpeciesId.MEWTWO)).toBe("locked");
    expect(recordCatches(system, first)).toEqual([{ kind: "caught", speciesIds: [SpeciesId.RIOLU, SpeciesId.MEWTWO] }]);
    expect(recordCatches(system, first)).toEqual([]);
    recordFinishedRun(system, first);

    const second = createSession("second", SpeciesId.SHINX);
    recordCatches(system, second);
    recordFinishedRun(system, second);
    for (const speciesId of [SpeciesId.RIOLU, SpeciesId.MEWTWO, SpeciesId.SHINX]) {
      expect(getSource(system, speciesId)).toBe("caught");
    }
    expect(getSource(system, SpeciesId.BULBASAUR)).toBe("base");
  });

  it("do not count if the Pokemon got away", () => {
    const system = createSystem();
    const session = createSession("escaped", SpeciesId.RIOLU);
    session.routeCatchLedger[0].caught = false;
    expect(recordCatches(system, session)).toEqual([]);
    expect(getSource(system, SpeciesId.RIOLU)).toBe("locked");
  });

  it("bring the first form of whatever was caught", () => {
    expect(getFirstStage(SpeciesId.SALAMENCE)).toBe(SpeciesId.BAGON);
    expect(getStartersOf(SpeciesId.GYARADOS)).toEqual([SpeciesId.MAGIKARP]);
    expect(getStartersOf(SpeciesId.RAICHU)).toEqual([SpeciesId.PIKACHU, SpeciesId.PICHU]);
  });

  it("are read from the Pokedex of an older save, once", () => {
    const system: PokelockeSystemData = {
      ...createSystem(),
      previousRunCaughtFamilies: [SpeciesId.SHINX],
      permanentStarterUnlocks: [SpeciesId.MEW],
    };
    importCaughtStarters(system, {
      [SpeciesId.SALAMENCE]: { caughtCount: 1 },
      [SpeciesId.ZAPDOS]: { caughtCount: 2 },
      [SpeciesId.RIOLU]: { caughtCount: 0 },
    });
    expect(getSource(system, SpeciesId.BAGON)).toBe("caught");
    expect(getSource(system, SpeciesId.ZAPDOS)).toBe("caught");
    expect(getSource(system, SpeciesId.SHINX)).toBe("caught");
    expect(getSource(system, SpeciesId.RIOLU)).toBe("locked");
    // What was unlocked in another way stays that way.
    expect(getSource(system, SpeciesId.MEW)).toBe("earned");

    importCaughtStarters(system, { [SpeciesId.RIOLU]: { caughtCount: 1 } });
    expect(getSource(system, SpeciesId.RIOLU)).toBe("locked");
  });
});

describe("Pokelocke shiny starters", () => {
  const win = (system: PokelockeSystemData, team: SpeciesId[], nodeId = "champion") => {
    const session = createSession("shiny");
    const battle = getPokelockeBattleSequence(session.generatedPlan).findLast(({ node }) => node.id === nodeId)!;
    return recordClearedNode(system, session, battle, team).filter(({ kind }) => kind === "shiny");
  };
  const getWinners = (system: PokelockeSystemData) =>
    getStarterOptions(system)
      .filter(({ hasWon }) => hasWon)
      .map(({ speciesId }) => speciesId);

  it("come from winning with somebody of the same line, once", () => {
    const system = createSystem();
    expect(win(system, [SpeciesId.LUCARIO], "gym-8")).toEqual([]);
    expect(getWinners(system)).toEqual([]);

    const speciesIds = [SpeciesId.RIOLU, SpeciesId.PICHU, SpeciesId.MEWTWO];
    const team = [SpeciesId.LUCARIO, SpeciesId.RAICHU, SpeciesId.MEWTWO];
    expect(win(system, team)).toEqual([{ kind: "shiny", speciesIds }]);
    expect(win(system, team)).toEqual([]);
    expect(getWinners(system).sort((x, y) => x - y)).toEqual([
      SpeciesId.PIKACHU,
      SpeciesId.MEWTWO,
      SpeciesId.PICHU,
      SpeciesId.RIOLU,
    ]);
    // A win is not a catch.
    expect(getSource(system, SpeciesId.RIOLU)).toBe("locked");
  });
});

describe("Pokelocke carry-over bonus", () => {
  it("goes to every catch of the last run only, but never to a legendary", () => {
    const system = createSystem();
    recordFinishedRun(
      system,
      createSession("run", SpeciesId.CHARIZARD, SpeciesId.NINETALES, SpeciesId.PIDGEY, SpeciesId.MEWTWO),
    );
    const carried = getStarterOptions(system).filter(option => option.isCarriedOver);
    expect(carried.map(({ speciesId }) => speciesId).sort((a, b) => a - b)).toEqual([
      SpeciesId.CHARMANDER,
      SpeciesId.PIDGEY,
      SpeciesId.VULPIX,
    ]);

    recordFinishedRun(system, createSession("next", SpeciesId.SHINX));
    expect(getStarterOptions(system).filter(option => option.isCarriedOver)).toHaveLength(1);
    expect(isCarriedOver(system, SpeciesId.PIDGEY)).toBe(false);
  });
});

describe("Pokelocke starter list", () => {
  const filters: StarterFilters = { generation: null, type: null, show: "available", sort: "number", name: "" };

  it("starts out with the regular starters only", () => {
    const options = getStarterOptions(createSystem());
    expect(filterStarters(options, filters).map(option => option.speciesId)).toEqual(
      [...defaultStarterSpecies].sort((a, b) => a - b),
    );
    expect(filterStarters(options, { ...filters, show: "all" })).toHaveLength(getAllStarterSpecies().length);
  });

  it("filters by generation, type and name, with the last catches first", () => {
    const system = createSystem();
    system.caughtStarters = [SpeciesId.VULPIX];
    system.previousRunCaughtFamilies = [SpeciesId.VULPIX];
    const options = getStarterOptions(system);
    const names = (changes: Partial<StarterFilters>) =>
      filterStarters(options, { ...filters, ...changes }).map(option => getPokemonSpecies(option.speciesId).name);
    expect(names({ type: PokemonType.FIRE, generation: 1 })).toEqual(["Vulpix", "Charmander"]);
    expect(names({ name: "squ" })).toEqual(["Squirtle"]);
    expect(names({ show: "locked", name: "squ" })).not.toContain("Squirtle");
  });
});
