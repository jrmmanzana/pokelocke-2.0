/*
 * SPDX-FileCopyrightText: 2026 Pokelocke contributors
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { globalScene } from "#app/global-scene";
import { EvolutionItem, pokemonEvolutions, type SpeciesFormEvolution } from "#balance/pokemon-evolutions";
import type { SpeciesId } from "#enums/species-id";
import type { PlayerPokemon } from "#field/pokemon";
import { getPokelockeBagQuantity, removePokelockeBagItem } from "#pokelocke/items/bag";
import type { PokelockeSessionData } from "#pokelocke/run/run-state";
import { getPokemonSpecies } from "#utils/pokemon-utils";

function getItemId(evolution: SpeciesFormEvolution): string {
  return EvolutionItem[evolution.evoItem].toLowerCase().replaceAll("_", "-");
}

function getEvolutions(speciesId: SpeciesId): SpeciesFormEvolution[] {
  const evolutions = Object.hasOwn(pokemonEvolutions, speciesId) ? pokemonEvolutions[speciesId] : [];
  return evolutions.filter(({ evoItem }) => evoItem !== EvolutionItem.NONE);
}

/** What a Pokemon can evolve into right now with an item. */
export function getItemEvolution(pokemon: PlayerPokemon, itemId: string): SpeciesFormEvolution | null {
  return (
    getEvolutions(pokemon.species.speciesId).find(
      evolution => getItemId(evolution) === itemId && evolution.isValidItemEvolution(pokemon),
    ) ?? null
  );
}

/** The evolution items that somebody in the party or in the box can use. */
export function getUsefulEvolutionItems({ livingBox }: PokelockeSessionData): string[] {
  const party = globalScene
    .getPlayerParty()
    .flatMap(pokemon =>
      getEvolutions(pokemon.species.speciesId).filter(evolution => evolution.isValidItemEvolution(pokemon)),
    );
  // Whoever is in the box only counts if there are no conditions, which would take a real Pokemon to check.
  const box = livingBox.flatMap(({ species, formIndex, level }) => {
    const formKey = getPokemonSpecies(species).forms.at(formIndex)?.formKey ?? "";
    return getEvolutions(species).filter(
      evolution =>
        !evolution.condition && level >= evolution.level && (!evolution.preFormKey || evolution.preFormKey === formKey),
    );
  });
  return [...new Set([...party, ...box].map(getItemId))].sort();
}

/** The same, without those that are in the bag already. */
export function getMissingEvolutionItems(session: PokelockeSessionData): string[] {
  return getUsefulEvolutionItems(session).filter(itemId => getPokelockeBagQuantity(session, itemId) === 0);
}

/** For example "Poliwhirl into Poliwrath", for everyone in the party who can use the item. */
export function describeEvolutions(itemId: string): string {
  const evolutions = globalScene.getPlayerParty().flatMap(pokemon => {
    const evolution = getItemEvolution(pokemon, itemId);
    return evolution
      ? [`${pokemon.getNameToRender()} (Lv. ${pokemon.level}) into ${getPokemonSpecies(evolution.speciesId).getName()}`]
      : [];
  });
  return evolutions.length > 0 ? `Evolves ${evolutions.join(", ")}.` : "For somebody in your box.";
}

/**
 * Use up an item and queue the evolution. Whatever is on screen has to make way for it.
 * @returns Whether it worked
 */
export function useEvolutionItem(session: PokelockeSessionData, pokemon: PlayerPokemon, itemId: string): boolean {
  const evolution = getItemEvolution(pokemon, itemId);
  if (!evolution || !removePokelockeBagItem(session, itemId, 1).success) {
    return false;
  }
  // The item is gone, so the evolution cannot be cancelled.
  globalScene.phaseManager.unshiftNew("EvolutionPhase", pokemon, evolution, pokemon.level, false);
  return true;
}
