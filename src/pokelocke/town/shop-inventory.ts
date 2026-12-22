/*
 * SPDX-FileCopyrightText: 2026 Pokelocke contributors
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { addPokelockeBagItem } from "#pokelocke/items/bag";
import {
  getPokelockeItemDefinition,
  type PokelockeItemDefinition,
  TYPE_BOOSTER_ITEM_IDS,
} from "#pokelocke/items/item-catalog";
import type { PokelockeSessionData } from "#pokelocke/run/run-state";

export type PokelockePurchaseResult =
  | { success: true; item: PokelockeItemDefinition; newMoney: number }
  | { success: false; reason: "insufficient-funds" | "unknown-item" };

/** Stock and the number of badges needed before each item appears. */
const MART_STOCK: readonly [itemId: string, badges: number][] = [
  ["poke-ball", 0],
  ["great-ball", 1],
  ["ultra-ball", 4],
  ["potion", 0],
  ["super-potion", 1],
  ["hyper-potion", 4],
  ["max-potion", 6],
  ["full-heal", 0],
  ["elixir", 2],
];

const HELD_ITEM_STOCK: readonly string[] = [
  "sitrus-berry",
  "lum-berry",
  "wide-lens",
  "scope-lens",
  "quick-claw",
  "eviolite",
  ...TYPE_BOOSTER_ITEM_IDS,
];

const ADVANCED_HELD_ITEM_STOCK: readonly string[] = ["leftovers", "shell-bell", "focus-band", "toxic-orb"];

export function getMartStock(badges: number): string[] {
  return MART_STOCK.filter(([, required]) => badges >= required).map(([itemId]) => itemId);
}

export function getHeldItemStock(hasAdvancedStock: boolean): string[] {
  return hasAdvancedStock ? [...ADVANCED_HELD_ITEM_STOCK, ...HELD_ITEM_STOCK] : [...HELD_ITEM_STOCK];
}

export function buyPokelockeItem(
  session: PokelockeSessionData,
  money: number,
  stock: readonly string[],
  itemId: string,
): PokelockePurchaseResult {
  const item = stock.includes(itemId) ? getPokelockeItemDefinition(itemId) : null;
  if (!item) {
    return { success: false, reason: "unknown-item" };
  }
  if (money < item.price) {
    return { success: false, reason: "insufficient-funds" };
  }

  addPokelockeBagItem(session, itemId, 1);
  return { success: true, item, newMoney: money - item.price };
}
