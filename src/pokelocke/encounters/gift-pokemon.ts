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
import { getFinalForm } from "#pokelocke/content/species-pools";
import { hasCoopRoom } from "#pokelocke/coop/owners";
import { getAllStarterSpecies, isLegendaryStarter } from "#pokelocke/rules/unlocks";
import { hasPartyRoom } from "#pokelocke/run/living-box";
import type { PokelockeSessionData } from "#pokelocke/run/run-state";
import type { SeededPicker } from "#pokelocke/run/seeded-picker";
import { PokemonData } from "#system/pokemon-data";
import { getPokemonSpecies } from "#utils/pokemon-utils";

const MAX_MOVES = 4;
const GIFTS = 3;

/** A species this far from the average, in base stat total, is clearly weak or strong. */
const TOTAL_SPREAD = 45;
const MAX_STRENGTH = 1.6;
/** How much a first Pokemon matters for what the professor has left. Strong ones go much further from the average. */
const LEAN_IF_WEAK = 0.8;
const LEAN_IF_STRONG = 0.35;
const MAX_LEAN = 1.2;
const ROLLS = 1_000_000;
let averageTotal: number | undefined;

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

/**
 * How far a species, fully evolved, is from an ordinary one that nobody would call legendary.
 * @returns 0 for an average one, about -1 for a weak and 1 for a strong one
 */
export function rateStrength(speciesId: SpeciesId): number {
  averageTotal ??= getAverage(getGiftPool([]).map(id => getFinalForm(id).baseTotal));
  return (getFinalForm(speciesId).baseTotal - averageTotal) / TOTAL_SPREAD;
}

/**
 * Three Pokemon to choose one from, at random. The weaker the player's first Pokemon is once it has evolved,
 * the likelier are strong ones, and the other way around. Nobody is ever out of the question.
 * @param level - They all have an attack by this level
 */
export function draftGiftPokemon(
  picker: SeededPicker,
  owned: readonly SpeciesId[],
  starter: SpeciesId,
  level: number,
): SpeciesId[] {
  const strength = rateStrength(starter);
  const lean = Math.max(-strength * (strength < 0 ? LEAN_IF_WEAK : LEAN_IF_STRONG), -MAX_LEAN);
  const pool = getGiftPool(owned)
    .filter(speciesId => getAttackTypes(speciesId, level).length > 0)
    .map(speciesId => ({ speciesId, weight: Math.exp(lean * clampStrength(speciesId)) }));
  const gifts: SpeciesId[] = [];
  while (gifts.length < GIFTS && pool.length > 0) {
    const total = pool.reduce((sum, { weight }) => sum + weight, 0);
    let roll = (picker.nextInt(ROLLS) / ROLLS) * total;
    const index = pool.findIndex(({ weight }) => (roll -= weight) < 0);
    gifts.push(pool.splice(index, 1)[0].speciesId);
  }
  return gifts;
}

/** The weakest and the strongest count no more than others like them, so that the same few do not keep coming up. */
function clampStrength(speciesId: SpeciesId): number {
  return Math.min(Math.max(rateStrength(speciesId), -MAX_STRENGTH), MAX_STRENGTH);
}

function getAverage(values: readonly number[]): number {
  return values.reduce((sum, value) => sum + value, 0) / values.length;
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
