/*
 * SPDX-FileCopyrightText: 2026 Pokelocke contributors
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { canLearnMove } from "#pokelocke/content/competitive-sets";
import { getStyle, HAZARDS, type PlaystyleId } from "#pokelocke/run/playstyles";
import { PokelockeNodeKind, type PokelockeNodePlan, type PokelockeTrainerPlan } from "#pokelocke/run/run-node";

/** What gym leaders are known for, depending on their playstyle. How they fight is for the player to find out. */
const FAME: Readonly<Record<PlaystyleId, string>> = {
  balanced: "being ready for anything",
  hyperOffense: "sweepers",
  stall: "stalling",
  pivot: "constant switching",
  rain: "rain",
  sun: "harsh sunlight",
  sand: "sandstorms",
  snow: "snow",
};

/** The theme of a gym leader's team. Pairs share a team without one, and a friend may have drafted something else. */
function describeTheme({ playstyle, isPair, team }: PokelockeTrainerPlan, badges: number): string {
  if (!playstyle || isPair || team.some(({ set }) => set)) {
    return "";
  }
  const setsHazards =
    getStyle(playstyle, badges).leadMoves.includes(HAZARDS)
    && HAZARDS.some(moveId => canLearnMove(team[0].speciesId, moveId));
  return ` Famous for ${setsHazards ? "hazards and " : ""}${FAME[playstyle]}!`;
}

/** What the town knows about the strongest opponent of a node, so that the player can prepare for it. */
export function describeOpposition({ kind, steps, badgeNumber }: PokelockeNodePlan): string {
  const { opponent } = steps.at(-1) ?? {};
  if (!opponent) {
    return "";
  }
  const { team, isPair } = opponent;
  const who = isPair
    ? "Double battle! The leaders have"
    : `${kind === PokelockeNodeKind.GYM ? "The leader" : "The last trainer"} has`;
  const items = team.filter(member => member.heldItemId).length;
  const facts = [`${team.length} Pokemon up to Lv. ${Math.max(...team.map(member => member.level))}`];
  if (items > 0) {
    facts.push(`${items} with a held item`);
  }
  const tera = team.some(member => member.teraType !== undefined) ? " The ace Terastallizes!" : "";
  const theme = badgeNumber === undefined ? "" : describeTheme(opponent, badgeNumber - 1);
  return `${who} ${facts.join(", ")}.${tera}${theme}`;
}
