import { SpeciesId } from "#enums/species-id";
import { getBattleFinds } from "#pokelocke/content/battle-finds";
import { getLegendaryEncounter } from "#pokelocke/content/legendaries";
import { recordFinishedRun } from "#pokelocke/rules/legacy-starters";
import { createInitialPokelockeSessionData, upgradePokelockeSession } from "#pokelocke/run/run-generator";
import { PokelockeNodeKind } from "#pokelocke/run/run-node";
import { getPokelockeBattleSequence, isTownDue, peekNextPokelockeBattle } from "#pokelocke/run/run-progress";
import type { PokelockeSessionData, PokelockeSystemData } from "#pokelocke/run/run-state";
import { beforeAll, describe, expect, it } from "vitest";

const SEEDS = Array.from({ length: 200 }, (_, index) => `legend-${index}`);

function getBattles(session: PokelockeSessionData) {
  return getPokelockeBattleSequence(session.generatedPlan);
}

/** A run as it was saved before the guaranteed legendary existed. */
function createOldSession(nextBattleIndex: number, settledBattleIndex = nextBattleIndex): PokelockeSessionData {
  const session = createInitialPokelockeSessionData("old");
  const { nodes } = session.generatedPlan;
  nodes.splice(
    nodes.findIndex(node => node.kind === PokelockeNodeKind.LEGENDARY),
    1,
  );
  Object.assign(session.progress, { nextBattleIndex, settledBattleIndex });
  return session;
}

describe("Pokelocke legendaries", () => {
  it("guarantees one right after the evil team, with a Master Ball from its boss", () => {
    for (const seed of SEEDS) {
      const session = createInitialPokelockeSessionData(seed);
      const battles = getBattles(session);
      const index = battles.findIndex(({ node }) => node.kind === PokelockeNodeKind.LEGENDARY);
      const boss = battles[index - 1];
      expect(boss.step.id).toBe("evil-team-boss");
      expect(boss.step.healAfter).toBe(true);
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
        .map(({ node }) => Number(node.id.split("-")[1]));
    });
    expect(Math.min(...roaming)).toBe(11);
    // Six late routes at 10% each
    expect(roaming.length / SEEDS.length).toBeGreaterThan(0.4);
    expect(roaming.length / SEEDS.length).toBeLessThan(0.8);
  });

  describe("in runs from before", () => {
    let bossIndex: number;

    beforeAll(() => {
      bossIndex = getBattles(createOldSession(0)).findIndex(({ step }) => step.id === "evil-team-boss");
    });

    const getMasterBalls = ({ bag }: PokelockeSessionData) => bag.filter(({ itemId }) => itemId === "master-ball");

    it("adds one ahead of a player who has yet to beat the evil team", () => {
      const session = upgradePokelockeSession(createOldSession(bossIndex));
      expect(peekNextPokelockeBattle(session)?.step.id).toBe("evil-team-boss");
      expect(getBattles(session)[bossIndex + 1].step.id).toBe("legendary-catch");
      expect(getMasterBalls(session)).toEqual([]);
    });

    it("makes up for the Master Ball right after the boss", () => {
      const session = upgradePokelockeSession(createOldSession(bossIndex + 1));
      expect(peekNextPokelockeBattle(session)?.step.id).toBe("legendary-catch");
      expect(isTownDue(session)).toBe(false);
      expect(getMasterBalls(session)).toHaveLength(1);
      // Only once
      expect(getMasterBalls(upgradePokelockeSession(session))).toHaveLength(1);
      expect(getBattles(session).filter(({ step }) => step.id === "legendary-catch")).toHaveLength(1);
    });

    it("keeps the place of a player who is past it, even in the middle of a battle", () => {
      const old = createOldSession(bossIndex + 5, bossIndex + 4);
      const expected = peekNextPokelockeBattle(old)?.step.id;
      const { progress } = upgradePokelockeSession(old);
      expect(peekNextPokelockeBattle(old)?.step.id).toBe(expected);
      expect(progress.nextBattleIndex - progress.settledBattleIndex).toBe(1);
    });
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
