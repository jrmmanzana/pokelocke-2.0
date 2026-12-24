/*
 * SPDX-FileCopyrightText: 2026 Pokelocke contributors
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { EVOLVE_MOVE } from "#app/constants";
import { globalScene } from "#app/global-scene";
import { pokemonPrevolutions } from "#balance/pokemon-evolutions";
import { NON_LEGEND_PARADOX_POKEMON, NON_LEGEND_ULTRA_BEASTS } from "#balance/special-species-groups";
import { allMoves } from "#data/data-lists";
import { getTypeDamageMultiplier } from "#data/type";
import type { PokemonType } from "#enums/pokemon-type";
import type { SpeciesId } from "#enums/species-id";
import type { PlayerPokemon } from "#field/pokemon";
import { PokemonMove } from "#moves/pokemon-move";
import { hasCoopRoom } from "#pokelocke/coop/owners";
import { getAllStarterSpecies, isLegendaryStarter } from "#pokelocke/rules/unlocks";
import { hasPartyRoom } from "#pokelocke/run/living-box";
import type { PokelockeSessionData } from "#pokelocke/run/run-state";
import type { SeededPicker } from "#pokelocke/run/seeded-picker";
import { PokemonData } from "#system/pokemon-data";
import { getPokemonSpecies } from "#utils/pokemon-utils";

const MAX_MOVES = 4;
const GIFTS = 3;

/** Every species in its first form that somebody could give away: nothing legendary, no Ultra Beasts, no Paradox Pokemon. */
export function getGiftPool(owned: readonly SpeciesId[]): SpeciesId[] {
  return getAllStarterSpecies().filter(
    speciesId =>
      !Object.hasOwn(pokemonPrevolutions, speciesId)
      && !isLegendaryStarter(speciesId)
      && !NON_LEGEND_PARADOX_POKEMON.includes(speciesId)
      && !NON_LEGEND_ULTRA_BEASTS.includes(speciesId)
      && !owned.includes(speciesId),
  );
}

/** The types of the damaging moves that a species has learned by a level. */
export function getAttackTypes(speciesId: SpeciesId, level: number): PokemonType[] {
  // Evolved species list many moves at level 1 that they only get from the move reminder.
  const firstLevel = Object.hasOwn(pokemonPrevolutions, speciesId) ? 2 : 1;
  return getPokemonSpecies(speciesId)
    .getLevelMoves()
    .filter(([learned]) => learned === EVOLVE_MOVE || (learned >= firstLevel && learned <= level))
    .map(([, moveId]) => allMoves[moveId])
    .filter(({ power, name }) => power > 0 && !name.endsWith(" (N)"))
    .map(({ type }) => type);
}

/** Whether a species has an attack of its own type by a level that is super effective against another type. */
export function isCounter(speciesId: SpeciesId, target: PokemonType, level: number): boolean {
  const species = getPokemonSpecies(speciesId);
  return getAttackTypes(speciesId, level).some(
    type => species.isOfType(type) && getTypeDamageMultiplier(type, target) > 1,
  );
}

/**
 * Three Pokemon to choose one from. One of them can do something about the next gym, but nobody says which.
 * @param target - The type of the gym
 * @param level - The level cap of the gym
 * @param evolve - Turns a species into what it is by now
 */
export function pickGiftPokemon(
  picker: SeededPicker,
  owned: readonly SpeciesId[],
  target: PokemonType,
  level: number,
  evolve: (speciesId: SpeciesId) => SpeciesId = speciesId => speciesId,
): SpeciesId[] {
  // Nobody gives away a Pokemon that cannot attack.
  const pool = picker
    .pickUnique(getGiftPool(owned), Number.POSITIVE_INFINITY)
    .map(evolve)
    .filter(speciesId => getAttackTypes(speciesId, level).length > 0);
  const gifts = pool.filter(speciesId => isCounter(speciesId, target, level)).slice(0, 1);
  for (const speciesId of pool) {
    const { type1 } = getPokemonSpecies(speciesId);
    if (gifts.length < GIFTS && gifts.every(other => getPokemonSpecies(other).type1 !== type1)) {
      gifts.push(speciesId);
    }
  }
  return picker.pickUnique(gifts, gifts.length);
}

/** What a species has become by a level, if nobody stops it from evolving. */
export function evolveTo(speciesId: SpeciesId, level: number): SpeciesId {
  let evolved = speciesId;
  globalScene.executeWithSeedOffset(() => {
    evolved = getPokemonSpecies(speciesId).getTrainerSpeciesForLevel(level, true);
  }, speciesId);
  return evolved;
}

/** The level of the strongest Pokemon in the party. */
export function getTeamLevel(): number {
  return Math.max(...globalScene.getPlayerParty().map(({ level }) => level), globalScene.gameMode.getStartingLevel());
}

/**
 * Add a new Pokemon to the team, or to the box if the party is full.
 * @param forPartner - Whether it belongs to the friend in a run for two
 */
export async function joinTeam(
  session: PokelockeSessionData,
  speciesId: SpeciesId,
  level = getTeamLevel(),
  forPartner = false,
): Promise<{ pokemon: PlayerPokemon; name: string; isInBox: boolean }> {
  const party = globalScene.getPlayerParty();
  const species = getPokemonSpecies(speciesId);
  const pokemon = globalScene.addPlayerPokemon(species, level, 0);
  pokemon.setVisible(false);
  // Player Pokemon are created without moves
  const moves = new Set(pokemon.getLevelMoves(1, true).map(([, moveId]) => moveId));
  pokemon.moveset = [...moves].slice(-MAX_MOVES).map(moveId => new PokemonMove(moveId));
  const family = species.getRootSpeciesId(true);
  if (!session.caughtFamilies.includes(family)) {
    session.caughtFamilies.push(family);
  }
  const name = pokemon.getNameToRender();
  if (forPartner) {
    session.coop?.partnerIds.push(pokemon.id);
  }
  if (session.coop ? !hasCoopRoom(session, forPartner) : !hasPartyRoom(session)) {
    session.livingBox.push(new PokemonData(pokemon));
    pokemon.destroy();
    return { pokemon, name, isInBox: true };
  }
  await pokemon.loadAssets();
  party.push(pokemon);
  return { pokemon, name, isInBox: false };
}
