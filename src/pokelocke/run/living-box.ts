/*
 * SPDX-FileCopyrightText: 2026 Pokelocke contributors
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { PLAYER_PARTY_MAX_SIZE } from "#app/constants";
import { globalScene } from "#app/global-scene";
import type { PlayerPokemon } from "#field/pokemon";
import { addPokelockeBagItem, asOwnerOf, getPokelockeHeldItemSlot } from "#pokelocke/items/bag";
import { isStoneOrCrystal } from "#pokelocke/items/item-catalog";
import type { PokelockeSessionData } from "#pokelocke/run/run-state";
import { PokemonData } from "#system/pokemon-data";

/** Everyone who is still alive and belongs to the player, wherever they are. */
export function countLiving({ livingBox, favor }: PokelockeSessionData): number {
  const party = globalScene.getPlayerParty().filter(pokemon => !pokemon.isFainted());
  return party.length + livingBox.length + (favor?.pokemon ? 1 : 0);
}

/** Whether there is an egg in the party. */
export function hasEgg({ favor }: PokelockeSessionData): boolean {
  return favor?.id === "egg";
}

/** How many Pokemon the player can have along. An egg takes up the place of one. */
export function getPartyLimit(session: PokelockeSessionData): number {
  return PLAYER_PARTY_MAX_SIZE - (hasEgg(session) ? 1 : 0);
}

/** Whether whoever runs the game can take one more Pokemon along. In a run for two, a friend has places of their own. */
export function hasPartyRoom(session: PokelockeSessionData): boolean {
  const { coop } = session;
  const own = globalScene.getPlayerParty().filter(({ id }) => !coop?.partnerIds.includes(id));
  return own.length < (coop ? getPartyLimit(session) - PLAYER_PARTY_MAX_SIZE / 2 : getPartyLimit(session));
}

/** Take a Pokemon out of the party for good, or at least until somebody brings it back. */
export function sendAway(pokemon: PlayerPokemon): void {
  globalScene.removePokemonFromPlayerParty(pokemon);
}

/** Move a party member into the living box. */
export function depositPokemon(session: PokelockeSessionData, pokemon: PlayerPokemon): void {
  session.livingBox.push(new PokemonData(pokemon));
  globalScene.removePokemonFromPlayerParty(pokemon);
}

/** Move a boxed Pokemon into the party. */
export async function withdrawPokemon(session: PokelockeSessionData, boxIndex: number): Promise<PlayerPokemon> {
  const entry = session.livingBox[boxIndex];
  const pokemon = await loadBoxPokemon(session, boxIndex);
  // A friend may have changed something in the meantime.
  session.livingBox.splice(session.livingBox.indexOf(entry), 1);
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
      addPokelockeBagItem(asOwnerOf(session, pokemon.id), held.itemId, 1);
    }
    session.heldItemSlots = session.heldItemSlots.filter(slot => slot.pokemonId !== pokemon.id);
    globalScene.removePokemonFromPlayerParty(pokemon);
  }
  return buried;
}
