/*
 * SPDX-FileCopyrightText: 2026 Pokelocke contributors
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import type { Pokemon } from "#field/pokemon";
import { removePokelockeBagItem } from "#pokelocke/items/bag";
import { getPokelockeItemDefinition } from "#pokelocke/items/item-catalog";
import type { PokelockeBagEntry, PokelockeSessionData } from "#pokelocke/run/run-state";

type MedicineTarget = Pick<Pokemon, "hp" | "getMaxHp" | "isFainted" | "status" | "resetStatus" | "moveset">;

export function getMedicineEntries(session: PokelockeSessionData): PokelockeBagEntry[] {
  return session.bag.filter(entry => getPokelockeItemDefinition(entry.itemId)?.category === "medicine");
}

/** Whether an item would do anything for this Pokemon. Fainted Pokemon are beyond help. */
export function canUseMedicine(itemId: string, pokemon: MedicineTarget): boolean {
  const effect = getPokelockeItemDefinition(itemId)?.medicine;
  if (!effect || pokemon.isFainted()) {
    return false;
  }
  return (
    (!!effect.heal && pokemon.hp < pokemon.getMaxHp())
    || (!!pokemon.status && !!effect.cures?.includes(pokemon.status.effect))
    || (!!effect.restoresPp && pokemon.moveset.some(move => move.ppUsed > 0))
  );
}

export function applyMedicine(session: PokelockeSessionData, itemId: string, pokemon: MedicineTarget): boolean {
  const effect = getPokelockeItemDefinition(itemId)?.medicine;
  if (!effect || !canUseMedicine(itemId, pokemon) || !removePokelockeBagItem(session, itemId, 1).success) {
    return false;
  }

  if (effect.heal) {
    const amount = effect.heal === "full" ? pokemon.getMaxHp() : effect.heal;
    pokemon.hp = Math.min(pokemon.hp + amount, pokemon.getMaxHp());
  }
  if (pokemon.status && effect.cures?.includes(pokemon.status.effect)) {
    pokemon.resetStatus(true, false, false, false);
  }
  if (effect.restoresPp) {
    for (const move of pokemon.moveset) {
      move.ppUsed = 0;
    }
  }
  return true;
}
