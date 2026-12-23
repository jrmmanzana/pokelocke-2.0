import { createInitialPokelockeSessionData } from "#pokelocke/run/run-generator";
import {
  consumeNextPokelockeBattle,
  getDueEncounterNode,
  getNextChallenge,
  getPokelockeBattleSequence,
  isPokelockeRunComplete,
  isTownDue,
  isWildStep,
  peekNextPokelockeBattle,
  settlePokelockeBattle,
} from "#pokelocke/run/run-progress";
import type { PokelockeSessionData } from "#pokelocke/run/run-state";
import { describe, expect, it } from "vitest";

function winBattles(session: PokelockeSessionData, count: number): void {
  for (let i = 0; i < count; i++) {
    consumeNextPokelockeBattle(session);
    settlePokelockeBattle(session);
  }
}

/** Win everything up to a node, turning down every offer on the way. */
function goTo(session: PokelockeSessionData, nodeId: string): void {
  while (peekNextPokelockeBattle(session)!.node.id !== nodeId) {
    winBattles(session, 1);
    const node = getDueEncounterNode(session);
    if (node) {
      session.progress.metEncounterNodeIds = [...(session.progress.metEncounterNodeIds ?? []), node.id];
    }
  }
}

describe("Pokelocke run progress", () => {
  it("orders battles by node and numbers them from one", () => {
    const { generatedPlan } = createInitialPokelockeSessionData("sequence");
    const sequence = getPokelockeBattleSequence(generatedPlan);

    expect(sequence.slice(0, 6).map(battle => battle.step.id)).toEqual([
      "rival-1",
      "route-1-catch",
      "route-1-trainer-1",
      "route-2-catch",
      "route-2-trainer-2",
      "gym-1-trainer-1",
    ]);
    expect(sequence.slice(0, 4).map(isWildStep)).toEqual([false, true, false, true]);
    expect(sequence.map(battle => battle.waveIndex)).toEqual(sequence.map((_, index) => index + 1));
    expect(sequence.at(-1)?.node.id).toBe("champion");
  });

  it("peeks without advancing and consumes by advancing", () => {
    const session = createInitialPokelockeSessionData("consume");
    expect(session.progress.nextBattleIndex).toBe(0);
    winBattles(session, 1);

    expect(peekNextPokelockeBattle(session)?.step.id).toBe("route-1-catch");
    expect(session.progress.nextBattleIndex).toBe(1);
    expect(consumeNextPokelockeBattle(session)?.step.id).toBe("route-1-catch");
    expect(session.currentNodeId).toBe("route-1");
    expect(session.progress.inPrep).toBe(false);
    expect(peekNextPokelockeBattle(session)?.step.id).toBe("route-1-trainer-1");
  });

  it("settles each battle exactly once", () => {
    const session = createInitialPokelockeSessionData("settle");
    expect(settlePokelockeBattle(session)).toBeNull();

    consumeNextPokelockeBattle(session);
    expect(settlePokelockeBattle(session)?.step.id).toBe("rival-1");
    expect(settlePokelockeBattle(session)).toBeNull();
  });

  it("offers one town visit before a stretch of routes and one before each gym", () => {
    const session = createInitialPokelockeSessionData("town");
    expect(isTownDue(session)).toBe(false);
    winBattles(session, 1);
    expect(isTownDue(session)).toBe(true);
    session.progress.visitedTownNodeIds.push("route-1");
    expect(isTownDue(session)).toBe(false);

    goTo(session, "route-2");
    expect(isTownDue(session)).toBe(false);

    goTo(session, "gym-1");
    expect(isTownDue(session)).toBe(true);
  });

  it("has an encounter at the end of every route, once", () => {
    const session = createInitialPokelockeSessionData("encounter");
    winBattles(session, 2);
    expect(getDueEncounterNode(session)).toBeNull();
    consumeNextPokelockeBattle(session);
    expect(getDueEncounterNode(session)).toBeNull();
    settlePokelockeBattle(session);
    expect(getDueEncounterNode(session)?.id).toBe("route-1");
    session.progress.metEncounterNodeIds = ["route-1"];
    expect(getDueEncounterNode(session)).toBeNull();
  });

  it("awards a badge only once the leader is beaten", () => {
    const session = createInitialPokelockeSessionData("badge");
    goTo(session, "gym-1");
    winBattles(session, 2);
    expect(session.badges).toBe(0);
    winBattles(session, 1);
    expect(session.badges).toBe(1);
  });

  it("points at the next gym from anywhere on the way there", () => {
    const session = createInitialPokelockeSessionData("challenge");
    expect(getNextChallenge(session)?.id).toBe("gym-1");
    goTo(session, "route-3");
    expect(getNextChallenge(session)?.id).toBe("gym-2");
  });

  it("completes after the champion", () => {
    const session = createInitialPokelockeSessionData("complete");
    const total = getPokelockeBattleSequence(session.generatedPlan).length;
    winBattles(session, total - 1);
    expect(isPokelockeRunComplete(session)).toBe(false);
    winBattles(session, 1);
    expect(isPokelockeRunComplete(session)).toBe(true);
    expect(session.badges).toBe(8);
    expect(consumeNextPokelockeBattle(session)).toBeNull();
  });
});
