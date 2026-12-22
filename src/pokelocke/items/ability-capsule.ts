/*
 * SPDX-FileCopyrightText: 2026 Pokelocke contributors
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { AbilityId } from "#enums/ability-id";
import type { PlayerPokemon } from "#field/pokemon";
import { removePokelockeBagItem } from "#pokelocke/items/bag";
import type { PokelockeSessionData } from "#pokelocke/run/run-state";

/** Where the engine keeps the hidden ability among those of a species. */
const HIDDEN_ABILITY_INDEX = 2;

/** Whether the Pokemon has a hidden ability that differs from the one it has now. */
export function canUseAbilityCapsule(pokemon: PlayerPokemon): boolean {
  const { abilityHidden } = pokemon.getSpeciesForm();
  return (
    pokemon.abilityIndex !== HIDDEN_ABILITY_INDEX
    && abilityHidden !== AbilityId.NONE
    && abilityHidden !== pokemon.getAbility().id
  );
}

export function useAbilityCapsule(session: PokelockeSessionData, pokemon: PlayerPokemon): boolean {
  if (!canUseAbilityCapsule(pokemon) || !removePokelockeBagItem(session, "ability-capsule", 1).success) {
    return false;
  }
  pokemon.abilityIndex = HIDDEN_ABILITY_INDEX;
  return true;
}
