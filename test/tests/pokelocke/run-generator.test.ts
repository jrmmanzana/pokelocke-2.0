import { PokemonType } from "#enums/pokemon-type";
import { SpeciesId } from "#enums/species-id";
import { getBattleFinds } from "#pokelocke/content/battle-finds";
import { EVIL_TEAM_AFTER_BADGE, POKELOCKE_GYM_LEVEL_CAPS } from "#pokelocke/content/gym-plan";
import { getPokelockeRouteItemReward } from "#pokelocke/content/route-item-rewards";
import { getFinalForm, getTrainerSpeciesPool } from "#pokelocke/content/species-pools";
import { getPokelockeItemDefinition } from "#pokelocke/items/item-catalog";
import {
  createInitialPokelockeSessionData,
  generatePokelockeRunPlan,
  getWildLevel,
  upgradePokelockeSession,
} from "#pokelocke/run/run-generator";
import { PokelockeNodeKind } from "#pokelocke/run/run-node";
import { getPokelockeBattleSequence } from "#pokelocke/run/run-progress";
import { getEnumValues } from "#utils/enums";
import { getPokemonSpecies } from "#utils/pokemon-utils";
import { describe, expect, it } from "vitest";

const SEEDS = ["alpha", "beta", "gamma", "delta", "epsilon", "zeta", "eta", "theta"];

