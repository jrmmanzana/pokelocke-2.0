/*
 * SPDX-FileCopyrightText: 2026 Pokelocke contributors
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { allSpecies } from "#data/data-lists";
import type { PokemonSpecies } from "#data/pokemon-species";
import { PokelockeNodeKind } from "#pokelocke/run/run-node";
import { isWildStep, type PokelockeBattlePlan } from "#pokelocke/run/run-progress";
import type { PokelockeSessionData } from "#pokelocke/run/run-state";
import { SeededPicker } from "#pokelocke/run/seeded-picker";

/** Chance, in percent, that the wild Pokemon of a late route is a legendary. */
export const ROAMING_CHANCE = 10;
/** Roaming legendaries appear on routes this deep into the run: after gym 5. */
const FIRST_ROAMING_ROUTE = 11;

/** Leaves out the unfinished ones, such as Cosmog and Type: Null. */
const MIN_TOTAL = 570;
/** The strongest legendaries only wait behind the evil team. */
const MAX_TOTAL = 680;
const MAX_ROAMING_TOTAL = 600;

export function isLegendary({ legendary, subLegendary, mythical }: PokemonSpecies): boolean {
  return legendary || subLegendary || mythical;
}

/**
 * The legendary waiting in a wild battle, if there is one.
 * It depends on the run's seed and on what the player owns, so reloading cannot change it.
 */
export function getLegendaryEncounter(
  session: PokelockeSessionData,
  battle: PokelockeBattlePlan,
): PokemonSpecies | null {
  if (!isWildStep(battle)) {
    return null;
  }
  const { node, step } = battle;
  const picker = new SeededPicker(`${session.runSeed}-${step.id}-legendary`);
  const isGuaranteed = node.kind === PokelockeNodeKind.LEGENDARY;
  if (!isGuaranteed) {
    const routeNumber = node.kind === PokelockeNodeKind.ROUTE ? Number(node.id.split("-")[1]) : 0;
    if (routeNumber < FIRST_ROAMING_ROUTE || picker.nextInt(100) >= ROAMING_CHANCE) {
      return null;
    }
  }
  const maxTotal = isGuaranteed ? MAX_TOTAL : MAX_ROAMING_TOTAL;
  const pool = allSpecies.filter(
    species =>
      (species.legendary || species.subLegendary)
      && !species.mythical
      && species.baseTotal >= MIN_TOTAL
      && species.baseTotal <= maxTotal
      && !session.caughtFamilies.includes(species.getRootSpeciesId(true)),
  );
  return picker.pick(pool);
}
