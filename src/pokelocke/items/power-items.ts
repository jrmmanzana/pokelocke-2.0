/*
 * SPDX-FileCopyrightText: 2026 Pokelocke contributors
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { globalScene } from "#app/global-scene";
import { SpeciesFormChangeItemTrigger } from "#data/form-change-triggers";
import type { SpeciesFormChange } from "#data/pokemon-forms";
import { FormChangeItem } from "#enums/form-change-item";
import { MoveCategory } from "#enums/move-category";
import { MoveId } from "#enums/move-id";
import type { PokemonType } from "#enums/pokemon-type";
import { SpeciesId } from "#enums/species-id";
import type { PlayerPokemon, Pokemon } from "#field/pokemon";
import type { Move } from "#moves/move";
import { getPokelockeHeldItemSlot, removePokelockeBagItem } from "#pokelocke/items/bag";
import { MAX_MUSHROOMS, TERA_SHARDS, Z_CRYSTALS } from "#pokelocke/items/item-catalog";
import type { PokelockeSessionData } from "#pokelocke/run/run-state";

/**
 * A battle power needs a second item to work.
 * Mega Stones and Z-Crystals have to be held, which leaves no room for another held item.
 * Max Mushrooms and Tera Shards are used up on one Pokemon.
 */

/** @returns The item that a Mega Evolution takes */
export function getMegaStone({ trigger }: SpeciesFormChange): string {
  return FormChangeItem[(trigger as SpeciesFormChangeItemTrigger).item].toLowerCase().replaceAll("_", "-");
}

function getHeldItem({ id }: Pokemon): string | undefined {
  const { pokelocke } = globalScene;
  return pokelocke ? getPokelockeHeldItemSlot(pokelocke, id)?.itemId : undefined;
}

export function holdsMegaStone(pokemon: Pokemon, change: SpeciesFormChange): boolean {
  return change.trigger instanceof SpeciesFormChangeItemTrigger && getHeldItem(pokemon) === getMegaStone(change);
}

export function canTakeZPower({ id, category }: Move): boolean {
  return category !== MoveCategory.STATUS && id !== MoveId.STRUGGLE;
}

/** Whether a Pokemon holds the crystal that turns this attack into a Z-Move. */
export function holdsZCrystal(pokemon: Pokemon, move: Move): boolean {
  const itemId = Z_CRYSTALS.get(move.type);
  return !!itemId && canTakeZPower(move) && getHeldItem(pokemon) === itemId;
}

/** Whether a Pokemon has eaten the mushrooms that let it Gigantamax. */
export function hasEatenMushrooms(session: PokelockeSessionData, pokemonId: number): boolean {
  return session.gigantamaxIds?.includes(pokemonId) ?? false;
}

export function useMaxMushrooms(session: PokelockeSessionData, pokemon: PlayerPokemon): boolean {
  if (hasEatenMushrooms(session, pokemon.id) || !removePokelockeBagItem(session, MAX_MUSHROOMS, 1).success) {
    return false;
  }
  session.gigantamaxIds = [...(session.gigantamaxIds ?? []), pokemon.id];
  return true;
}

export function getShardType(itemId: string): PokemonType | undefined {
  return [...TERA_SHARDS].find(([, shard]) => shard === itemId)?.[0];
}

/** The Tera Types of these never change. */
const FIXED_TERA_SPECIES = [SpeciesId.TERAPAGOS, SpeciesId.OGERPON, SpeciesId.SHEDINJA];

export function canUseTeraShard(pokemon: PlayerPokemon, itemId: string): boolean {
  return pokemon.getTeraType() !== getShardType(itemId) && !FIXED_TERA_SPECIES.some(id => pokemon.hasSpecies(id));
}

export function useTeraShard(session: PokelockeSessionData, pokemon: PlayerPokemon, itemId: string): boolean {
  const type = getShardType(itemId);
  if (type === undefined || !canUseTeraShard(pokemon, itemId) || !removePokelockeBagItem(session, itemId, 1).success) {
    return false;
  }
  pokemon.teraType = type;
  return true;
}
