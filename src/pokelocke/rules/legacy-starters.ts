/*
 * SPDX-FileCopyrightText: 2026 Pokelocke contributors
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { defaultStarterSpecies } from "#app/constants";
import { pokemonPrevolutions } from "#balance/pokemon-evolutions";
import { speciesStarterCosts } from "#balance/starters";
import { PokemonType } from "#enums/pokemon-type";
import { SpeciesId } from "#enums/species-id";
import type { PokelockeSessionData, PokelockeSystemData } from "#pokelocke/run/run-state";
import { didClearNode } from "#pokelocke/town/town-upgrades";
import { getPokemonSpecies } from "#utils/pokemon-utils";

export type StarterSource = "base" | "legacy" | "unlocked";

export interface PokelockeStarterOption {
  speciesId: SpeciesId;
  source: StarterSource;
}

interface StarterUnlock {
  speciesId: SpeciesId;
  description: string;
  /** Type whose families count towards the unlock, and how many are needed across all runs. */
  catchType?: PokemonType;
  catchCount?: number;
  /** Node that must be cleared in a single run. */
  clearNode?: string;
  /** Node that must be reached in a single run. */
  reachNode?: string;
}

export const STARTER_UNLOCKS: readonly StarterUnlock[] = [
  { speciesId: SpeciesId.POLIWAG, description: "Catch 3 Water families", catchType: PokemonType.WATER, catchCount: 3 },
  { speciesId: SpeciesId.ARON, description: "Catch 3 Steel families", catchType: PokemonType.STEEL, catchCount: 3 },
  { speciesId: SpeciesId.RIOLU, description: "Beat gym 3", clearNode: "gym-3" },
  { speciesId: SpeciesId.LARVITAR, description: "Beat the evil team", clearNode: "evil-team" },
  { speciesId: SpeciesId.DRATINI, description: "Reach the Elite Four", reachNode: "elite-four" },
  { speciesId: SpeciesId.BELDUM, description: "Win a run", clearNode: "champion" },
];

/** Step back to the form of a species that is legal as a starter. */
export function getStarterForm(speciesId: SpeciesId): SpeciesId {
  let current = speciesId;
  const prevolutions = pokemonPrevolutions as Record<number, SpeciesId>;
  while (Object.hasOwn(prevolutions, current)) {
    current = prevolutions[current];
  }
  return current;
}

export function getStarterOptions(system: PokelockeSystemData): PokelockeStarterOption[] {
  const options: PokelockeStarterOption[] = [];
  const add = (speciesIds: readonly SpeciesId[], source: StarterSource) => {
    for (const speciesId of speciesIds) {
      if (!options.some(option => option.speciesId === speciesId)) {
        options.push({ speciesId, source });
      }
    }
  };

  // Carried-over Pokemon come first since they are only on offer for this run.
  add(system.previousRunLegacyStarterOptions, "legacy");
  add(system.permanentStarterUnlocks, "unlocked");
  add(defaultStarterSpecies, "base");
  return options;
}

/**
 * Record what a finished run leaves behind for the next one.
 * @returns Starters that were permanently unlocked by this run
 */
export function recordFinishedRun(system: PokelockeSystemData, session: PokelockeSessionData): SpeciesId[] {
  const families = session.routeCatchLedger.filter(entry => entry.caught).map(entry => entry.familyId);

  // Replacing the lists is what makes older carry-overs expire.
  system.previousRunCaughtFamilies = [...families];
  system.previousRunLegacyStarterOptions = [...new Set(families.map(getStarterForm))].filter(speciesId =>
    Object.hasOwn(speciesStarterCosts, speciesId),
  );

  const unlocked: SpeciesId[] = [];
  for (const unlock of STARTER_UNLOCKS) {
    if (unlock.catchType !== undefined) {
      const key = `caught-type-${unlock.catchType}`;
      const caught = families.filter(id => getPokemonSpecies(id).isOfType(unlock.catchType!)).length;
      system.achievementProgress[key] = (system.achievementProgress[key] ?? 0) + caught;
    }
    if (!system.permanentStarterUnlocks.includes(unlock.speciesId) && isUnlockEarned(unlock, system, session)) {
      system.permanentStarterUnlocks.push(unlock.speciesId);
      unlocked.push(unlock.speciesId);
    }
  }
  return unlocked;
}

function isUnlockEarned(unlock: StarterUnlock, system: PokelockeSystemData, session: PokelockeSessionData): boolean {
  if (unlock.catchType !== undefined) {
    return system.achievementProgress[`caught-type-${unlock.catchType}`] >= (unlock.catchCount ?? 1);
  }
  if (unlock.clearNode) {
    return didClearNode(session, unlock.clearNode);
  }
  return session.currentNodeId === unlock.reachNode || (!!unlock.reachNode && didClearNode(session, unlock.reachNode));
}
