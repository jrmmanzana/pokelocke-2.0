import { defaultStarterSpecies } from "#app/constants";
import { PokemonType } from "#enums/pokemon-type";
import { SpeciesId } from "#enums/species-id";
import { POKELOCKE_ACHIEVEMENTS } from "#pokelocke/rules/achievements";
import { getStarterForm, getStarterOptions, recordFinishedRun } from "#pokelocke/rules/legacy-starters";
import {
  CATCHES_PER_EGG,
  getAllStarterSpecies,
  getEggPool,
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
    previousRunLegacyStarterOptions: [],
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
  it("cover every legendary, each with a goal of its own", () => {
    const covered = POKELOCKE_ACHIEVEMENTS.map(achievement => achievement.speciesId);
    const missing = getAllStarterSpecies().filter(id => isLegendaryStarter(id) && !covered.includes(id));
    expect(missing.map(id => SpeciesId[id])).toEqual([]);
    expect(new Set(covered).size).toBe(covered.length);

    const goals = POKELOCKE_ACHIEVEMENTS.map(({ counter, goal }) => `${counter}:${goal}`);
    expect(goals.filter((goal, index) => goals.indexOf(goal) !== index)).toEqual([]);
  });

  it("make every legendary take a win in a run with a caught legendary", () => {
    const easy = POKELOCKE_ACHIEVEMENTS.filter(
      ({ speciesId, counter }) => isLegendaryStarter(speciesId) && !counter.startsWith("legend-"),
    );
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

  it("add up catches of a type across runs, counting each route once", () => {
    const system = createSystem();
    const first = createSession("first", SpeciesId.MAGIKARP, SpeciesId.TENTACOOL);
    expect(recordCatches(system, first)).toEqual([]);
    expect(recordCatches(system, first)).toEqual([]);

    const events = recordCatches(system, createSession("second", SpeciesId.STARYU));
    expect(events).toMatchObject([{ kind: "achievement", achievement: { speciesId: SpeciesId.POLIWAG } }]);
    expect(getSource(system, SpeciesId.POLIWAG)).toBe("unlocked");
  });

  it("reward cleared stages with ordinary species only", () => {
    const system = createSystem();
    const session = createSession("stages", SpeciesId.ZAPDOS);
    expect(clearNode(system, session, "gym-1")).toEqual([]);
    expect(clearNode(system, session, "gym-3")).toEqual([SpeciesId.RIOLU]);
    expect(clearNode(system, session, "evil-team")).toEqual([SpeciesId.LARVITAR]);
    expect(clearNode(system, session, "victory-road")).toEqual([SpeciesId.DRATINI]);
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
      expect(clearNode(system, createSession("none", SpeciesId.PIDGEY), "champion", team)).toEqual([SpeciesId.BELDUM]);
      const escaped = createSession("escaped", SpeciesId.ZAPDOS);
      escaped.routeCatchLedger[0].caught = false;
      expect(clearNode(system, escaped, "champion", team)).toEqual([]);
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

describe("Pokelocke eggs", () => {
  const catches = [SpeciesId.RATTATA, SpeciesId.PIDGEY, SpeciesId.SPINARAK, SpeciesId.VULPIX, SpeciesId.SHINX];

  it(`hatch an ordinary new starter after ${CATCHES_PER_EGG} catches, the same one after a reload`, () => {
    const hatch = () => {
      const system = createSystem();
      const eggs = recordCatches(system, createSession("egg", ...catches)).filter(event => event.kind === "egg");
      expect(eggs).toHaveLength(1);
      expect(getSource(system, eggs[0].speciesId)).toBe("unlocked");
      return eggs[0].speciesId;
    };
    const hatchling = hatch();
    expect(isLegendaryStarter(hatchling)).toBe(false);
    expect(hatch()).toBe(hatchling);
  });

  it("can eventually unlock everything that is not an achievement", () => {
    const system = createSystem();
    const reachable = new Set([
      ...getEggPool(system),
      ...defaultStarterSpecies,
      ...POKELOCKE_ACHIEVEMENTS.map(achievement => achievement.speciesId),
    ]);
    expect(getAllStarterSpecies().filter(id => !reachable.has(id))).toEqual([]);
  });
});

describe("Pokelocke catches of the last run", () => {
  it("regresses evolved catches to their first form", () => {
    expect(getStarterForm(SpeciesId.SALAMENCE)).toBe(SpeciesId.BAGON);
    expect(getStarterForm(SpeciesId.GYARADOS)).toBe(SpeciesId.MAGIKARP);
  });

  it("temporarily unlocks every catch of the last run", () => {
    const system = createSystem();
    recordFinishedRun(system, createSession("run", SpeciesId.GYARADOS, SpeciesId.PIDGEY, SpeciesId.BULBASAUR));
    expect(getSource(system, SpeciesId.MAGIKARP)).toBe("legacy");
    expect(getSource(system, SpeciesId.PIDGEY)).toBe("legacy");
    expect(getSource(system, SpeciesId.BULBASAUR)).toBe("base");
    expect(system.permanentStarterUnlocks).toEqual([]);

    recordFinishedRun(system, createSession("next", SpeciesId.SHINX));
    expect(getSource(system, SpeciesId.MAGIKARP)).toBe("locked");
    expect(getSource(system, SpeciesId.SHINX)).toBe("legacy");
  });
});

describe("Pokelocke carry-over bonus", () => {
  it("goes to every catch of the last run, unlocked or not, but never to a legendary", () => {
    const system = createSystem();
    system.permanentStarterUnlocks.push(SpeciesId.VULPIX);
    recordFinishedRun(
      system,
      createSession("run", SpeciesId.CHARIZARD, SpeciesId.NINETALES, SpeciesId.PIDGEY, SpeciesId.MEWTWO),
    );
    const carried = getStarterOptions(system).filter(({ isCarriedOver }) => isCarriedOver);
    expect(carried.map(({ speciesId }) => speciesId).sort((a, b) => a - b)).toEqual([
      SpeciesId.CHARMANDER,
      SpeciesId.PIDGEY,
      SpeciesId.VULPIX,
    ]);

    recordFinishedRun(system, createSession("next", SpeciesId.SHINX));
    expect(getStarterOptions(system).filter(({ isCarriedOver }) => isCarriedOver)).toHaveLength(1);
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
    system.previousRunLegacyStarterOptions = [SpeciesId.VULPIX];
    const options = getStarterOptions(system);
    const names = (changes: Partial<StarterFilters>) =>
      filterStarters(options, { ...filters, ...changes }).map(option => getPokemonSpecies(option.speciesId).name);
    expect(names({ type: PokemonType.FIRE, generation: 1 })).toEqual(["Vulpix", "Charmander"]);
    expect(names({ name: "squ" })).toEqual(["Squirtle"]);
    expect(names({ show: "locked", name: "squ" })).not.toContain("Squirtle");
  });
});
