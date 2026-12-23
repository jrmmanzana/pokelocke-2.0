/*
 * SPDX-FileCopyrightText: 2026 Pokelocke contributors
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { PokelockeNodeKind, type PokelockeNodePlan } from "#pokelocke/run/run-node";
import { getPokelockeBattleSequence, peekNextPokelockeBattle } from "#pokelocke/run/run-progress";
import type { PokelockeGeneratedRunPlan, PokelockeSessionData } from "#pokelocke/run/run-state";

/** Routes are numbered anew in every plan, so what happened on the old ones must not count for the new ones. */
const EARLIER = "earlier-";

function countBadges(nodes: readonly PokelockeNodePlan[]): number {
  return nodes.filter(({ badgeNumber }) => badgeNumber !== undefined).length;
}

/** The place in the new plan that is like the one a run had got to in its old plan. */
function findSamePlace(session: PokelockeSessionData, plan: PokelockeGeneratedRunPlan): PokelockeNodePlan | undefined {
  const { generatedPlan: old, progress } = session;
  // A battle that was still going on has to be fought again.
  const next = getPokelockeBattleSequence(old)[progress.settledBattleIndex];
  if (!next) {
    return;
  }
  const { node, step } = next;
  if (node.kind !== PokelockeNodeKind.ROUTE) {
    return plan.nodes.find(({ id }) => id === node.id);
  }

  const index = old.nodes.indexOf(node);
  const badges = countBadges(old.nodes.slice(0, index));
  const gym = plan.nodes.find(({ badgeNumber }) => badgeNumber === badges + 1);
  const routes = plan.nodes.filter(other => other.kind === PokelockeNodeKind.ROUTE && other.badges === badges);
  // Whoever has had the catch of a route goes on to what comes after it.
  const position = (node.townBefore ? 0 : 1) + (step === node.steps[0] ? 0 : 1);
  return routes[position] ?? gym;
}

/** Put a run right before a node, in town if there is one. The team, the bag and the boxes stay as they are. */
function continueFrom(session: PokelockeSessionData, node: PokelockeNodePlan | undefined): void {
  const { generatedPlan, progress } = session;
  const { nodes } = generatedPlan;
  const done = node ? nodes.slice(0, nodes.indexOf(node)) : nodes;
  const battles = done.reduce((total, { steps }) => total + steps.length, 0);

  session.currentNodeId = "town";
  session.currentLevelCap = (node ?? nodes.at(-1)!).levelCap;
  session.badges = countBadges(done);
  session.routeCatchLedger = session.routeCatchLedger.map(entry => ({
    ...entry,
    routeNodeId: EARLIER + entry.routeNodeId,
  }));
  session.progress = {
    ...progress,
    nextBattleIndex: battles,
    settledBattleIndex: battles,
    claimedRouteItemRewardIds: [],
    visitedTownNodeIds: [],
    seenShopNodeId: "",
    countedCatchRouteIds: (progress.countedCatchRouteIds ?? []).map(id => EARLIER + id),
    roadEncounters: (progress.roadEncounters ?? []).map(({ nodeId, id }) => ({ nodeId: EARLIER + nodeId, id })),
    metEncounterNodeIds: done.map(({ id }) => id),
    inPrep: true,
  };
}

/** Let a run from an older version go on in a new plan, from the place that it had got to. */
export function moveToPlan(session: PokelockeSessionData, plan: PokelockeGeneratedRunPlan): PokelockeSessionData {
  const node = findSamePlace(session, plan);
  const isComplete = session.progress.settledBattleIndex >= getPokelockeBattleSequence(session.generatedPlan).length;
  const moved = { ...session, generatedPlan: plan };
  continueFrom(moved, node ?? (isComplete ? undefined : plan.nodes[0]));
  return moved;
}

/**
 * The update of 23 December 2026 sent older runs back to the first town, with the team that they had.
 * Nobody can be above the level cap otherwise, so the levels tell how far such a run had come.
 */
export function undoRestart(session: PokelockeSessionData, partyLevels: readonly number[]): void {
  const next = peekNextPokelockeBattle(session);
  const topLevel = Math.max(0, ...partyLevels, ...session.livingBox.map(({ level }) => level));
  if (!next || topLevel <= Math.max(session.currentLevelCap, next.node.levelCap)) {
    return;
  }
  const { nodes } = session.generatedPlan;
  const place = nodes.find(({ levelCap, townBefore }) => townBefore && levelCap >= topLevel);
  if (place && nodes.indexOf(place) > nodes.indexOf(next.node)) {
    continueFrom(session, place);
  }
}
