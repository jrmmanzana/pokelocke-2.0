/*
 * SPDX-FileCopyrightText: 2026 Pokelocke contributors
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { PokelockeNodeKind, type PokelockeNodePlan } from "#pokelocke/run/run-node";
import type { PokelockeSessionData, RoadEncounterId } from "#pokelocke/run/run-state";
import { SeededPicker } from "#pokelocke/run/seeded-picker";

interface EncounterRules {
  /** How likely it is compared to the others. */
  weight: number;
  /** Most times that it happens in a run. */
  limit: number;
  /** Badges between which it can happen. */
  badges?: readonly [from: number, to: number];
  /** Whether it is enough of a boost to be the one that every run gets early on. */
  isBigHelp?: boolean;
}

/** The people that the player can run into on the road. */
export const ROAD_ENCOUNTERS: Readonly<Record<RoadEncounterId, EncounterRules>> = {
  professor: { weight: 4, limit: 1, badges: [0, 2], isBigHelp: true },
  stoneCollector: { weight: 3, limit: 2, isBigHelp: true },
  richKid: { weight: 2, limit: 2, isBigHelp: true },
  moveTutor: { weight: 3, limit: 2, isBigHelp: true },
  veteran: { weight: 2, limit: 2, isBigHelp: true },
  abilityExpert: { weight: 2, limit: 1, badges: [1, 8] },
  peddler: { weight: 3, limit: 2, badges: [1, 8] },
  nurse: { weight: 2, limit: 2 },
};

/** Chance, in percent, to run into somebody on the way to a place. */
const ENCOUNTER_CHANCE = 30;

/** Every run has a big help on the way to one of these, all of them before gym 2. */
const EARLY_HELP_NODES = ["route-2", "gym-1", "route-3"];

/** Nobody hangs around in these places. */
const LONELY_NODES: readonly PokelockeNodeKind[] = [PokelockeNodeKind.LEGENDARY, PokelockeNodeKind.CHAMPION];

/** Where the guaranteed encounter of the early game is. */
export function getEarlyHelpNodeId(runSeed: string): string {
  return new SeededPicker(`${runSeed}-early-help`).pick(EARLY_HELP_NODES);
}

/**
 * Who the player meets on the way to a place, if anyone. It follows from the seed and from what happened so far,
 * so that reloading changes nothing.
 * @param isPossible - Whether an encounter would be of any use to the player right now
 */
export function pickRoadEncounter(
  session: PokelockeSessionData,
  node: PokelockeNodePlan,
  isPossible: (id: RoadEncounterId) => boolean,
): RoadEncounterId | null {
  const past = session.progress.roadEncounters ?? [];
  const isFirstStop = session.generatedPlan.nodes[0] === node;
  if (isFirstStop || LONELY_NODES.includes(node.kind) || past.some(({ nodeId }) => nodeId === node.id)) {
    return null;
  }
  const picker = new SeededPicker(`${session.runSeed}-${node.id}-encounter`);
  const isEarlyHelp = getEarlyHelpNodeId(session.runSeed) === node.id;
  if (picker.nextInt(100) >= ENCOUNTER_CHANCE && !isEarlyHelp) {
    return null;
  }

  const candidates = (Object.keys(ROAD_ENCOUNTERS) as RoadEncounterId[]).filter(id => {
    const { limit, badges: [from, to] = [0, 8], isBigHelp = false } = ROAD_ENCOUNTERS[id];
    return (
      (isBigHelp || !isEarlyHelp)
      && session.badges >= from
      && session.badges <= to
      && past.filter(encounter => encounter.id === id).length < limit
      && past.at(-1)?.id !== id
      && isPossible(id)
    );
  });
  const lots = candidates.flatMap(id => new Array<RoadEncounterId>(ROAD_ENCOUNTERS[id].weight).fill(id));
  return lots.length > 0 ? picker.pick(lots) : null;
}
