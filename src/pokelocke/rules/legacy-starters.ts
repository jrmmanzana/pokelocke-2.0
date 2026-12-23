/*
 * SPDX-FileCopyrightText: 2026 Pokelocke contributors
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { defaultStarterSpecies } from "#app/constants";
import { pokemonPrevolutions } from "#balance/pokemon-evolutions";
import { speciesStarterCosts } from "#balance/starters";
import type { SpeciesId } from "#enums/species-id";
import { isLegendary } from "#pokelocke/content/legendaries";
import { getAchievementFor } from "#pokelocke/rules/achievements";
import { CATCHES_PER_EGG, getAllStarterSpecies, getProgress } from "#pokelocke/rules/unlocks";
import type { PokelockeSessionData, PokelockeSystemData } from "#pokelocke/run/run-state";
import { getPokemonSpecies } from "#utils/pokemon-utils";

export type StarterSource = "base" | "legacy" | "unlocked" | "locked";

export interface PokelockeStarterOption {
  speciesId: SpeciesId;
  source: StarterSource;
  /** Where it comes from, or what it takes to unlock it. */
  note: string;
  /** Whether it was caught in the last run, which gives it perfect IVs and a nature that the player picks. */
  isCarriedOver: boolean;
}

/** Step back to the form of a species that is legal as a starter. */
export function getStarterForm(speciesId: SpeciesId): SpeciesId {
  let current = speciesId;
  const prevolutions = pokemonPrevolutions as Record<number, SpeciesId>;
  while (Object.hasOwn(prevolutions, current)) {
    current = prevolutions[current];
  }
  return current;
}

/** Every species in the starter list, including those that are still locked. */
export function getStarterOptions(system: PokelockeSystemData): PokelockeStarterOption[] {
  return getAllStarterSpecies().map(speciesId => ({
    ...describeStarter(system, speciesId),
    isCarriedOver: isCarriedOver(system, speciesId),
  }));
}

/** Whether a starter was caught in the last run, in any form. Legendaries never carry over. */
export function isCarriedOver(system: PokelockeSystemData, speciesId: SpeciesId): boolean {
  return (
    !isLegendary(getPokemonSpecies(speciesId))
    && system.previousRunCaughtFamilies.some(family => getStarterForm(family) === speciesId)
  );
}

function describeStarter(
  system: PokelockeSystemData,
  speciesId: SpeciesId,
): Omit<PokelockeStarterOption, "isCarriedOver"> {
  if (defaultStarterSpecies.includes(speciesId)) {
    return { speciesId, source: "base", note: "Always available" };
  }
  const achievement = getAchievementFor(speciesId);
  if (system.permanentStarterUnlocks.includes(speciesId)) {
    return { speciesId, source: "unlocked", note: achievement?.description ?? "Hatched from an egg" };
  }
  if (system.previousRunLegacyStarterOptions.includes(speciesId)) {
    return { speciesId, source: "legacy", note: "Caught in your last run. Available until your next run ends" };
  }
  if (achievement) {
    const progress = achievement.goal > 1 ? ` (${getProgress(system, achievement.counter)}/${achievement.goal})` : "";
    return { speciesId, source: "locked", note: `${achievement.description}${progress}` };
  }
  return { speciesId, source: "locked", note: `Hatches from an egg: one for every ${CATCHES_PER_EGG} catches` };
}

/** Record which Pokemon a finished run offers to the next one. */
export function recordFinishedRun(system: PokelockeSystemData, session: PokelockeSessionData): void {
  const families = session.routeCatchLedger.filter(entry => entry.caught).map(entry => entry.familyId);

  // Replacing the lists is what makes older catches expire.
  system.previousRunCaughtFamilies = [...families];
  system.previousRunLegacyStarterOptions = [...new Set(families.map(getStarterForm))].filter(
    speciesId =>
      Object.hasOwn(speciesStarterCosts, speciesId) // These are on offer anyway
      && !defaultStarterSpecies.includes(speciesId) // A legendary starter has to be earned with its achievement
      && !isLegendary(getPokemonSpecies(speciesId))
      && !system.permanentStarterUnlocks.includes(speciesId),
  );
}