describe("Pokelocke run generator", () => {
  it("creates the same plan for the same seed, and different plans for different seeds", () => {
    expect(generatePokelockeRunPlan("same")).toEqual(generatePokelockeRunPlan("same"));
    expect(generatePokelockeRunPlan("one")).not.toEqual(generatePokelockeRunPlan("two"));
  });

  it("lays out the routes, the gyms, the evil team, and the final gauntlet", () => {
    const { nodes } = generatePokelockeRunPlan("layout");
    const count = (kind: PokelockeNodeKind) => nodes.filter(node => node.kind === kind).length;

    expect(count(PokelockeNodeKind.ROUTE)).toBe(16);
    expect(count(PokelockeNodeKind.GYM)).toBe(8);
    expect(nodes.slice(0, 4).map(node => node.id)).toEqual(["rival", "route-1", "route-2", "gym-1"]);
    const hideout = nodes.findIndex(node => node.kind === PokelockeNodeKind.EVIL_TEAM);
    expect(nodes[hideout - 1].badgeNumber).toBe(EVIL_TEAM_AFTER_BADGE);
    expect(nodes.slice(-3).map(node => node.id)).toEqual(["victory-road", "elite-four", "champion"]);
  });

  it.each(SEEDS)("builds a valid run from seed %s", seed => {
    const plan = generatePokelockeRunPlan(seed);

    expect(new Set(plan.gymTypes).size).toBe(8);
    expect(new Set(plan.eliteFourTypes).size).toBe(4);
    for (const node of plan.nodes) {
      for (const { opponent: trainer } of node.steps) {
        if (!trainer) {
          continue;
        }
        expect(trainer.team.length, trainer.id).toBeGreaterThan(0);
        expect(trainer.team.length, trainer.id).toBeLessThanOrEqual(6);
        expect(new Set(trainer.team.map(member => member.speciesId)).size, trainer.id).toBe(trainer.team.length);
        for (const { speciesId, level, heldItemId } of trainer.team) {
          expect(getPokemonSpecies(speciesId), trainer.id).toBeDefined();
          expect(level, trainer.id).toBeGreaterThan(0);
          expect(level, trainer.id).toBeLessThanOrEqual(node.levelCap);
          if (heldItemId) {
            expect(getPokelockeItemDefinition(heldItemId)?.category).toBe("heldItem");
          }
        }
      }
      if (node.kind === PokelockeNodeKind.ROUTE) {
        const reward = getPokelockeRouteItemReward(node.itemRewardId!, node.badges!, "reward");
        expect(getPokelockeItemDefinition(reward!.itemId), node.itemRewardId).not.toBeNull();
      }
    }
  });

  it("puts each gym leader's ace at the level cap", () => {
    const gyms = generatePokelockeRunPlan("aces").nodes.filter(node => node.kind === PokelockeNodeKind.GYM);
    expect(gyms.map(gym => gym.steps.at(-1)!.opponent!.team.at(-1)!.level)).toEqual([...POKELOCKE_GYM_LEVEL_CAPS]);
    expect(gyms.map(gym => gym.levelCap)).toEqual([...POKELOCKE_GYM_LEVEL_CAPS]);
  });

  it("keeps the whole team of the second leader within a level of the cap", () => {
    const [first, second, third] = generatePokelockeRunPlan("gaps").nodes.filter(
      node => node.kind === PokelockeNodeKind.GYM,
    );
    const getLevels = (gym: typeof first) => gym.steps.at(-1)!.opponent!.team.map(({ level }) => level);
    expect(getLevels(first)).toEqual([12, 14]);
    expect(getLevels(second)).toEqual([20, 20, 21]);
    expect(getLevels(third)).toEqual([25, 25, 26, 27]);
  });

  it("leads up to a Champion at the level cap, with the Elite Four just below it", () => {
    const { nodes } = generatePokelockeRunPlan("finale");
    const [eliteFour, champion] = [PokelockeNodeKind.ELITE_FOUR, PokelockeNodeKind.CHAMPION].map(kind => {
      const { levelCap, steps } = nodes.find(node => node.kind === kind)!;
      return steps.flatMap(({ opponent }) =>
        opponent ? [levelCap - Math.max(...opponent.team.map(({ level }) => level))] : [],
      );
    });
    expect(eliteFour).toEqual([4, 3, 2, 1]);
    expect(champion).toEqual([0]);
  });

  it("never sends powerful species against an early team", () => {
    for (const type of getEnumValues(PokemonType).filter(
      type => type >= PokemonType.NORMAL && type <= PokemonType.FAIRY,
    )) {
      const pool = getTrainerSpeciesPool([type], 2);
      expect(pool.length, PokemonType[type]).toBeGreaterThanOrEqual(6);
      for (const speciesId of pool) {
        expect(getPokemonSpecies(speciesId).baseTotal, SpeciesId[speciesId]).toBeLessThanOrEqual(460);
      }
    }
  });

  it("arms opponents better as the run goes on, and never with items the game does not hand out", () => {
    for (const seed of SEEDS) {
      const { nodes } = generatePokelockeRunPlan(seed);
      const leaders = nodes.filter(node => node.kind === PokelockeNodeKind.GYM).map(gym => gym.steps.at(-1)!.opponent!);
      const armed = leaders.map(({ team }) => team.filter(member => member.heldItemId).length);
      expect(armed).toEqual([...armed].sort((a, b) => a - b));
      expect(armed.at(-1)).toBeGreaterThan(armed[0]);
      expect(leaders.map(({ team }) => team.at(-1)!.teraType !== undefined)).toEqual(
        leaders.map((_, index) => index >= 4),
      );
      const items = nodes.flatMap(({ steps }) => steps).flatMap(({ opponent }) => opponent?.team ?? []);
      for (const { heldItemId } of items) {
        expect(["multi-lens", "mystical-rock", "choice-band", "choice-specs", "choice-scarf"]).not.toContain(
          heldItemId,
        );
      }
    }
  });

  it("gives everyone on the Champion's team a different item", () => {
    for (const seed of SEEDS) {
      const { team } = generatePokelockeRunPlan(seed).nodes.at(-1)!.steps[0].opponent!;
      const items = new Set(team.map(({ heldItemId }) => heldItemId));
      expect(items.has(undefined)).toBe(false);
      expect(items.size).toBe(6);
    }
  });

  it("keeps filler out of the final teams", () => {
    for (const seed of SEEDS) {
      const { team } = generatePokelockeRunPlan(seed).nodes.at(-1)!.steps[0].opponent!;
      for (const { speciesId } of team) {
        expect(getFinalForm(speciesId).baseTotal, SpeciesId[speciesId]).toBeGreaterThanOrEqual(510);
      }
    }
  });

  it("keeps wild Pokemon weaker than the trainers of the same route", () => {
    const routes = generatePokelockeRunPlan("wild").nodes.filter(node => node.kind === PokelockeNodeKind.ROUTE);
    expect(routes[0].steps[0].wildLevel).toBeLessThanOrEqual(5);
    for (const { id, steps } of routes.filter(route => route.steps.length > 1)) {
      const trainerLevels = steps.flatMap(step => step.opponent?.team.map(member => member.level) ?? []);
      expect(steps[0].wildLevel, id).toBeLessThan(Math.min(...trainerLevels));
    }
  });

  it("lowers the wild levels of runs that are already under way", () => {
    const session = createInitialPokelockeSessionData("under-way");
    session.generatedPlan.nodes[1].steps[0].wildLevel = 10;
    session.progress.nextBattleIndex = 0;
    expect(upgradePokelockeSession(session).generatedPlan.nodes[1].steps[0].wildLevel).toBe(getWildLevel(1, 0));
  });

  it("rewards every trainer but the Champion, and bosses with a held item", () => {
    const session = createInitialPokelockeSessionData("finds");
    for (const battle of getPokelockeBattleSequence(session.generatedPlan)) {
      const [find] = getBattleFinds(session, battle);
      if (!battle.step.opponent || battle.node.kind === PokelockeNodeKind.CHAMPION) {
        expect(find, battle.step.id).toBeUndefined();
        continue;
      }
      const item = getPokelockeItemDefinition(find.itemId);
      expect(item, find.itemId).not.toBeNull();
      expect(getBattleFinds(session, battle)[0]).toEqual(find);
      if (battle.endsNode && battle.node.kind === PokelockeNodeKind.GYM) {
        expect(item!.category).toBe("heldItem");
      }
    }
  });

  it("starts the player with Poke Balls, so that the first route's catch is possible", () => {
    const session = createInitialPokelockeSessionData("balls");
    expect(session.bag.find(entry => entry.itemId === "poke-ball")?.quantity).toBeGreaterThan(0);
  });

  it("keeps current sessions as they are", () => {
    const session = createInitialPokelockeSessionData("upgrade");
    const before = structuredClone(session);
    expect(upgradePokelockeSession(session, [5, 14])).toBe(session);
    expect(session).toEqual(before);
  });
});
