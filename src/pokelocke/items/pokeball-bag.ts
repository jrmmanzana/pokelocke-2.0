/*
 * SPDX-FileCopyrightText: 2026 Pokelocke contributors
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { PokeballType } from "#enums/pokeball";
import { getPokelockeBagQuantity, removePokelockeBagItem } from "#pokelocke/items/bag";
import type { PokelockeSessionData } from "#pokelocke/run/run-state";

const POKELOCKE_POKEBALL_ITEM_IDS: Partial<Record<PokeballType, string>> = {
  [PokeballType.POKEBALL]: "poke-ball",
  [PokeballType.GREAT_BALL]: "great-ball",
  [PokeballType.ULTRA_BALL]: "ultra-ball",
  [PokeballType.ROGUE_BALL]: "rogue-ball",
  [PokeballType.MASTER_BALL]: "master-ball",
};

export function getPokelockePokeballItemId(pokeballType: PokeballType): string | null {
  return POKELOCKE_POKEBALL_ITEM_IDS[pokeballType] ?? null;
}

export function getPokelockePokeballQuantity(
  session: PokelockeSessionData | null | undefined,
  pokeballType: PokeballType,
): number {
  const itemId = getPokelockePokeballItemId(pokeballType);
  if (!session || !itemId) {
    return 0;
  }

  return getPokelockeBagQuantity(session, itemId);
}

export function spendPokelockePokeball(
  session: PokelockeSessionData | null | undefined,
  pokeballType: PokeballType,
): boolean {
  const itemId = getPokelockePokeballItemId(pokeballType);
  if (!session || !itemId || getPokelockeBagQuantity(session, itemId) <= 0) {
    return false;
  }

  return removePokelockeBagItem(session, itemId, 1).success;
}
