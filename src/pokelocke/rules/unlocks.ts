/*
 * SPDX-FileCopyrightText: 2026 Pokelocke contributors
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { defaultStarterSpecies, PLAYER_PARTY_MAX_SIZE } from "#app/constants";
import { speciesStarterCosts } from "#balance/starters";
import { AbilityId } from "#enums/ability-id";
import type { PokemonType } from "#enums/pokemon-type";
import type { SpeciesId } from "#enums/species-id";
import { isLegendary } from "#pokelocke/content/legendaries";
import {
  getAchievementFor,
  LEGEND_LOSS_LIMITS,
  POKELOCKE_ACHIEVEMENTS,
  type PokelockeAchievement,
  THEMED_TEAM_SIZE,
} from "#pokelocke/rules/achievements";
import { PokelockeNodeKind } from "#pokelocke/run/run-node";
import type { PokelockeBattlePlan } from "#pokelocke/run/run-progress";
import type { PokelockeSessionData, PokelockeSystemData } from "#pokelocke/run/run-state";
import { SeededPicker } from "#pokelocke/run/seeded-picker";
import { getPokemonSpecies } from "#utils/pokemon-utils";

/** Catches needed, across every run, for each egg. */
export const CATCHES_PER_EGG = 5;

/** Base stat total from which even a species without a legendary tag has to be earned. */
const LEGENDARY_STAT_TOTAL = 550;

export type PokelockeUnlockEvent =
  | { kind: "achievement"; achievement: PokelockeAchievement }
  | { kind: "egg"; speciesId: SpeciesId }
  | { kind: "hiddenAbility"; speciesId: SpeciesId };

/** Whether a species is a legendary, a mythical, an Ultra Beast or a Paradox Pokemon. */
export function isLegendaryStarter(speciesId: SpeciesId): boolean {
  const species = getPokemonSpecies(speciesId);
  return species.legendary || species.subLegendary || species.mythical || species.baseTotal >= LEGENDARY_STAT_TOTAL;
}

/** Every species that can be a starter at all, in Pokedex order. */
export function getAllStarterSpecies(): SpeciesId[] {
  return Object.keys(speciesStarterCosts).map(id => Number(id) as SpeciesId);
}

/** Species that eggs can still unlock. */
export function getEggPool(system: PokelockeSystemData): SpeciesId[] {
  return getAllStarterSpecies().filter(
    speciesId =>
      !defaultStarterSpecies.includes(speciesId)
      && !system.permanentStarterUnlocks.includes(speciesId)
      && !getAchievementFor(speciesId)
      && !isLegendaryStarter(speciesId),
  );
}

/** Count new catches towards achievements and eggs. Safe to call at any time: each route only counts once. */
export function recordCatches(system: PokelockeSystemData, session: PokelockeSessionData): PokelockeUnlockEvent[] {
  session.progress.countedCatchRouteIds ??= [];
  const { countedCatchRouteIds } = session.progress;
  const events: PokelockeUnlockEvent[] = [];

  for (const { routeNodeId, familyId, caught } of session.routeCatchLedger) {
    if (!caught || countedCatchRouteIds.includes(routeNodeId)) {
      continue;
    }
    countedCatchRouteIds.push(routeNodeId);
    for (const type of getTypes(familyId)) {
      count(system, `caught-type-${type}`);
    }
    if (count(system, "caught-total") % CATCHES_PER_EGG === 0) {
      const speciesId = hatchEgg(system, session);
      if (speciesId !== null) {
        events.push({ kind: "egg", speciesId });
      }
    }
  }
  return [...events, ...claimAchievements(system)];
}

/**
 * Count a cleared stage of the run towards achievements. Call once for each battle that ends a stage.
 * @param team - The Pokemon still in the party
 */
export function recordClearedNode(
  system: PokelockeSystemData,
  session: PokelockeSessionData,
  { node }: PokelockeBattlePlan,
  team: readonly SpeciesId[],
): PokelockeUnlockEvent[] {
  count(system, `clear-${node.id}`);
  if (node.kind === PokelockeNodeKind.VICTORY_ROAD) {
    count(system, "reach-elite-four");
  }
  if (node.kind === PokelockeNodeKind.CHAMPION) {
    recordLegendaryWin(system, session, team);
    return [...unlockHiddenAbility(system, session.caughtFamilies[0]), ...claimAchievements(system)];
  }
  return claimAchievements(system);
}

