/*
 * SPDX-FileCopyrightText: 2026 Pokelocke contributors
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import type { PokelockeNodePlan, PokelockeStepPlan } from "#pokelocke/run/run-node";
import { PokelockeNodeKind, PokelockeStepKind } from "#pokelocke/run/run-node";
import type { PokelockeGeneratedRunPlan, PokelockeSessionData } from "#pokelocke/run/run-state";

const WILD_NODES: readonly PokelockeNodeKind[] = [PokelockeNodeKind.ROUTE, PokelockeNodeKind.LEGENDARY];

export interface PokelockeBattlePlan {
  node: PokelockeNodePlan;
  step: PokelockeStepPlan;
  /** Whether this is the final battle of its node. */
  endsNode: boolean;
  waveIndex: number;
}

/** Flatten the plan's nodes into the ordered list of battles the player will fight. */
export function getPokelockeBattleSequence(plan: PokelockeGeneratedRunPlan): PokelockeBattlePlan[] {
  return plan.nodes
    .flatMap(node => node.steps.map((step, index) => ({ node, step, endsNode: index === node.steps.length - 1 })))
    .map((battle, index) => ({ ...battle, waveIndex: index + 1 }));
}

export function peekNextPokelockeBattle(session: PokelockeSessionData): PokelockeBattlePlan | null {
  return getPokelockeBattleSequence(session.generatedPlan)[session.progress.nextBattleIndex] ?? null;
}

/** The battle most recently started, i.e. the current one while fighting. */
export function peekPreviousPokelockeBattle(session: PokelockeSessionData): PokelockeBattlePlan | null {
  return getPokelockeBattleSequence(session.generatedPlan)[session.progress.nextBattleIndex - 1] ?? null;
}

export function consumeNextPokelockeBattle(session: PokelockeSessionData): PokelockeBattlePlan | null {
  const battle = peekNextPokelockeBattle(session);
  if (!battle) {
    return null;
  }

  session.currentNodeId = battle.node.id;
  session.progress.nextBattleIndex += 1;
  session.progress.inPrep = false;
  return battle;
}

/**
 * Mark the most recent battle as settled.
 * @returns The battle to hand out rewards for, or `null` if it was already settled
 */
export function settlePokelockeBattle(session: PokelockeSessionData): PokelockeBattlePlan | null {
  const { progress } = session;
  if (progress.settledBattleIndex >= progress.nextBattleIndex) {
    return null;
  }
  progress.settledBattleIndex = progress.nextBattleIndex;

  const battle = peekPreviousPokelockeBattle(session);
  if (battle?.endsNode && battle.node.badgeNumber) {
    session.badges = Math.max(session.badges, battle.node.badgeNumber);
  }
  return battle;
}

/** The node whose encounter comes next, if every battle there has been won and nobody has shown up yet. */
export function getDueEncounterNode(session: PokelockeSessionData): PokelockeNodePlan | null {
  const { nextBattleIndex, settledBattleIndex, metEncounterNodeIds = [] } = session.progress;
  const last = settledBattleIndex === nextBattleIndex ? peekPreviousPokelockeBattle(session) : null;
  return last?.endsNode && last.node.encounter && !metEncounterNodeIds.includes(last.node.id) ? last.node : null;
}

/** Whether the next battle begins a node whose town visit is still outstanding. */
export function isTownDue(session: PokelockeSessionData): boolean {
  const next = peekNextPokelockeBattle(session);
  return (
    !!next
    && next.node.townBefore
    && next.step === next.node.steps[0]
    && !session.progress.visitedTownNodeIds.includes(next.node.id)
  );
}

export function isPokelockeRunComplete(session: PokelockeSessionData): boolean {
  return peekNextPokelockeBattle(session) === null;
}

export function isWildStep(battle: PokelockeBattlePlan): boolean {
  return battle.step.kind === PokelockeStepKind.WILD_ENCOUNTER;
}

/** The next node that is not about catching something, or the first battle of all: the challenge the player is preparing for. */
export function getNextChallenge(session: PokelockeSessionData): PokelockeNodePlan | null {
  const next = peekNextPokelockeBattle(session);
  if (!next) {
    return null;
  }
  const { nodes } = session.generatedPlan;
  return (
    nodes
      .slice(nodes.indexOf(next.node))
      .find(({ kind }) => kind !== PokelockeNodeKind.RIVAL && !WILD_NODES.includes(kind)) ?? null
  );
}
