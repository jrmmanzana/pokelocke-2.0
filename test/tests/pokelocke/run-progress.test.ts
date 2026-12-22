import { BattleType } from "#enums/battle-type";
import { createInitialPokelockeSessionData } from "#pokelocke/run/run-generator";
import {
  consumeNextPokelockeBattle,
  getPokelockeBattleSequence,
  getPokelockePostBattleTransition,
  peekNextPokelockeBattle,
} from "#pokelocke/run/run-progress";
import { describe, expect, it } from "vitest";

describe("Pokelocke run progress", () => {
  it("flattens MVP route and gym plans into the expected battle sequence", () => {
    const session = createInitialPokelockeSessionData("progress-seed");
    const sequence = getPokelockeBattleSequence(session.generatedPlan);

    expect(sequence.map(battle => battle.battleType)).toEqual([
      BattleType.WILD,
      BattleType.TRAINER,
      BattleType.TRAINER,
      BattleType.WILD,
      BattleType.TRAINER,
      BattleType.TRAINER,
      BattleType.TRAINER,
      BattleType.TRAINER,
      BattleType.TRAINER,
      BattleType.WILD,
      BattleType.TRAINER,
      BattleType.TRAINER,
      BattleType.WILD,
      BattleType.TRAINER,
      BattleType.TRAINER,
      BattleType.TRAINER,
      BattleType.TRAINER,
      BattleType.TRAINER,
    ]);
    expect(sequence.map(battle => battle.waveIndex)).toEqual(sequence.map((_battle, index) => index + 1));
    expect(sequence[0].nodeId).toBe("route-1");
    expect(sequence[6].nodeId).toBe("gym-1");
    expect(sequence.at(-1)?.nodeId).toBe("gym-2");
  });

  it("peeks without advancing and consumes by advancing the saved pointer", () => {
    const session = createInitialPokelockeSessionData("consume-seed");

    expect(peekNextPokelockeBattle(session)?.stepId).toBe("route-1-catch");
    expect(session.progress.nextBattleIndex).toBe(0);

    const firstBattle = consumeNextPokelockeBattle(session);

    expect(firstBattle?.stepId).toBe("route-1-catch");
    expect(session.currentNodeId).toBe("route-1");
    expect(session.progress.nextBattleIndex).toBe(1);
    expect(peekNextPokelockeBattle(session)?.stepId).toBe("route-1-trainer-1");
  });

  it("adds item and town checkpoint messages at planned transition points", () => {
    const session = createInitialPokelockeSessionData("transition-seed");

    consumeNextPokelockeBattle(session);
    const firstRouteTransition = getPokelockePostBattleTransition(session);
    expect(firstRouteTransition).toEqual({
      messages: ["Found Rogue Ball x5 on the route."],
      routeItemRewards: [
        {
          id: "mvp-route-1-item-7",
          label: "Rogue Ball x5",
          itemId: "rogue-ball",
          quantity: 5,
        },
      ],
      opensTown: false,
      mvpComplete: false,
    });
    expect(session.progress.claimedRouteItemRewardIds).toEqual(["mvp-route-1-item-7"]);
    expect(session.bag).toEqual([{ itemId: "rogue-ball", quantity: 5 }]);
    expect(getPokelockePostBattleTransition(session).routeItemRewards).toEqual([]);

    while (peekNextPokelockeBattle(session)?.stepId !== "route-2-trainer-2") {
      consumeNextPokelockeBattle(session);
    }
    consumeNextPokelockeBattle(session);

    expect(getPokelockePostBattleTransition(session)).toEqual({
      messages: [
        "Level cap increased to Lv. 15.",
        "Town prep checkpoint. The next planned challenge is a gym gauntlet.",
      ],
      routeItemRewards: [],
      opensTown: true,
      mvpComplete: false,
    });
    expect(session.currentLevelCap).toBe(15);
  });

  it("awards badges after gym leaders and raises caps before later gyms", () => {
    const session = createInitialPokelockeSessionData("badge-seed");

    while (peekNextPokelockeBattle(session)?.stepId !== "gym-1-leader") {
      consumeNextPokelockeBattle(session);
    }
    consumeNextPokelockeBattle(session);

    expect(getPokelockePostBattleTransition(session)).toEqual({
      messages: ["Badge 1 earned.", "Gym cleared. Returning to town before the next route pair."],
      routeItemRewards: [],
      opensTown: true,
      mvpComplete: false,
    });
    expect(session.badges).toBe(1);

    while (peekNextPokelockeBattle(session)?.stepId !== "route-4-trainer-2") {
      consumeNextPokelockeBattle(session);
    }
    consumeNextPokelockeBattle(session);

    expect(getPokelockePostBattleTransition(session)).toEqual({
      messages: [
        "Level cap increased to Lv. 22.",
        "Town prep checkpoint. The next planned challenge is a gym gauntlet.",
      ],
      routeItemRewards: [],
      opensTown: true,
      mvpComplete: false,
    });
    expect(session.currentLevelCap).toBe(22);
  });

  it("marks the MVP complete after the second gym leader", () => {
    const session = createInitialPokelockeSessionData("complete-seed");

    while (peekNextPokelockeBattle(session)) {
      consumeNextPokelockeBattle(session);
    }

    expect(getPokelockePostBattleTransition(session)).toEqual({
      messages: ["Badge 2 earned.", "Demo route complete. The Pokelocke MVP battle skeleton ends here."],
      routeItemRewards: [],
      opensTown: false,
      mvpComplete: true,
    });
    expect(session.badges).toBe(2);
  });
});
