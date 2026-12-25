/*
 * SPDX-FileCopyrightText: 2026 Pokelocke contributors
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { rollItem } from "#pokelocke/content/item-odds";
import { limitSupplies } from "#pokelocke/content/supply-limits";
import { getAllBagItems } from "#pokelocke/items/bag";
import { PokelockeNodeKind, PokelockeStepKind } from "#pokelocke/run/run-node";
import type { PokelockeBattlePlan } from "#pokelocke/run/run-progress";
import type { PokelockeSessionData } from "#pokelocke/run/run-state";
import { SeededPicker } from "#pokelocke/run/seeded-picker";
import { getHeldItemStock } from "#pokelocke/town/shop-inventory";

export interface PokelockeFind {
  itemId: string;
  quantity: number;
}

/** Chance, in percent, that a trainer on a route hands over a held item instead of supplies. */
const HELD_ITEM_CHANCE = 45;

/** Chance, in percent, that a trainer hands over an evolution item, as long as the player can use one. */
const EVOLUTION_ITEM_CHANCE = 15;

/** The same for an item that one of the battle powers of the run needs. */
const POWER_ITEM_CHANCE = 15;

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

/** Something useful for the road, for that stage of the run. */
export function pickSupplies(picker: SeededPicker, badges: number): PokelockeFind {
  const [itemId, quantity] = picker.pick(SUPPLIES[badges < 2 ? 0 : badges < 5 ? 1 : 2]);
  return limitSupplies({ itemId, quantity }, badges, `${picker.nextInt(1_000_000)}`);
}

/**
 * What winning a trainer battle yields: supplies, or a held item the player does not have yet.
 * Leaders, bosses and the rival, except in the very first battle, always give an item, with better odds of a rare one.
 * In optional battles, the prize was agreed on beforehand.
 * The boss of the evil team also gives up a Master Ball, just in time for the legendary.
 * Trainers may give up an evolution item instead, but only one of `evolutionItems`, so that it never goes to waste.
 * The same goes for `powerItems`, which are for the battle powers of the run.
 * @returns Nothing for some battles; the wild catch of a route has its own reward
 */
export function getBattleFinds(
  session: PokelockeSessionData,
  battle: PokelockeBattlePlan,
  evolutionItems: readonly string[] = [],
  powerItems: readonly string[] = [],
): PokelockeFind[] {
  const find = getBattleFind(session, battle, evolutionItems, powerItems);
  const isEvilBoss = battle.endsNode && battle.node.kind === PokelockeNodeKind.EVIL_TEAM;
  return [...(find ? [find] : []), ...(isEvilBoss ? [{ itemId: "master-ball", quantity: 1 }] : [])];
}

function getBattleFind(
  session: PokelockeSessionData,
  { node, step, endsNode }: PokelockeBattlePlan,
  evolutionItems: readonly string[],
  powerItems: readonly string[],
): PokelockeFind | null {
  if (step.kind !== PokelockeStepKind.TRAINER_BATTLE || node.kind === PokelockeNodeKind.CHAMPION) {
    return null;
  }
  if (step.prize) {
    return step.prize;
  }
  const picker = new SeededPicker(`${session.runSeed}-${step.id}-find`);
  const isBoss =
    (step.isRival && step.opponent?.threatBand === "boss")
    || (endsNode && (node.kind === PokelockeNodeKind.GYM || node.kind === PokelockeNodeKind.EVIL_TEAM));
  const isRoute = node.kind === PokelockeNodeKind.ROUTE;

  // Has a picker of its own, so that everything else stays the same whether or not there is anyone to evolve.
  const evolutionPicker = new SeededPicker(`${session.runSeed}-${step.id}-evolution`);
  if (!isBoss && evolutionItems.length > 0 && evolutionPicker.nextInt(100) < EVOLUTION_ITEM_CHANCE) {
    return { itemId: evolutionPicker.pick(evolutionItems), quantity: 1 };
  }
  const powerPicker = new SeededPicker(`${session.runSeed}-${step.id}-power-item`);
  if (!isBoss && powerItems.length > 0 && powerPicker.nextInt(100) < POWER_ITEM_CHANCE) {
    return { itemId: powerPicker.pick(powerItems), quantity: 1 };
  }
  if (isBoss || (isRoute && picker.nextInt(100) < HELD_ITEM_CHANCE)) {
    const owned = new Set([...getAllBagItems(session), ...session.heldItemSlots].map(({ itemId }) => itemId));
    const fresh = getHeldItemStock(true).filter(itemId => !owned.has(itemId));
    const itemId = rollItem(picker, fresh, isBoss ? "boss" : "trainer", session.badges);
    if (itemId) {
      return { itemId, quantity: 1 };
    }
  }
  return pickSupplies(picker, session.badges);
}
