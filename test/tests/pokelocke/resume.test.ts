import { SpeciesId } from "#enums/species-id";
import { moveToPlan } from "#pokelocke/run/resume";
import {
  createInitialPokelockeSessionData,
  generatePokelockeRunPlan,
  POKELOCKE_PLAN_VERSION,
  upgradePokelockeSession,
} from "#pokelocke/run/run-generator";
import { PokelockeNodeKind, type PokelockeNodePlan } from "#pokelocke/run/run-node";
import { getDueEncounterNode, isTownDue, peekNextPokelockeBattle } from "#pokelocke/run/run-progress";
import type { PokelockeSessionData } from "#pokelocke/run/run-state";
import { describe, expect, it } from "vitest";

/** A run as it was before the update: always two routes of three battles before a gym, and no encounters. */
function createOldRun(seed: string, nodeId: string, step = 0): PokelockeSessionData {
  const session = createInitialPokelockeSessionData(seed);
  const plan = session.generatedPlan;
  const route = plan.nodes.find(({ kind }) => kind === PokelockeNodeKind.ROUTE)!;
  let number = 0;
  plan.version = 3;
  plan.nodes = plan.nodes
    .filter(({ kind }) => kind !== PokelockeNodeKind.ROUTE && kind !== PokelockeNodeKind.RIVAL)
    .flatMap(node => {
      if (node.kind !== PokelockeNodeKind.GYM) {
        return [node];
      }
      const routes = [true, false].map((townBefore): PokelockeNodePlan => {
        const { badges, position, encounter, ...rest } = structuredClone(route);
        const id = `route-${++number}`;
        const steps = ["a", "b", "c"].map(name => ({ ...rest.steps[0], id: `${id}-${name}` }));
        return { ...rest, id, townBefore, levelCap: node.levelCap, steps };
      });
      return [...routes, node];
    });

  const index = plan.nodes.findIndex(({ id }) => id === nodeId);
  const done = plan.nodes.slice(0, index);
  const battles = done.reduce((total, { steps }) => total + steps.length, 0) + step;
  session.badges = done.filter(({ badgeNumber }) => badgeNumber).length;
  session.bag = [{ itemId: "rare-candy", quantity: 3 }];
  session.routeCatchLedger = [
    { routeNodeId: "route-1", familyId: SpeciesId.ABRA, speciesId: SpeciesId.ABRA, caught: true },
  ];
  session.progress = {
    ...session.progress,
    nextBattleIndex: battles,
    settledBattleIndex: battles,
    visitedTownNodeIds: plan.nodes.slice(0, index + 1).map(({ id }) => id),
    countedCatchRouteIds: ["route-1"],
  };
  return session;
}

const SEEDS = ["a", "b", "c", "d", "e", "f"];

describe("Runs from before an update", () => {
  it.each(["gym-1", "gym-5", "gym-8", "evil-team", "victory-road", "elite-four"])("go on in town before %s", id => {
    for (const seed of SEEDS) {
      const old = createOldRun(seed, id);
      const { badges, bag, deathBox, livingBox } = old;
      const session = upgradePokelockeSession(old, [70]);
      const next = peekNextPokelockeBattle(session)!;
      expect(session.generatedPlan.version).toBe(POKELOCKE_PLAN_VERSION);
      expect(next.node.id).toBe(id);
      expect(next.step).toBe(next.node.steps[0]);
      expect(isTownDue(session)).toBe(true);
      expect(session.currentLevelCap).toBe(next.node.levelCap);
      expect(session).toMatchObject({ badges, bag, deathBox, livingBox });
      expect(getDueEncounterNode(session)).toBeNull();
      expect(session.progress.inPrep).toBe(true);
    }
  });

  it("go back to the town before a gym that they were in the middle of", () => {
    const session = upgradePokelockeSession(createOldRun("a", "gym-3", 2));
    expect(peekNextPokelockeBattle(session)!.step.id).toBe("gym-3-trainer-1");
    expect(isTownDue(session)).toBe(true);
  });

  it("fight a battle again that was still going on", () => {
    const old = createOldRun("a", "gym-3");
    old.progress.nextBattleIndex++;
    old.progress.inPrep = false;
    const session = upgradePokelockeSession(old);
    expect(peekNextPokelockeBattle(session)!.node.id).toBe("gym-3");
    expect(session.progress).toMatchObject({ inPrep: true, settledBattleIndex: session.progress.nextBattleIndex });
  });

  it("stay between the same two gyms, and never go back to a route whose catch they had", () => {
    for (const seed of SEEDS) {
      // Routes 7 and 8 were the ones between badge 3 and gym 4.
      const places = [
        ["route-7", 0],
        ["route-7", 1],
        ["route-8", 0],
        ["route-8", 2],
      ] as const;
      const nodes = places.map(([id, step]) => {
        const session = upgradePokelockeSession(createOldRun(seed, id, step));
        expect(session.badges).toBe(3);
        expect(session.routeCatchLedger).toHaveLength(1);
        const { node } = peekNextPokelockeBattle(session)!;
        expect(session.routeCatchLedger.some(({ routeNodeId }) => routeNodeId === node.id)).toBe(false);
        return node;
      });
      const stretch = generatePokelockeRunPlan(seed).nodes.filter(
        ({ badges, badgeNumber }) => badges === 3 || badgeNumber === 4,
      );
      const indexes = nodes.map(node => stretch.findIndex(({ id }) => id === node.id));
      expect(indexes[0]).toBe(0);
      expect(indexes).toEqual(indexes.toSorted((a, b) => a - b));
      expect(indexes[1]).toBeGreaterThan(0);
    }
  });

  it("stay won once they are", () => {
    const old = createOldRun("a", "champion", 1);
    expect(peekNextPokelockeBattle(moveToPlan(old, generatePokelockeRunPlan("a")))).toBeNull();
  });
});

describe("Runs that an update sent back to the start", () => {
  it.each([
    [21, 1],
    [30, 3],
    [33, 3],
    [42, 4],
    [58, 7],
    [64, 8],
  ])("continue where a team at level %i belongs", (level, badges) => {
    const session = createInitialPokelockeSessionData("back");
    session.progress.visitedTownNodeIds = [session.generatedPlan.nodes[0].id];
    upgradePokelockeSession(session, [5, level]);
    expect(session.badges).toBe(badges);
    expect(session.currentLevelCap).toBeGreaterThanOrEqual(level);
    expect(isTownDue(session)).toBe(true);
    expect(getDueEncounterNode(session)).toBeNull();

    // Loading it once more changes nothing.
    const before = structuredClone(session);
    upgradePokelockeSession(session, [5, level]);
    expect(session).toEqual(before);
  });
});
