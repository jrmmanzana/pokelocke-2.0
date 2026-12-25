/*
 * SPDX-FileCopyrightText: 2026 Pokelocke contributors
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import type { MoveId } from "#enums/move-id";
import { getPokelockeItemDefinition } from "#pokelocke/items/item-catalog";
import type { PokelockeSessionData, PokelockeSystemData } from "#pokelocke/run/run-state";
import { getTownId } from "#pokelocke/town/towns";

/** How many a town has of what it always sells. Two friends share them. */
const LIMITS: Readonly<Record<string, number>> = {
  "poke-ball": 10,
  "great-ball": 8,
  "ultra-ball": 6,
  potion: 5,
  "super-potion": 5,
  "hyper-potion": 4,
  "max-potion": 3,
  "full-restore": 2,
  antidote: 3,
  "paralyze-heal": 3,
  awakening: 3,
  "burn-heal": 3,
  "ice-heal": 3,
  "full-heal": 3,
  elixir: 3,
  "sitrus-berry": 3,
  "lum-berry": 3,
};
/** Two of a team may need the same one. */
const EVOLUTION_ITEM_LIMIT = 2;

/** There is one of each TM and of everything that is held or used for a battle power. */
function getLimit(key: string): number {
  return LIMITS[key] ?? (getPokelockeItemDefinition(key)?.category === "evolution" ? EVOLUTION_ITEM_LIMIT : 1);
}

/** What happened in the shop of the town that the player is in. It starts afresh in the next one. */
function getTownState(session: PokelockeSessionData): NonNullable<PokelockeSessionData["progress"]["town"]> {
  const { progress } = session;
  const id = getTownId(session);
  if (progress.town?.id !== id) {
    progress.town = { id, sold: {} };
  }
  return progress.town;
}

/** How many are left on the shelf. */
export function countStock(session: PokelockeSessionData, key: string): number {
  return Math.max(getLimit(key) - (getTownState(session).sold[key] ?? 0), 0);
}

export function isSoldOut(session: PokelockeSessionData, key: string): boolean {
  return countStock(session, key) === 0;
}

export function takeOffShelf(session: PokelockeSessionData, key: string, quantity = 1): void {
  const { sold } = getTownState(session);
  sold[key] = (sold[key] ?? 0) + quantity;
}

export function describeStock(session: PokelockeSessionData, key: string): string {
  const count = countStock(session, key);
  return count === 1 ? "Only one left!" : `${count} left.`;
}

/** The counters stay as they were on arrival, so that a shop is the same before and after the gym. */
export function getCounters(session: PokelockeSessionData, system: PokelockeSystemData): readonly string[] {
  const town = getTownState(session);
  town.counters ??= [...system.townUpgradeUnlocks];
  return town.counters;
}

export function getTmKey(moveId: MoveId): string {
  return `tm-${moveId}`;
}
