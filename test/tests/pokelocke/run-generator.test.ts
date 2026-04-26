import { generatePokelockeMvpRunPlan } from "#pokelocke/run/run-generator";
import { PokelockeRouteStepKind } from "#pokelocke/run/run-node";
import { describe, expect, it } from "vitest";

describe("Pokelocke run generator", () => {
  it("generates the same MVP plan for the same seed", () => {
    const firstPlan = generatePokelockeMvpRunPlan("seed-a");
    const secondPlan = generatePokelockeMvpRunPlan("seed-a");

    expect(secondPlan).toEqual(firstPlan);
  });

  it("generates non-repeating MVP gym types", () => {
    const plan = generatePokelockeMvpRunPlan("gym-seed");
    const uniqueGymTypes = new Set(plan.gymTypes);

    expect(plan.gymTypes).toHaveLength(2);
    expect(uniqueGymTypes.size).toBe(plan.gymTypes.length);
    expect(plan.gymNodes.map(gym => gym.gymType)).toEqual(plan.gymTypes);
  });

  it("generates four route nodes with three biome choices and the MVP step structure", () => {
    const plan = generatePokelockeMvpRunPlan("route-seed");

    expect(plan.routeNodes).toHaveLength(4);
    for (const route of plan.routeNodes) {
      expect(route.biomeChoices).toHaveLength(3);
      expect(new Set(route.biomeChoices).size).toBe(route.biomeChoices.length);
      expect(route.steps.map(step => step.kind)).toEqual([
        PokelockeRouteStepKind.WILD_ENCOUNTER,
        PokelockeRouteStepKind.ITEM_REWARD,
        PokelockeRouteStepKind.TRAINER_BATTLE,
        PokelockeRouteStepKind.TRAINER_BATTLE,
      ]);
    }
  });
});
