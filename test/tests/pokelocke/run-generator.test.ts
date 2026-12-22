import { PokemonType } from "#enums/pokemon-type";
import { SpeciesId } from "#enums/species-id";
import { EVIL_TEAM_AFTER_BADGE, POKELOCKE_GYM_LEVEL_CAPS } from "#pokelocke/content/gym-plan";
import { getPokelockeRouteItemReward } from "#pokelocke/content/route-item-rewards";
import { getTrainerSpeciesPool } from "#pokelocke/content/species-pools";
import { getPokelockeItemDefinition } from "#pokelocke/items/item-catalog";
import {
  createInitialPokelockeSessionData,
  generatePokelockeRunPlan,
  POKELOCKE_PLAN_VERSION,
  upgradePokelockeSession,
} from "#pokelocke/run/run-generator";
import { PokelockeNodeKind } from "#pokelocke/run/run-node";
import { getEnumValues } from "#utils/enums";
import { getPokemonSpecies } from "#utils/pokemon-utils";
import { describe, expect, it } from "vitest";

const SEEDS = ["alpha", "beta", "gamma", "delta", "epsilon", "zeta", "eta", "theta"];

describe("Pokelocke run generator", () => {
  it("creates the same plan for the same seed, and different plans for different seeds", () => {
    expect(generatePokelockeRunPlan("same")).toEqual(generatePokelockeRunPlan("same"));
    expect(generatePokelockeRunPlan("one")).not.toEqual(generatePokelockeRunPlan("two"));
  });

  it("lays out two routes per gym, the evil team, and the final gauntlet", () => {
    const { nodes } = generatePokelockeRunPlan("layout");
    const count = (kind: PokelockeNodeKind) => nodes.filter(node => node.kind === kind).length;

    expect(count(PokelockeNodeKind.ROUTE)).toBe(16);
    expect(count(PokelockeNodeKind.GYM)).toBe(8);
    expect(nodes.slice(0, 3).map(node => node.id)).toEqual(["route-1", "route-2", "gym-1"]);
    expect(nodes.findIndex(node => node.kind === PokelockeNodeKind.EVIL_TEAM)).toBe(EVIL_TEAM_AFTER_BADGE * 3);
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
        expect(new Set(node.biomeChoices).size).toBe(3);
        const reward = getPokelockeRouteItemReward(node.itemRewardId!);
        expect(getPokelockeItemDefinition(reward!.itemId), node.itemRewardId).not.toBeNull();
      }
    }
  });

  it("puts each gym leader's ace at the level cap", () => {
    const gyms = generatePokelockeRunPlan("aces").nodes.filter(node => node.kind === PokelockeNodeKind.GYM);
    expect(gyms.map(gym => gym.steps.at(-1)!.opponent!.team.at(-1)!.level)).toEqual([...POKELOCKE_GYM_LEVEL_CAPS]);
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

  it("starts the player with Poke Balls, so that the first route's catch is possible", () => {
    const session = createInitialPokelockeSessionData("balls");
    expect(session.bag.find(entry => entry.itemId === "poke-ball")?.quantity).toBeGreaterThan(0);
  });

  it("keeps current sessions as they are and restarts ones with an older plan", () => {
    const session = createInitialPokelockeSessionData("upgrade");
    expect(upgradePokelockeSession(session)).toBe(session);

    const old = { ...session, generatedPlan: { ...session.generatedPlan, version: 1 } };
    old.progress.nextBattleIndex = 7;
    const upgraded = upgradePokelockeSession(old);
    expect(upgraded.generatedPlan.version).toBe(POKELOCKE_PLAN_VERSION);
    expect(upgraded.progress.nextBattleIndex).toBe(0);
  });
});
