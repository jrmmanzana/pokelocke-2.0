/*
 * SPDX-FileCopyrightText: 2026 Pokelocke contributors
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { defaultStarterSpecies } from "#app/constants";
import { allMoves } from "#data/data-lists";
import { AbilityId } from "#enums/ability-id";
import { MoveCategory } from "#enums/move-category";
import { MoveId } from "#enums/move-id";
import type { SpeciesId } from "#enums/species-id";
import type { PlayerPokemon } from "#field/pokemon";
import { rollItem } from "#pokelocke/content/item-odds";
import { getPokelockeItemDefinition } from "#pokelocke/items/item-catalog";
import { getUsualMoveLevel } from "#pokelocke/rules/move-levels";
import { getSpareMoves } from "#pokelocke/rules/move-pool";
import type { PokelockeSessionData } from "#pokelocke/run/run-state";
import type { SeededPicker } from "#pokelocke/run/seeded-picker";
import { getHeldItemStock } from "#pokelocke/town/shop-inventory";

/** Grass, Fire and Water, in the order of the list of starters. */
const STARTER_TYPES = 3;
const VETERAN_ITEMS = 3;
const PEDDLER_ITEMS = 5;
/** Peddlers charge this share of the usual price. */
const PEDDLER_DISCOUNT = 0.6;
const TUTOR_MOVES = 5;
/** Tutors teach moves that a Pokemon would normally learn up to this many levels later. */
const TUTOR_HEAD_START = 6;

/** A sum that feels like a lot at that point of the run. */
export function getRichGift(badges: number): number {
  return badges < 2 ? 3000 : badges < 5 ? 5000 : 8000;
}

/** One starter of each type that the player does not have yet. */
export function pickGiftStarters(picker: SeededPicker, owned: readonly SpeciesId[]): SpeciesId[] {
  return Array.from({ length: STARTER_TYPES }, (_, type) =>
    defaultStarterSpecies.filter((speciesId, index) => index % STARTER_TYPES === type && !owned.includes(speciesId)),
  ).flatMap(pool => picker.pickUnique(pool, 1));
}

function pickNewItems(picker: SeededPicker, session: PokelockeSessionData, count: number): string[] {
  const taken = new Set([...session.bag, ...session.heldItemSlots].map(({ itemId }) => itemId));
  const items: string[] = [];
  while (items.length < count) {
    const itemId = rollItem(
      picker,
      getHeldItemStock(true).filter(candidate => !taken.has(candidate)),
      "boss",
      session.badges,
    );
    if (!itemId) {
      break;
    }
    items.push(itemId);
    taken.add(itemId);
  }
  return items;
}

/** Held items to choose one from, as good as those of a boss. */
export function pickVeteranItems(picker: SeededPicker, session: PokelockeSessionData): string[] {
  return pickNewItems(picker, session, VETERAN_ITEMS);
}

export function pickPeddlerItems(
  picker: SeededPicker,
  session: PokelockeSessionData,
): { itemId: string; price: number }[] {
  return pickNewItems(picker, session, PEDDLER_ITEMS).map(itemId => ({
    itemId,
    price: Math.round((getPokelockeItemDefinition(itemId)!.price * PEDDLER_DISCOUNT) / 50) * 50,
  }));
}

/** Strong on paper, but with a catch that makes them a poor gift. */
const AWKWARD_MOVES: readonly MoveId[] = [
  MoveId.HYPER_BEAM,
  MoveId.GIGA_IMPACT,
  MoveId.BLAST_BURN,
  MoveId.HYDRO_CANNON,
  MoveId.FRENZY_PLANT,
  MoveId.DREAM_EATER,
  MoveId.FOCUS_PUNCH,
  MoveId.LAST_RESORT,
  MoveId.SOLAR_BEAM,
  MoveId.SOLAR_BLADE,
  MoveId.METEOR_BEAM,
  MoveId.SKY_ATTACK,
  MoveId.EXPLOSION,
  MoveId.SELF_DESTRUCT,
  MoveId.MISTY_EXPLOSION,
  MoveId.STEEL_BEAM,
  MoveId.SYNCHRONOISE,
  MoveId.SNORE,
  MoveId.BELCH,
];

/** How much a move adds to what a Pokemon can do already. */
function rateMove(pokemon: PlayerPokemon, moveId: MoveId): number {
  const { type, power, accuracy, category } = allMoves[moveId];
  if (category === MoveCategory.STATUS) {
    return 45;
  }
  const { type1, type2, baseStats } = pokemon.species;
  const [, attack, , specialAttack] = baseStats;
  const strength = category === MoveCategory.PHYSICAL ? attack : specialAttack;
  const isNewType = !pokemon.moveset.some(move => move.getMove().power > 0 && move.getMove().type === type);
  return (
    (((Math.max(power, 0) * (accuracy > 0 ? accuracy : 100)) / 100) * strength) / Math.max(attack, specialAttack)
    + (type === type1 || type === type2 ? 25 : 0)
    + (isNewType ? 20 : 0)
    - (AWKWARD_MOVES.includes(moveId) ? 100 : 0)
  );
}

/** The best moves that a tutor can teach a Pokemon of this level, best first. */
export function getTutorMoves(pokemon: PlayerPokemon): MoveId[] {
  const known = new Set([...pokemon.moveset.map(move => move.moveId), ...getSpareMoves(pokemon)]);
  return [...new Set(pokemon.compatibleTms)]
    .filter(
      moveId =>
        !known.has(moveId)
        && !allMoves[moveId].name.endsWith(" (N)")
        && getUsualMoveLevel(moveId) <= pokemon.level + TUTOR_HEAD_START,
    )
    .sort((a, b) => rateMove(pokemon, b) - rateMove(pokemon, a) || a - b)
    .slice(0, TUTOR_MOVES);
}

/** Every ability that a Pokemon could have instead of its own, by the index that the engine uses. */
export function getOtherAbilities(pokemon: PlayerPokemon): { index: number; abilityId: AbilityId }[] {
  const { ability1, ability2, abilityHidden } = pokemon.getSpeciesForm();
  const abilities = [ability1, ability2, abilityHidden].map((abilityId, index) => ({ index, abilityId }));
  const current = pokemon.getAbility().id;
  return abilities.filter(
    ({ abilityId, index }) =>
      abilityId !== AbilityId.NONE
      && abilityId !== current
      && abilities.findIndex(other => other.abilityId === abilityId) === index,
  );
}
