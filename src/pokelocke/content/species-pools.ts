/*
 * SPDX-FileCopyrightText: 2026 Pokelocke contributors
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { pokemonPrevolutions } from "#balance/pokemon-evolutions";
import { speciesStarterCosts } from "#balance/starters";
import { allSpecies } from "#data/data-lists";
import type { PokemonType } from "#enums/pokemon-type";
import type { SpeciesId } from "#enums/species-id";

/** Fewest species to pick a team from, so that every trainer has some variety. */
const MIN_POOL_SIZE = 6;
const HIGHEST_COST = 10;

/**
 * Unevolved, non-legendary species that trainers can use.
 * Starter cost doubles as a rough strength rating, so early trainers can be kept weak.
 * If too few species are weak enough, the limit is raised one step at a time.
 */
export function getTrainerSpeciesPool(types: readonly PokemonType[], maxCost: number): SpeciesId[] {
  const eligible = allSpecies.filter(
    species =>
      !species.legendary
      && !species.subLegendary
      && !species.mythical
      && !Object.hasOwn(pokemonPrevolutions, species.speciesId)
      && Object.hasOwn(speciesStarterCosts, species.speciesId)
      && (types.length === 0 || types.some(type => species.isOfType(type))),
  );
  for (let limit = maxCost; limit < HIGHEST_COST; limit++) {
    const pool = eligible.filter(
      species => getCost(species.speciesId) <= limit && species.baseTotal <= getStatLimit(limit),
    );
    if (pool.length >= MIN_POOL_SIZE) {
      return pool.map(species => species.speciesId);
    }
  }
  return eligible.map(species => species.speciesId);
}

/** Cheap species that never evolve can still have the stats of a fully evolved one, so those are limited as well. */
function getStatLimit(cost: number): number {
  return 300 + cost * 40;
}

function getCost(speciesId: SpeciesId): number {
  return (speciesStarterCosts as Record<number, number>)[speciesId] ?? 5;
}
