/*
 * SPDX-FileCopyrightText: 2026 Pokelocke contributors
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { PokelockeNodeKind, type PokelockeNodePlan } from "#pokelocke/run/run-node";

/** What the town knows about the strongest opponent of a node, so that the player can prepare for it. */
export function describeOpposition({ kind, steps }: PokelockeNodePlan): string {
  const team = steps.at(-1)?.opponent?.team;
  if (!team) {
    return "";
  }
  const who = kind === PokelockeNodeKind.GYM ? "The leader" : "The last trainer";
  const items = team.filter(member => member.heldItemId).length;
  const facts = [`${team.length} Pokemon up to Lv. ${Math.max(...team.map(member => member.level))}`];
  if (items > 0) {
    facts.push(`${items} with a held item`);
  }
  const tera = team.some(member => member.teraType !== undefined) ? " The ace Terastallizes!" : "";
  return `${who} has ${facts.join(", ")}.${tera}`;
}
