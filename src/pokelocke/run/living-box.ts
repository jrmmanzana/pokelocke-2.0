/*
 * SPDX-FileCopyrightText: 2026 Pokelocke contributors
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { globalScene } from "#app/global-scene";
import type { PlayerPokemon } from "#field/pokemon";
import { addPokelockeBagItem, getPokelockeHeldItemSlot } from "#pokelocke/items/bag";
import { isStoneOrCrystal } from "#pokelocke/items/item-catalog";
import type { PokelockeSessionData } from "#pokelocke/run/run-state";
import { PokemonData } from "#system/pokemon-data";

/** Move a party member into the living box. */
export function depositPokemon(session: PokelockeSessionData, pokemon: PlayerPokemon): void {
  session.livingBox.push(new PokemonData(pokemon));
  globalScene.removePokemonFromPlayerParty(pokemon);
}

/** Move a boxed Pokemon into the party. */
export async function withdrawPokemon(session: PokelockeSessionData, boxIndex: number): Promise<PlayerPokemon> {
  const pokemon = await loadBoxPokemon(session, boxIndex);
  session.livingBox.splice(boxIndex, 1);
  globalScene.getPlayerParty().push(pokemon);
  return pokemon;
}

/** Build a displayable Pokemon from a box entry without taking it out of the box. */
export async function loadBoxPokemon(session: PokelockeSessionData, boxIndex: number): Promise<PlayerPokemon> {
  // Entries are plain objects after a reload, so they need to be wrapped again.
  const pokemon = new PokemonData(session.livingBox[boxIndex]).toPokemon() as PlayerPokemon;
  pokemon.setVisible(false);
  await pokemon.loadAssets(false);
  return pokemon;
}

/**
 * Take every fallen Pokemon out of the party. Their records live on in the death box.
 * What they held is gone, except for Mega Stones and Z-Crystals, which go back to the bag.
 */
export function buryFaintedPokemon(session: PokelockeSessionData): string[] {
  const buried: string[] = [];
  for (const pokemon of globalScene.getPlayerParty().slice()) {
    if (!pokemon.isFainted() && !session.deathBox.some(entry => entry.pokemon.id === pokemon.id)) {
      continue;
    }
    buried.push(pokemon.getNameToRender());
    const held = getPokelockeHeldItemSlot(session, pokemon.id);
    if (held && isStoneOrCrystal(held.itemId)) {
      addPokelockeBagItem(session, held.itemId, 1);
    }
    session.heldItemSlots = session.heldItemSlots.filter(slot => slot.pokemonId !== pokemon.id);
    globalScene.removePokemonFromPlayerParty(pokemon);
  }
  return buried;
}
