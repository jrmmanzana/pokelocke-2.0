/*
 * SPDX-FileCopyrightText: 2026 Pokelocke contributors
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { PokelockeNodeKind, type PokelockeNodePlan } from "#pokelocke/run/run-node";
import { peekNextPokelockeBattle } from "#pokelocke/run/run-progress";
import type { PokelockeSessionData } from "#pokelocke/run/run-state";
import { SeededPicker } from "#pokelocke/run/seeded-picker";

/** Made up, and not from any Pokemon game. */
export const TOWN_NAMES = [
  ...["Acornshire", "Biscuit Point", "Bramblebee", "Buttonwood", "Cloverhop", "Crumbleton", "Dozehollow"],
  ...["Drizzlewick", "Fernwhistle", "Gingerlea", "Gooseberry Bay", "Halfmoon City", "Honeyford", "Kettlebridge"],
  ...["Lanternmere", "Maplemutter", "Marmalade Bay", "Mittenburg", "Mossybrook", "Nutmeg Falls", "Otterby"],
  ...["Pancake Flats", "Pebblewick", "Plumfeather", "Puddleton", "Quillport", "Saltmitten", "Snugharbor"],
  ...["Teacup Hill", "Thimble Cove", "Tumbledown", "Turnipton", "Willowyawn", "Wobbleton"],
] as const;
/** The last stop is the same in every run. */
const LEAGUE_TOWN = "Lastlight City";

/** Those take the player somewhere else. Gyms and hideouts are around the corner. */
const TRAVELS: readonly PokelockeNodeKind[] = [PokelockeNodeKind.ROUTE, PokelockeNodeKind.VICTORY_ROAD];

/** For each node, the one that the town before it was reached for. All visits before the player moves on are to the same town. */
function getTownNodes(nodes: readonly PokelockeNodePlan[]): (PokelockeNodePlan | undefined)[] {
  let town: PokelockeNodePlan | undefined;
  let hasTravelled = true;
  return nodes.map(node => {
    if (node.townBefore && hasTravelled) {
      town = node;
      hasTravelled = false;
    }
    hasTravelled ||= TRAVELS.includes(node.kind);
    return town;
  });
}

/** Every town of a run, by the node that comes after the first visit. */
export function getTowns({ generatedPlan: { nodes } }: PokelockeSessionData): PokelockeNodePlan[] {
  return [...new Set(getTownNodes(nodes))].filter(node => node !== undefined);
}

function getCurrentTown(session: PokelockeSessionData): PokelockeNodePlan | undefined {
  const { nodes } = session.generatedPlan;
  const next = peekNextPokelockeBattle(session)?.node;
  return next && getTownNodes(nodes)[nodes.indexOf(next)];
}

/** The town that the player is in, or was in last. */
export function getTownId(session: PokelockeSessionData): string {
  return getCurrentTown(session)?.id ?? "";
}

/** Badges earned by the time a node is reached. */
export function countBadgesBefore(nodes: readonly PokelockeNodePlan[], node: PokelockeNodePlan): number {
  return nodes.slice(0, nodes.indexOf(node)).filter(({ badgeNumber }) => badgeNumber !== undefined).length;
}

/** Badges that the player had when they first came to this town. */
export function getArrivalBadges(session: PokelockeSessionData): number {
  const town = getCurrentTown(session);
  return town ? countBadgesBefore(session.generatedPlan.nodes, town) : session.badges;
}

export function getTownName(session: PokelockeSessionData): string {
  const towns = getTowns(session);
  const town = getCurrentTown(session);
  if (!town) {
    return "";
  }
  if (town.kind === PokelockeNodeKind.ELITE_FOUR) {
    return LEAGUE_TOWN;
  }
  return new SeededPicker(`${session.runSeed}-town-names`).pickUnique(TOWN_NAMES, towns.length)[towns.indexOf(town)];
}
