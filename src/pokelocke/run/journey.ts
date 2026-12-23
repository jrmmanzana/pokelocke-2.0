/*
 * SPDX-FileCopyrightText: 2026 Pokelocke contributors
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import {
  type EncounterKind,
  PokelockeNodeKind,
  type PokelockeNodePlan,
  PokelockeStepKind,
  type PokelockeStepPlan,
} from "#pokelocke/run/run-node";
import { getDueEncounterNode, getPokelockeBattleSequence, isTownDue } from "#pokelocke/run/run-progress";
import type { PokelockeSessionData } from "#pokelocke/run/run-state";

/** In the order of the frames in `stops.png`. */
export const STOP_KINDS = [
  "grass",
  "trainer",
  "town",
  "gym",
  "evilTeam",
  "legendary",
  "eliteFour",
  "champion",
  "doubleGym",
  "duo",
  "encounter",
  "parent",
  "inventor",
  "friend",
] as const;
export type StopKind = (typeof STOP_KINDS)[number];

/** Who waits in the last battle of a node, where that is worth a sign of its own. */
const LAST_STOPS: Partial<Record<PokelockeNodeKind, StopKind>> = {
  [PokelockeNodeKind.GYM]: "gym",
  [PokelockeNodeKind.EVIL_TEAM]: "evilTeam",
  [PokelockeNodeKind.LEGENDARY]: "legendary",
  [PokelockeNodeKind.CHAMPION]: "champion",
};

interface Stop {
  kind: StopKind;
  node: PokelockeNodePlan;
  /** Missing for towns and encounters. */
  step?: PokelockeStepPlan;
}

function getBattleStops(node: PokelockeNodePlan): Stop[] {
  const { kind, steps } = node;
  const getKind = (step: PokelockeStepPlan, index: number): StopKind => {
    if (kind === PokelockeNodeKind.ELITE_FOUR) {
      return "eliteFour";
    }
    if (step.opponent?.isPair) {
      return kind === PokelockeNodeKind.GYM ? "doubleGym" : "duo";
    }
    const last = index === steps.length - 1 ? LAST_STOPS[kind] : undefined;
    return last ?? (step.kind === PokelockeStepKind.WILD_ENCOUNTER ? "grass" : "trainer");
  };
  return steps.map((step, index) => ({ kind: getKind(step, index), node, step }));
}

/** Those who are coming back show their face. Everybody else is a surprise. */
function getEncounterStop(encounter: EncounterKind): StopKind {
  return encounter === "parent" || encounter === "inventor" || encounter === "friend" ? encounter : "encounter";
}

/** Every town, battle and encounter of a run in order, and which of them the player is at, or about to enter. */
export function getJourney(session: PokelockeSessionData): { stops: StopKind[]; current: number } {
  const stops = session.generatedPlan.nodes.flatMap<Stop>(node => [
    ...(node.townBefore ? [{ kind: "town", node } as const] : []),
    ...getBattleStops(node),
    // A battle that was agreed to takes the place of the encounter that led to it.
    ...(node.encounter && !node.steps.some(({ isOptional }) => isOptional)
      ? [{ kind: getEncounterStop(node.encounter), node }]
      : []),
  ]);
  return { stops: stops.map(({ kind }) => kind), current: findCurrent(session, stops) };
}

function findCurrent(session: PokelockeSessionData, stops: readonly Stop[]): number {
  const { nextBattleIndex, settledBattleIndex } = session.progress;
  const battles = getPokelockeBattleSequence(session.generatedPlan);
  const isInBattle = settledBattleIndex < nextBattleIndex;
  const { node, step } = battles[Math.min(nextBattleIndex - (isInBattle ? 1 : 0), battles.length - 1)];
  const dueNode = getDueEncounterNode(session);
  if (dueNode) {
    return stops.findLastIndex(stop => stop.node === dueNode);
  }
  if (!isInBattle && isTownDue(session)) {
    return stops.findIndex(stop => stop.kind === "town" && stop.node === node);
  }
  return stops.findIndex(stop => stop.step === step);
}

/** How many stops there are until the next town, which is included, or else until the end of the run. */
export function countStopsAhead(stops: readonly StopKind[], current: number): number {
  const town = stops.indexOf("town", current + 1);
  return (town < 0 ? stops.length - 1 : town) - current;
}
