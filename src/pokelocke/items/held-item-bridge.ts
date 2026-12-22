/*
 * SPDX-FileCopyrightText: 2026 Pokelocke contributors
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { modifierTypes } from "#data/data-lists";
import type { Pokemon } from "#field/pokemon";
import { type PersistentModifier, PokemonFormChangeItemModifier, PokemonHeldItemModifier } from "#modifiers/modifier";
import { type ModifierType, ModifierTypeGenerator, PokemonHeldItemModifierType } from "#modifiers/modifier-type";
import { getPokelockeItemDefinition, POKELOCKE_ITEM_CATALOG } from "#pokelocke/items/item-catalog";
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

/** Create the engine modifier that gives a catalog item its battle effect. */
export function createHeldItemModifier(itemId: string, pokemon: Pokemon): PokemonHeldItemModifier | null {
  const definition = getPokelockeItemDefinition(itemId);
  if (definition?.category !== "heldItem" || !definition.modifierTypeKey) {
    return null;
  }

  let modifierType: ModifierType | null = modifierTypes[definition.modifierTypeKey]();
  if (modifierType instanceof ModifierTypeGenerator) {
    modifierType = modifierType.generateType([pokemon], [definition.modifierArg]);
  }
  if (!(modifierType instanceof PokemonHeldItemModifierType)) {
    return null;
  }

  // Saved modifiers are looked up by this id when the session is loaded
  modifierType.withIdFromFunc(modifierTypes[definition.modifierTypeKey]);
  const modifier = modifierType.newModifier(pokemon);
  if (!(modifier instanceof PokemonHeldItemModifier)) {
    return null;
  }

  modifier.stackCount = 1;
  return modifier;
}

/**
 * Carry the outcome of a battle back to the equipment slots:
 * used, stolen or knocked-off items are gone, and items the player stole are kept.
 * @returns The item ids that were lost
 */
export function syncPokelockeHeldItemSlots(scene: PokelockeHeldItemBridgeScene): string[] {
  const session = scene.pokelocke;
  if (!session) {
    return [];
  }

  const lost: string[] = [];
  for (const pokemon of scene.getPlayerParty()) {
    const held = pokemon.getHeldItems().find(item => !(item instanceof PokemonFormChangeItemModifier));
    const slot = session.heldItemSlots.find(candidate => candidate.pokemonId === pokemon.id);
    if (slot && held && createHeldItemModifier(slot.itemId, pokemon)?.matchType(held)) {
      continue;
    }

    if (slot) {
      session.heldItemSlots.splice(session.heldItemSlots.indexOf(slot), 1);
      lost.push(slot.itemId);
    }
    const gained = held && findCatalogItem(held, pokemon);
    if (gained) {
      session.heldItemSlots.push({ pokemonId: pokemon.id, itemId: gained });
    }
  }
  return lost;
}

function findCatalogItem(held: PokemonHeldItemModifier, pokemon: Pokemon): string | undefined {
  return Object.keys(POKELOCKE_ITEM_CATALOG).find(itemId => createHeldItemModifier(itemId, pokemon)?.matchType(held));
}
