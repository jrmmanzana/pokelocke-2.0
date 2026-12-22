/*
 * SPDX-FileCopyrightText: 2026 Pokelocke contributors
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { BattleType } from "#enums/battle-type";
import { getPokelockeRouteItemReward, type PokelockeRouteItemReward } from "#pokelocke/content/route-item-rewards";
import { addPokelockeBagItem } from "#pokelocke/items/bag";
import {
  type PokelockeGymNodePlan,
  type PokelockeRouteNodePlan,
  PokelockeRouteStepKind,
  type PokelockeTrainerPlan,
} from "#pokelocke/run/run-node";
import type { PokelockeGeneratedRunPlan, PokelockeSessionData } from "#pokelocke/run/run-state";

export interface PokelockeBattlePlan {
  battleType: Exclude<BattleType, BattleType.CLEAR>;
  nodeId: string;
  stepId: string;
  waveIndex: number;
  trainer?: PokelockeTrainerPlan;
}

export interface PokelockePostBattleTransition {
  messages: string[];
  routeItemRewards: PokelockeRouteItemReward[];
  opensTown: boolean;
  mvpComplete: boolean;
}

export function getPokelockeBattleSequence(plan: PokelockeGeneratedRunPlan): PokelockeBattlePlan[] {
  const sequence: PokelockeBattlePlan[] = [];

  for (const route of plan.routeNodes) {
    appendRouteBattles(sequence, route);
    appendGymIfDue(sequence, plan, route.routeNumber);
  }

  return sequence.map((battle, index) => ({
    ...battle,
    waveIndex: index + 1,
  }));
}

export function peekNextPokelockeBattle(session: PokelockeSessionData): PokelockeBattlePlan | null {
  const sequence = getPokelockeBattleSequence(session.generatedPlan);
  return sequence[session.progress.nextBattleIndex] ?? null;
}

export function peekPreviousPokelockeBattle(session: PokelockeSessionData): PokelockeBattlePlan | null {
  if (session.progress.nextBattleIndex <= 0) {
    return null;
  }

  const sequence = getPokelockeBattleSequence(session.generatedPlan);
  return sequence[session.progress.nextBattleIndex - 1] ?? null;
}

export function consumeNextPokelockeBattle(session: PokelockeSessionData): PokelockeBattlePlan | null {
  const battle = peekNextPokelockeBattle(session);
  if (!battle) {
    return null;
  }

  session.currentNodeId = battle.nodeId;
  session.progress.nextBattleIndex += 1;
  return battle;
}

export function getPokelockePostBattleTransition(session: PokelockeSessionData): PokelockePostBattleTransition {
  const previousBattle = peekPreviousPokelockeBattle(session);
  const nextBattle = peekNextPokelockeBattle(session);
  const messages: string[] = [];
  const routeItemRewards: PokelockeRouteItemReward[] = [];

  if (!previousBattle) {
    return { messages, routeItemRewards, opensTown: false, mvpComplete: false };
  }

  if (previousBattle.battleType === BattleType.WILD) {
    const reward = claimRouteItemReward(session, previousBattle.nodeId);
    if (reward) {
      routeItemRewards.push(reward);
      addPokelockeBagItem(session, reward.itemId, reward.quantity);
      messages.push(`Found ${reward.label} on the route.`);
    }
  }

  const clearedGym = getGymClearedByBattle(session.generatedPlan, previousBattle);
  if (clearedGym && session.badges < clearedGym.badgeNumber) {
    session.badges = clearedGym.badgeNumber;
    messages.push(`Badge ${clearedGym.badgeNumber} earned.`);
  }

  if (!nextBattle) {
    messages.push("Demo route complete. The Pokelocke MVP battle skeleton ends here.");
    return { messages, routeItemRewards, opensTown: false, mvpComplete: true };
  }

  if (previousBattle.nodeId === nextBattle.nodeId) {
    return { messages, routeItemRewards, opensTown: false, mvpComplete: false };
  }

  let opensTown = false;
  if (nextBattle.nodeId.startsWith("gym-")) {
    const nextGym = session.generatedPlan.gymNodes.find(gym => gym.id === nextBattle.nodeId);
    if (nextGym && session.currentLevelCap < nextGym.levelCap) {
      session.currentLevelCap = nextGym.levelCap;
      messages.push(`Level cap increased to Lv. ${nextGym.levelCap}.`);
    }
    messages.push("Town prep checkpoint. The next planned challenge is a gym gauntlet.");
    opensTown = true;
  } else if (previousBattle.nodeId.startsWith("gym-") && nextBattle.nodeId.startsWith("route-")) {
    messages.push("Gym cleared. Returning to town before the next route pair.");
    opensTown = true;
  }

  return { messages, routeItemRewards, opensTown, mvpComplete: false };
}

function claimRouteItemReward(session: PokelockeSessionData, routeNodeId: string): PokelockeRouteItemReward | null {
  const route = session.generatedPlan.routeNodes.find(candidate => candidate.id === routeNodeId);
  const claimedRewardIds = ensureClaimedRouteItemRewardIds(session);

  if (!route || claimedRewardIds.includes(route.itemRewardId)) {
    return null;
  }

  const reward = getPokelockeRouteItemReward(route.itemRewardId);
  if (!reward) {
    return null;
  }

  claimedRewardIds.push(route.itemRewardId);
  return reward;
}

function ensureClaimedRouteItemRewardIds(session: PokelockeSessionData): string[] {
  session.progress.claimedRouteItemRewardIds ??= [];
  return session.progress.claimedRouteItemRewardIds;
}

function getGymClearedByBattle(
  plan: PokelockeGeneratedRunPlan,
  battle: PokelockeBattlePlan,
): PokelockeGymNodePlan | null {
  const gym = plan.gymNodes.find(candidate => candidate.id === battle.nodeId);

  if (!gym || battle.stepId !== gym.leader.id) {
    return null;
  }

  return gym;
}

function appendRouteBattles(sequence: PokelockeBattlePlan[], route: PokelockeRouteNodePlan): void {
  for (const step of route.steps) {
    switch (step.kind) {
      case PokelockeRouteStepKind.WILD_ENCOUNTER:
        sequence.push({
          battleType: BattleType.WILD,
          nodeId: route.id,
          stepId: step.id,
          waveIndex: 0,
        });
        break;
      case PokelockeRouteStepKind.TRAINER_BATTLE:
        sequence.push({
          battleType: BattleType.TRAINER,
          nodeId: route.id,
          stepId: step.id,
          waveIndex: 0,
          trainer: step.trainer!,
        });
        break;
      case PokelockeRouteStepKind.ITEM_REWARD:
        break;
    }
  }
}

function appendGymIfDue(sequence: PokelockeBattlePlan[], plan: PokelockeGeneratedRunPlan, routeNumber: number): void {
  if (routeNumber % 2 !== 0) {
    return;
  }

  const gym = plan.gymNodes[routeNumber / 2 - 1];
  if (!gym) {
    return;
  }

  appendGymBattles(sequence, gym);
}

function appendGymBattles(sequence: PokelockeBattlePlan[], gym: PokelockeGymNodePlan): void {
  for (const trainer of gym.trainers) {
    sequence.push({
      battleType: BattleType.TRAINER,
      nodeId: gym.id,
      stepId: trainer.id,
      waveIndex: 0,
      trainer,
    });
  }
  sequence.push({
    battleType: BattleType.TRAINER,
    nodeId: gym.id,
    stepId: gym.leader.id,
    waveIndex: 0,
    trainer: gym.leader,
  });
}
