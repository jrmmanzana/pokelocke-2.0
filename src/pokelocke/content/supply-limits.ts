/*
 * SPDX-FileCopyrightText: 2026 Pokelocke contributors
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { SeededPicker } from "#pokelocke/run/seeded-picker";

/** Hyper Potions heal so much more than Super Potions that they would make the first gyms easy. */
const HYPER_POTION_BADGES = 3;
/** Chance, in percent, that one turns up right after that. From the badge after that on, they are nothing special. */
const FIRST_HYPER_POTION_CHANCE = 30;
/** Chance, in percent, that there is one less of something that comes in twos or more. That is about 5% of all items. */
const ONE_LESS_CHANCE = 24;

interface Supplies {
  itemId: string;
  quantity: number;
}

/** What to give instead of a Hyper Potion that comes too early. */
export function holdBackHyperPotions<T extends Supplies>(supplies: T, badges: number, seed: string): T {
  if (supplies.itemId !== "hyper-potion" || badges > HYPER_POTION_BADGES) {
    return supplies;
  }
  const picker = new SeededPicker(`${seed}-hyper-potion`);
  return badges === HYPER_POTION_BADGES && picker.nextInt(100) < FIRST_HYPER_POTION_CHANCE
    ? supplies
    : { ...supplies, itemId: "super-potion" };
}

/** Everything that applies to supplies that are found on the way. */
export function limitSupplies<T extends Supplies>(supplies: T, badges: number, seed: string): T {
  const isOneLess = supplies.quantity > 1 && new SeededPicker(`${seed}-one-less`).nextInt(100) < ONE_LESS_CHANCE;
  return holdBackHyperPotions(isOneLess ? { ...supplies, quantity: supplies.quantity - 1 } : supplies, badges, seed);
}
