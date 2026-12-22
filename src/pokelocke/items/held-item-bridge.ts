/*
 * SPDX-FileCopyrightText: 2026 Pokelocke contributors
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { modifierTypes } from "#data/data-lists";
import type { Pokemon } from "#field/pokemon";
import { type PersistentModifier, PokemonFormChangeItemModifier, PokemonHeldItemModifier } from "#modifiers/modifier";
import { PokemonHeldItemModifierType } from "#modifiers/modifier-type";
import { getPokelockeItemDefinition } from "#pokelocke/items/item-catalog";
import type { PokelockeSessionData } from "#pokelocke/run/run-state";

export interface PokelockeHeldItemBridgeScene {
  pokelocke: PokelockeSessionData | null;
  modifiers: PersistentModifier[];
  getPlayerParty(): Pokemon[];
  addModifier(
    modifier: PokemonHeldItemModifier,
    ignoreUpdate?: boolean,
    playSound?: boolean,
    virtual?: boolean,
    instant?: boolean,
  ): boolean;
  removeModifier(modifier: PersistentModifier, enemy?: boolean): boolean;
  updateModifiers(player?: boolean, instant?: boolean): void;
}

export function syncPokelockeHeldItemModifiers(scene: PokelockeHeldItemBridgeScene): number {
  const session = scene.pokelocke;
  if (!session) {
    return 0;
  }

  removePlayerHeldItemModifiers(scene);

  let bridgedCount = 0;
  const party = scene.getPlayerParty();
  for (const slot of session.heldItemSlots) {
    const pokemon = party.find(candidate => candidate.id === slot.pokemonId);
    const modifier = pokemon ? createHeldItemModifier(slot.itemId, pokemon) : null;

    if (modifier && scene.addModifier(modifier, true, false, false, true)) {
      bridgedCount++;
    }
  }

  scene.updateModifiers(true, true);
  return bridgedCount;
}

export function hasPokelockeOccupiedHeldItemSlot(pokemon: Pokemon): boolean {
  return pokemon.getHeldItems().some(item => !(item instanceof PokemonFormChangeItemModifier));
}

function removePlayerHeldItemModifiers(scene: PokelockeHeldItemBridgeScene): void {
  for (const modifier of scene.modifiers.slice()) {
    if (modifier instanceof PokemonHeldItemModifier && !(modifier instanceof PokemonFormChangeItemModifier)) {
      scene.removeModifier(modifier);
    }
  }
}

function createHeldItemModifier(itemId: string, pokemon: Pokemon): PokemonHeldItemModifier | null {
  const definition = getPokelockeItemDefinition(itemId);
  const modifierTypeFunc = definition?.modifierTypeKey ? modifierTypes[definition.modifierTypeKey] : undefined;
  const modifierType = modifierTypeFunc?.();

  if (!(modifierType instanceof PokemonHeldItemModifierType)) {
    return null;
  }

  const modifier = modifierType.newModifier(pokemon);
  if (!(modifier instanceof PokemonHeldItemModifier)) {
    return null;
  }

  modifier.stackCount = 1;
  return modifier;
}
