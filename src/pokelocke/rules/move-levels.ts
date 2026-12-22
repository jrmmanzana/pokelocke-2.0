/*
 * SPDX-FileCopyrightText: 2026 Pokelocke contributors
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { EVOLVE_MOVE, RELEARN_MOVE } from "#app/constants";
import { pokemonPrevolutions } from "#balance/pokemon-evolutions";
import { pokemonSpeciesLevelMoves } from "#balance/pokemon-level-moves";
import type { MoveId } from "#enums/move-id";
import type { SpeciesId } from "#enums/species-id";
import type { Pokemon } from "#field/pokemon";

/** For the few moves that nothing learns by levelling up. */
const DEFAULT_LEVEL = 30;

let usualLevels: Map<MoveId, number> | undefined;

/** The level by which a quarter of all Pokemon that learn a move by levelling up have it. */
export function getUsualMoveLevel(moveId: MoveId): number {
  if (!usualLevels) {
    const levels = new Map<MoveId, number[]>();
    for (const [level, move] of Object.values(pokemonSpeciesLevelMoves).flat()) {
      if (level > 1) {
        levels.set(move, [...(levels.get(move) ?? []), level]);
      }
    }
    usualLevels = new Map(
      [...levels].map(([move, all]) => [move, all.sort((a, b) => a - b)[Math.floor((all.length - 1) / 4)]]),
    );
  }
  return usualLevels.get(moveId) ?? DEFAULT_LEVEL;
}

/**
 * The level from which a Pokemon may have a move that its species only has for the move reminder.
 * Such moves have no level of their own, and evolved species list many strong ones at level 1.
 */
export function getReminderLevel(pokemon: Pokemon, moveId: MoveId): number {
  const levels: number[] = [];
  let speciesId: SpeciesId | undefined = pokemon.species.speciesId;
  while (speciesId !== undefined) {
    const previous: SpeciesId | undefined = pokemonPrevolutions[speciesId];
    // Forms have lists of their own
    const learnset =
      speciesId === pokemon.species.speciesId
        ? pokemon.getSpeciesForm(true).getLevelMoves()
        : (pokemonSpeciesLevelMoves[speciesId] ?? []);
    for (const [level, move] of learnset) {
      const isRealLevel = level > 1 || level === EVOLVE_MOVE || (level === 1 && previous === undefined);
      if (move === moveId && level !== RELEARN_MOVE && isRealLevel) {
        levels.push(level);
      }
    }
    speciesId = previous;
  }
  return levels.length > 0 ? Math.min(...levels) : getUsualMoveLevel(moveId);
}