export function hasHiddenAbility(speciesId: SpeciesId): boolean {
  const { abilityHidden, ability1 } = getPokemonSpecies(speciesId);
  return abilityHidden !== AbilityId.NONE && abilityHidden !== ability1;
}

/** A starter that wins a run can use its hidden ability from then on. */
function unlockHiddenAbility(system: PokelockeSystemData, starter: SpeciesId): PokelockeUnlockEvent[] {
  // Missing in older saves
  system.hiddenAbilityUnlocks ??= [];
  if (!hasHiddenAbility(starter) || system.hiddenAbilityUnlocks.includes(starter)) {
    return [];
  }
  system.hiddenAbilityUnlocks.push(starter);
  return [{ kind: "hiddenAbility", speciesId: starter }];
}

/** Count a win towards the achievements for legendaries, if the player caught one along the way. */
function recordLegendaryWin(
  system: PokelockeSystemData,
  session: PokelockeSessionData,
  team: readonly SpeciesId[],
): void {
  const legendaries = session.routeCatchLedger
    .filter(({ caught, speciesId }) => caught && isLegendary(getPokemonSpecies(speciesId)))
    .map(({ speciesId }) => speciesId);
  if (legendaries.length === 0) {
    return;
  }

  const limits = LEGEND_LOSS_LIMITS.filter(maximum => session.deathBox.length <= maximum);
  const countWithLosses = (counter: string) => {
    count(system, counter);
    for (const limit of limits) {
      count(system, `${counter}-losing-${limit}`);
    }
  };

  count(system, "legend-wins");
  for (const limit of limits) {
    count(system, `legend-losing-${limit}`);
  }
  // The starter's family is recorded before any catch.
  for (const type of getTypes(session.caughtFamilies[0])) {
    countWithLosses(`legend-start-${type}`);
  }
  for (const type of new Set(team.flatMap(getTypes))) {
    const members = team.filter(speciesId => getTypes(speciesId).includes(type));
    if (members.length >= THEMED_TEAM_SIZE) {
      countWithLosses(`legend-team-${type}`);
    }
    if (members.length >= PLAYER_PARTY_MAX_SIZE) {
      count(system, `legend-full-team-${type}`);
    }
    if (members.some(speciesId => legendaries.includes(speciesId))) {
      count(system, `legend-of-type-${type}`);
    }
  }
}

function getTypes(speciesId: SpeciesId): PokemonType[] {
  const { type1, type2 } = getPokemonSpecies(speciesId);
  return type2 === null || type2 === type1 ? [type1] : [type1, type2];
}

function claimAchievements(system: PokelockeSystemData): PokelockeUnlockEvent[] {
  const earned = POKELOCKE_ACHIEVEMENTS.filter(
    ({ speciesId, counter, goal }) =>
      !system.permanentStarterUnlocks.includes(speciesId) && getProgress(system, counter) >= goal,
  );
  system.permanentStarterUnlocks.push(...earned.map(({ speciesId }) => speciesId));
  return earned.map(achievement => ({ kind: "achievement", achievement }));
}

/** The hatchling depends only on the run and the egg, so reloading cannot change it. */
function hatchEgg(system: PokelockeSystemData, session: PokelockeSessionData): SpeciesId | null {
  const pool = getEggPool(system);
  if (pool.length === 0) {
    return null;
  }
  const picker = new SeededPicker(`${session.runId}-egg-${getProgress(system, "caught-total")}`);
  const speciesId = picker.pick(pool);
  system.permanentStarterUnlocks.push(speciesId);
  count(system, "eggs-hatched");
  return speciesId;
}

export function getProgress(system: PokelockeSystemData, counter: string): number {
  return system.achievementProgress[counter] ?? 0;
}

function count(system: PokelockeSystemData, counter: string): number {
  const total = getProgress(system, counter) + 1;
  system.achievementProgress[counter] = total;
  return total;
}
