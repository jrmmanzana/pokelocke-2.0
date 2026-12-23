/*
 * SPDX-FileCopyrightText: 2026 Pokelocke contributors
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import type { PokelockeNodePlan } from "#pokelocke/run/run-node";
import type { PokelockeSessionData, RoadEncounterId } from "#pokelocke/run/run-state";
import { SeededPicker } from "#pokelocke/run/seeded-picker";

interface EncounterRules {
  /** How likely it is compared to the others. */
  weight: number;
  /** Most times that it happens in a run. */
  limit: number;
  /** Fewest badges with which it can happen. */
  badges?: number;
}

/**
 * The people that the player can run into on the road.
 * Those who want something in return are more common than those who just give.
 */
export const ROAD_ENCOUNTERS: Readonly<Record<RoadEncounterId, EncounterRules>> = {
  peddler: { weight: 7, limit: 3, badges: 1 },
  trader: { weight: 6, limit: 2, badges: 1 },
  moveTutor: { weight: 2, limit: 1 },
  abilityExpert: { weight: 2, limit: 1, badges: 1 },
  stoneCollector: { weight: 2, limit: 1 },
  nurse: { weight: 1, limit: 1 },
  richKid: { weight: 1, limit: 1 },
  veteran: { weight: 1, limit: 1 },
};

/**
 * Who the player meets at the end of a route. It follows from the seed and from what happened so far,
 * so that reloading changes nothing.
 * @param isPossible - Whether an encounter would be of any use to the player right now
 * @returns `null` if there is nobody left to meet
 */
export function pickRoadEncounter(
  session: PokelockeSessionData,
  node: PokelockeNodePlan,
  isPossible: (id: RoadEncounterId) => boolean,
): RoadEncounterId | null {
  const past = session.progress.roadEncounters ?? [];
  const candidates = (Object.keys(ROAD_ENCOUNTERS) as RoadEncounterId[]).filter(id => {
    const { limit, badges = 0 } = ROAD_ENCOUNTERS[id];
    return (
      session.badges >= badges
      && past.filter(encounter => encounter.id === id).length < limit
      && past.at(-1)?.id !== id
      && isPossible(id)
    );
  });
  const lots = candidates.flatMap(id => new Array<RoadEncounterId>(ROAD_ENCOUNTERS[id].weight).fill(id));
  return lots.length > 0 ? new SeededPicker(`${session.runSeed}-${node.id}-encounter`).pick(lots) : null;
}
