/*
 * SPDX-FileCopyrightText: 2026 Pokelocke contributors
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { PokelockeNodeKind, type PokelockeNodePlan, PokelockeStepKind } from "#pokelocke/run/run-node";
import { getPokelockeBattleSequence, isTownDue } from "#pokelocke/run/run-progress";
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
] as const;
export type StopKind = (typeof STOP_KINDS)[number];

/** Who waits in the last battle of a node, where that is worth a sign of its own. */
const LAST_STOPS: Partial<Record<PokelockeNodeKind, StopKind>> = {
  [PokelockeNodeKind.GYM]: "gym",
  [PokelockeNodeKind.EVIL_TEAM]: "evilTeam",
  [PokelockeNodeKind.LEGENDARY]: "legendary",
  [PokelockeNodeKind.CHAMPION]: "champion",
};

function getBattleStops({ kind, steps }: PokelockeNodePlan): StopKind[] {
  return steps.map((step, index) => {
    if (kind === PokelockeNodeKind.ELITE_FOUR) {
      return "eliteFour";
    }
    if (step.opponent?.isPair) {
      return kind === PokelockeNodeKind.GYM ? "doubleGym" : "duo";
    }
    const last = index === steps.length - 1 ? LAST_STOPS[kind] : undefined;
    return last ?? (step.kind === PokelockeStepKind.WILD_ENCOUNTER ? "grass" : "trainer");
  });
}

/** Every town and battle of a run in order, and which of them the player is at, or about to enter. */
export function getJourney(session: PokelockeSessionData): { stops: StopKind[]; current: number } {
  const { generatedPlan, progress } = session;
  const stops = generatedPlan.nodes.flatMap<StopKind>(node => [
    ...(node.townBefore ? (["town"] as const) : []),
    ...getBattleStops(node),
  ]);

  const battles = getPokelockeBattleSequence(generatedPlan);
  const isInBattle = progress.settledBattleIndex < progress.nextBattleIndex;
  const battleIndex = Math.min(progress.nextBattleIndex - (isInBattle ? 1 : 0), battles.length - 1);
  const { nodes } = generatedPlan;
  const towns = nodes.slice(0, nodes.indexOf(battles[battleIndex].node) + 1).filter(node => node.townBefore).length;
  return { stops, current: battleIndex + towns - (!isInBattle && isTownDue(session) ? 1 : 0) };
}
