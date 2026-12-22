/*
 * SPDX-FileCopyrightText: 2026 Pokelocke contributors
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { allMoves } from "#data/data-lists";
import type { MoveId } from "#enums/move-id";
import type { PlayerPokemon } from "#field/pokemon";
import { getReminderLevel } from "#pokelocke/rules/move-levels";
import type { PokelockeSessionData } from "#pokelocke/run/run-state";

/**
 * Moves that a Pokemon can swap in for free: its level-up moves so far and any TM it was taught.
 * Strong moves that evolved species list at level 1 wait for the level where they belong.
 */
export function getSpareMoves(pokemon: PlayerPokemon): MoveId[] {
  const known = new Set(pokemon.moveset.map(move => move.moveId));
  const levelMoves = pokemon
    .getLevelMoves(1, true)
    .filter(([level, moveId]) => level !== 1 || pokemon.level >= getReminderLevel(pokemon, moveId))
    .map(([, moveId]) => moveId);
  return [...new Set([...levelMoves.reverse(), ...(pokemon.usedTMs ?? [])])].filter(moveId => !known.has(moveId));
}

export interface ForgottenMove {
  moveId: MoveId;
  /** The level from which the Pokemon can be reminded of it. */
  level: number;
}

/** Moves that only the move reminder can bring back, including those that the Pokemon is too young for. */
export function getForgottenMoves(pokemon: PlayerPokemon): ForgottenMove[] {
  const available = new Set([...pokemon.moveset.map(move => move.moveId), ...getSpareMoves(pokemon)]);
  const everyMove = pokemon.getLevelMoves(1, true, false, true).map(([, moveId]) => moveId);
  return (
    [...new Set(everyMove)]
      // Moves marked with an N do nothing in this engine.
      .filter(moveId => !available.has(moveId) && !allMoves[moveId].name.endsWith(" (N)"))
      .map(moveId => ({ moveId, level: getReminderLevel(pokemon, moveId) }))
      .sort((a, b) => a.level - b.level)
  );
}

/** Teach a move without making the player choose what to forget. It joins the spare moves instead. */
export function addTaughtMove(pokemon: PlayerPokemon, moveId: MoveId): void {
  pokemon.usedTMs ??= [];
  if (!pokemon.usedTMs.includes(moveId)) {
    pokemon.usedTMs.push(moveId);
  }
}

/** Remember that a move became available, so that the player can be pointed to it. */
export function noteNewMove(session: PokelockeSessionData, pokemonId: number, moveId: MoveId): void {
  session.newMoves ??= [];
  if (!session.newMoves.some(note => note.pokemonId === pokemonId && note.moveId === moveId)) {
    session.newMoves.push({ pokemonId, moveId });
  }
}

export function getNewMoves(session: PokelockeSessionData, pokemonId: number): MoveId[] {
  return (session.newMoves ?? []).filter(note => note.pokemonId === pokemonId).map(note => note.moveId);
}

export function clearNewMoves(session: PokelockeSessionData, pokemonId: number): void {
  session.newMoves = (session.newMoves ?? []).filter(note => note.pokemonId !== pokemonId);
}
