/*
 * SPDX-FileCopyrightText: 2026 Pokelocke contributors
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { TYPE_BOOSTER_ITEM_IDS } from "#pokelocke/items/item-catalog";
import { PokelockeNodeKind, PokelockeStepKind } from "#pokelocke/run/run-node";
import type { PokelockeBattlePlan } from "#pokelocke/run/run-progress";
import type { PokelockeSessionData } from "#pokelocke/run/run-state";
import { SeededPicker } from "#pokelocke/run/seeded-picker";

export interface PokelockeFind {
  itemId: string;
  quantity: number;
}

/** Chance, in percent, that a trainer on a route hands over a held item instead of supplies. */
const HELD_ITEM_CHANCE = 45;

/** Supplies by run stage: badges 0-1, 2-4 and 5+. */
const SUPPLIES: readonly (readonly [itemId: string, quantity: number][])[] = [
  [
    ["potion", 2],
    ["super-potion", 1],
    ["antidote", 2],
    ["paralyze-heal", 2],
    ["burn-heal", 1],
    ["awakening", 1],
    ["poke-ball", 3],
    ["great-ball", 1],
  ],
  [
    ["super-potion", 2],
    ["hyper-potion", 1],
    ["full-heal", 1],
    ["elixir", 1],
    ["great-ball", 3],
    ["ultra-ball", 1],
  ],
  [
    ["hyper-potion", 2],
    ["max-potion", 1],
    ["full-restore", 1],
    ["full-heal", 2],
    ["elixir", 1],
    ["ultra-ball", 3],
  ],
];

const COMMON_HELD_ITEMS: readonly string[] = [
  "sitrus-berry",
  "lum-berry",
  "leppa-berry",
  "enigma-berry",
  "liechi-berry",
  "ganlon-berry",
  "petaya-berry",
  "apicot-berry",
  "salac-berry",
  "lansat-berry",
  "white-herb",
  "wide-lens",
  "quick-claw",
  "muscle-band",
  "wise-glasses",
  "expert-belt",
  "weakness-policy",
  ...TYPE_BOOSTER_ITEM_IDS,
];
const RARE_HELD_ITEMS: readonly string[] = [
  "eviolite",
  "scope-lens",
  "kings-rock",
  "shell-bell",
  "focus-band",
  "leftovers",
  "focus-sash",
  "rocky-helmet",
  "assault-vest",
  "life-orb",
  "choice-band",
  "choice-specs",
  "choice-scarf",
  "flame-orb",
  "toxic-orb",
];

/**
 * What winning a trainer battle yields: supplies, or a held item the player does not have yet.
 * Leaders and bosses always give a rare one.
 * The boss of the evil team also gives up a Master Ball, just in time for the legendary.
 * @returns Nothing for some battles; the wild catch of a route has its own reward
 */
export function getBattleFinds(session: PokelockeSessionData, battle: PokelockeBattlePlan): PokelockeFind[] {
  const find = getBattleFind(session, battle);
  const isEvilBoss = battle.endsNode && battle.node.kind === PokelockeNodeKind.EVIL_TEAM;
  return [...(find ? [find] : []), ...(isEvilBoss ? [{ itemId: "master-ball", quantity: 1 }] : [])];
}

function getBattleFind(
  session: PokelockeSessionData,
  { node, step, endsNode }: PokelockeBattlePlan,
): PokelockeFind | null {
  if (step.kind !== PokelockeStepKind.TRAINER_BATTLE || node.kind === PokelockeNodeKind.CHAMPION) {
    return null;
  }
  const picker = new SeededPicker(`${session.runSeed}-${step.id}-find`);
  const isBoss = endsNode && (node.kind === PokelockeNodeKind.GYM || node.kind === PokelockeNodeKind.EVIL_TEAM);
  const isRoute = node.kind === PokelockeNodeKind.ROUTE;

  if (isBoss || (isRoute && picker.nextInt(100) < HELD_ITEM_CHANCE)) {
    const owned = new Set([...session.bag, ...session.heldItemSlots].map(({ itemId }) => itemId));
    const fresh = (isBoss ? RARE_HELD_ITEMS : COMMON_HELD_ITEMS).filter(itemId => !owned.has(itemId));
    if (fresh.length > 0) {
      return { itemId: picker.pick(fresh), quantity: 1 };
    }
  }
  const [itemId, quantity] = picker.pick(SUPPLIES[session.badges < 2 ? 0 : session.badges < 5 ? 1 : 2]);
  return { itemId, quantity };
}
