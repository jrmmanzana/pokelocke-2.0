/*
 * SPDX-FileCopyrightText: 2026 Pokelocke contributors
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { globalScene } from "#app/global-scene";
import type { TrainerSlot } from "#enums/trainer-slot";
import type { EnemyPokemon } from "#field/pokemon";
import { PokemonMove } from "#moves/pokemon-move";
import type { PreparedSet } from "#pokelocke/run/run-node";
import { getPokemonSpecies } from "#utils/pokemon-utils";

/** Write down everything about an opponent that would otherwise be rolled when its battle starts. */
export function getPreparedSet({
  species,
  formIndex,
  gender,
  abilityIndex,
  nature,
  moveset,
}: EnemyPokemon): PreparedSet {
  return {
    speciesId: species.speciesId,
    formIndex,
    gender,
    abilityIndex,
    nature,
    moves: moveset.map(({ moveId }) => moveId),
  };
}

export function createPreparedEnemy(set: PreparedSet, level: number, slot: TrainerSlot): EnemyPokemon {
  const enemy = globalScene.addEnemyPokemon(
    getPokemonSpecies(set.speciesId),
    level,
    slot,
    false,
    false,
    undefined,
    pokemon => {
      pokemon.formIndex = set.formIndex;
      pokemon.gender = set.gender;
      pokemon.abilityIndex = set.abilityIndex;
    },
  );
  enemy.setNature(set.nature);
  enemy.moveset = set.moves.map(moveId => new PokemonMove(moveId));
  return enemy;
}
