/*
 * SPDX-FileCopyrightText: 2026 Pokelocke contributors
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import type { MoveId } from "#enums/move-id";
import type { PlayerPokemon } from "#field/pokemon";
import type { PokelockeSessionData } from "#pokelocke/run/run-state";

/** Moves that a Pokemon can swap in for free: its level-up moves so far and any TM it was taught. */
export function getSpareMoves(pokemon: PlayerPokemon): MoveId[] {
  const known = new Set(pokemon.moveset.map(move => move.moveId));
  const levelMoves = pokemon.getLevelMoves(1, true).map(([, moveId]) => moveId);
  return [...new Set([...levelMoves.reverse(), ...(pokemon.usedTMs ?? [])])].filter(moveId => !known.has(moveId));
}

/** Moves that only the move reminder can bring back. */
export function getForgottenMoves(pokemon: PlayerPokemon): MoveId[] {
  const available = new Set([...pokemon.moveset.map(move => move.moveId), ...getSpareMoves(pokemon)]);
  const everyMove = pokemon.getLevelMoves(1, true, false, true).map(([, moveId]) => moveId);
  return [...new Set(everyMove)].filter(moveId => !available.has(moveId));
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
