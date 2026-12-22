import { defaultStarterSpecies } from "#app/constants";
import { PokemonType } from "#enums/pokemon-type";
import { SpeciesId } from "#enums/species-id";
import { POKELOCKE_GYM_TYPE_POOL } from "#pokelocke/content/gym-plan";
import { POKELOCKE_ACHIEVEMENTS } from "#pokelocke/rules/achievements";
import {
  chooseCarryOver,
  getCarryOver,
  getStarterForm,
  getStarterOptions,
  isCarryOverUndecided,
  recordFinishedRun,
} from "#pokelocke/rules/legacy-starters";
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

function clearNode(system: PokelockeSystemData, session: PokelockeSessionData, nodeId: string) {
  const battle = getPokelockeBattleSequence(session.generatedPlan).findLast(({ node }) => node.id === nodeId)!;
  return recordClearedNode(system, session, battle).map(event =>
    event.kind === "achievement" ? event.achievement.speciesId : null,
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

  it("only ask for gyms that exist", () => {
    const impossible = POKELOCKE_ACHIEVEMENTS.filter(({ counter }) => {
      const type = counter.startsWith("beat-type-") ? (Number(counter.slice(10)) as PokemonType) : null;
      return type !== null && !POKELOCKE_GYM_TYPE_POOL.includes(type);
    });
    expect(impossible.map(({ description }) => description)).toEqual([]);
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

  it("reward cleared stages, and flawless ones more", () => {
    const system = createSystem();
    const session = createSession("stages");
    expect(clearNode(system, session, "gym-1")).toContain(SpeciesId.WO_CHIEN);
    session.deathBox.push({} as PokelockeSessionData["deathBox"][number]);
    expect(clearNode(system, session, "gym-2")).not.toContain(SpeciesId.CHIEN_PAO);
    expect(clearNode(system, session, "gym-3")).toContain(SpeciesId.RIOLU);
    expect(clearNode(system, session, "evil-team")).toContain(SpeciesId.LARVITAR);
    expect(clearNode(system, session, "victory-road")).toContain(SpeciesId.DRATINI);
  });

  it("reward wins by starter type and by losses", () => {
    const system = createSystem();
    const session = createSession("champion");
    session.deathBox = Array.from({ length: 3 }, () => ({}) as PokelockeSessionData["deathBox"][number]);
    const unlocked = clearNode(system, session, "champion");
    expect(unlocked).toEqual(expect.arrayContaining([SpeciesId.BELDUM, SpeciesId.HO_OH, SpeciesId.RESHIRAM]));
    expect(unlocked).not.toContain(SpeciesId.ARCEUS);
    expect(unlocked).not.toContain(SpeciesId.KYOGRE);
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

describe("Pokelocke carry-over", () => {
  it("regresses evolved catches to their first form", () => {
    expect(getStarterForm(SpeciesId.SALAMENCE)).toBe(SpeciesId.BAGON);
    expect(getStarterForm(SpeciesId.GYARADOS)).toBe(SpeciesId.MAGIKARP);
  });

  it("brings along the one Pokemon the player picks, for one run", () => {
    const system = createSystem();
    recordFinishedRun(system, createSession("run", SpeciesId.GYARADOS, SpeciesId.PIDGEY, SpeciesId.BULBASAUR));
    expect(system.previousRunLegacyStarterOptions).toEqual([SpeciesId.MAGIKARP, SpeciesId.PIDGEY]);
    expect(isCarryOverUndecided(system)).toBe(true);
    expect(getSource(system, SpeciesId.MAGIKARP)).toBe("locked");

    chooseCarryOver(system, SpeciesId.MAGIKARP);
    expect(getCarryOver(system)).toBe(SpeciesId.MAGIKARP);
    expect(getSource(system, SpeciesId.MAGIKARP)).toBe("legacy");
    expect(getSource(system, SpeciesId.PIDGEY)).toBe("locked");

    recordFinishedRun(system, createSession("next"));
    expect(getCarryOver(system)).toBeNull();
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

  it("filters by generation, type and name, with the carry-over first", () => {
    const system = createSystem();
    chooseCarryOver(system, SpeciesId.VULPIX);
    const options = getStarterOptions(system);
    const names = (changes: Partial<StarterFilters>) =>
      filterStarters(options, { ...filters, ...changes }).map(option => getPokemonSpecies(option.speciesId).name);
    expect(names({ type: PokemonType.FIRE, generation: 1 })).toEqual(["Vulpix", "Charmander"]);
    expect(names({ name: "squ" })).toEqual(["Squirtle"]);
    expect(names({ show: "locked", name: "squ" })).not.toContain("Squirtle");
  });
});
