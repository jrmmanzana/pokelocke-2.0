/*
 * SPDX-FileCopyrightText: 2026 Pokelocke contributors
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import type { PokelockeDeathBoxEntry, PokelockeSessionData } from "#pokelocke/run/run-state";
import { getPokemonSpecies } from "#utils/pokemon-utils";

export function isPokemonInDeathBox(session: PokelockeSessionData | null | undefined, pokemonId: number): boolean {
  return !!session?.deathBox.some(entry => entry.pokemon.id === pokemonId);
}

export function addPokelockeDeathEntry(session: PokelockeSessionData, entry: PokelockeDeathBoxEntry): boolean {
  if (isPokemonInDeathBox(session, entry.pokemon.id)) {
    return false;
  }

  session.deathBox.push(entry);
  return true;
}

export function getPokelockeDeadPokemonIds(session: PokelockeSessionData | null | undefined): Set<number> {
  return new Set(session?.deathBox.map(entry => entry.pokemon.id) ?? []);
}

export function getPokelockeDeathBoxMessage(session: PokelockeSessionData | null | undefined): string {
  if (!session || session.deathBox.length === 0) {
    return "The death box is empty.";
  }

  const pages = session.deathBox.map(entry => {
    const speciesName = getPokemonSpecies(entry.pokemon.species).getName(entry.pokemon.formIndex);
    const cause = entry.cause ? ` ${entry.cause}.` : "";
    return `${speciesName} fell at Lv. ${entry.levelDied} in ${entry.battleNodeId}.${cause}`;
  });

  return `Death Box$${pages.join("$")}`;
}
