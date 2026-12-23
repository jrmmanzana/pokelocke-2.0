import { SpeciesId } from "#enums/species-id";
import { getBattleFinds } from "#pokelocke/content/battle-finds";
import { getLegendaryEncounter } from "#pokelocke/content/legendaries";
import { recordFinishedRun } from "#pokelocke/rules/legacy-starters";
import { createInitialPokelockeSessionData } from "#pokelocke/run/run-generator";
import { PokelockeNodeKind } from "#pokelocke/run/run-node";
import { getPokelockeBattleSequence } from "#pokelocke/run/run-progress";
import type { PokelockeSessionData, PokelockeSystemData } from "#pokelocke/run/run-state";
import { describe, expect, it } from "vitest";

const SEEDS = Array.from({ length: 200 }, (_, index) => `legend-${index}`);

function getBattles(session: PokelockeSessionData) {
  return getPokelockeBattleSequence(session.generatedPlan);
}

describe("Pokelocke legendaries", () => {
  it("guarantees one right after the evil team, with a Master Ball from its boss", () => {
    for (const seed of SEEDS) {
      const session = createInitialPokelockeSessionData(seed);
      const battles = getBattles(session);
      const index = battles.findIndex(({ node }) => node.kind === PokelockeNodeKind.LEGENDARY);
      const boss = battles[index - 1];
      expect(boss.step.id).toBe("evil-team-boss");
      expect(boss.step.healer).toBeDefined();
      expect(getBattleFinds(session, boss)).toContainEqual({ itemId: "master-ball", quantity: 1 });

      const legendary = getLegendaryEncounter(session, battles[index])!;
      expect(legendary.legendary || legendary.subLegendary, legendary.name).toBe(true);
      expect(getLegendaryEncounter(session, battles[index])).toBe(legendary);
      session.caughtFamilies.push(legendary.getRootSpeciesId(true));
      expect(getLegendaryEncounter(session, battles[index])).not.toBe(legendary);
    }
  });

  it("sometimes lets one roam the late routes, and never the early ones", () => {
    const roaming = SEEDS.flatMap(seed => {
      const session = createInitialPokelockeSessionData(seed);
      return getBattles(session)
        .filter(battle => battle.node.kind === PokelockeNodeKind.ROUTE && getLegendaryEncounter(session, battle))
        .map(({ node }) => node.badges!);
    });
    expect(Math.min(...roaming)).toBe(5);
    // About six late routes at 10% each
    expect(roaming.length / SEEDS.length).toBeGreaterThan(0.4);
    expect(roaming.length / SEEDS.length).toBeLessThan(0.8);
  });

  it("does not offer a caught legendary as the next starter", () => {
    const session = createInitialPokelockeSessionData("starter");
    for (const [index, familyId] of [SpeciesId.ZAPDOS, SpeciesId.SHINX].entries()) {
      session.routeCatchLedger.push({ routeNodeId: `route-${index}`, familyId, speciesId: familyId, caught: true });
    }
    const system: PokelockeSystemData = {
      previousRunCaughtFamilies: [],
      previousRunLegacyStarterOptions: [],
      permanentStarterUnlocks: [],
      townUpgradeUnlocks: [],
      achievementProgress: {},
    };
    recordFinishedRun(system, session);
    expect(system.previousRunLegacyStarterOptions).toEqual([SpeciesId.SHINX]);
  });
});
