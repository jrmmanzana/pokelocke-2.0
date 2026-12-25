/*
 * SPDX-FileCopyrightText: 2026 Pokelocke contributors
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { defaultStarterSpecies, PLAYER_PARTY_MAX_SIZE } from "#app/constants";
import { pokemonPrevolutions } from "#balance/pokemon-evolutions";
import { speciesStarterCosts } from "#balance/starters";
import { AbilityId } from "#enums/ability-id";
import type { PokemonType } from "#enums/pokemon-type";
import type { SpeciesId } from "#enums/species-id";
import { isLegendary } from "#pokelocke/content/legendaries";
import {
  LEGEND_LOSS_LIMITS,
  POKELOCKE_ACHIEVEMENTS,
  type PokelockeAchievement,
  THEMED_TEAM_SIZE,
} from "#pokelocke/rules/achievements";
import { PokelockeNodeKind } from "#pokelocke/run/run-node";
import type { PokelockeBattlePlan } from "#pokelocke/run/run-progress";
import type { PokelockeSessionData, PokelockeSystemData } from "#pokelocke/run/run-state";
import { getPokemonSpecies } from "#utils/pokemon-utils";

/** Base stat total from which even a species without a legendary tag has to be earned. */
const LEGENDARY_STAT_TOTAL = 550;

export type PokelockeUnlockEvent =
  | { kind: "achievement"; achievement: PokelockeAchievement }
  | { kind: "caught"; speciesIds: SpeciesId[] }
  | { kind: "shiny"; speciesIds: SpeciesId[] }
  | { kind: "hiddenAbility"; speciesId: SpeciesId };

/** The part of a run that unlocks depend on. */
export interface RunResult {
  /** The first one is the starter's. */
  caughtFamilies: readonly SpeciesId[];
  routeCatchLedger: readonly { speciesId: SpeciesId; caught: boolean }[];
  deathBox: { readonly length: number };
}

/** Whether a species is a legendary, a mythical, an Ultra Beast or a Paradox Pokemon. */
export function isLegendaryStarter(speciesId: SpeciesId): boolean {
  const species = getPokemonSpecies(speciesId);
  return species.legendary || species.subLegendary || species.mythical || species.baseTotal >= LEGENDARY_STAT_TOTAL;
}

/** Every species that can be a starter at all, in Pokedex order. */
export function getAllStarterSpecies(): SpeciesId[] {
  return Object.keys(speciesStarterCosts).map(id => Number(id) as SpeciesId);
}

/**
 * The starters that a Pokemon stands for: itself and everybody that it evolved from, as far as they are in the
 * starter list. For most that is just the first stage, but a Raichu brings both Pichu and Pikachu.
 */
export function getStartersOf(speciesId: SpeciesId): SpeciesId[] {
  const line: SpeciesId[] = [];
  const prevolutions = pokemonPrevolutions as Partial<Record<SpeciesId, SpeciesId>>;
  for (let id: SpeciesId | undefined = speciesId; id !== undefined; id = prevolutions[id]) {
    line.push(id);
  }
  return line.filter(id => Object.hasOwn(speciesStarterCosts, id));
}

/** Everything that was ever caught, as starters. */
export function getCaughtStarters(system: PokelockeSystemData): readonly SpeciesId[] {
  return system.caughtStarters ?? system.previousRunCaughtFamilies.flatMap(getStartersOf);
}

/**
 * Saves from before a catch was all that it takes do not have a list of them, but the Pokedex remembers.
 * @param dexData - The Pokedex, which counts the catches of every species
 */
export function importCaughtStarters(
  system: PokelockeSystemData,
  dexData: Readonly<Record<number, { caughtCount: number }>>,
): void {
  if (system.caughtStarters) {
    return;
  }
  const caught = Object.keys(dexData)
    .map(id => Number(id) as SpeciesId)
    .filter(speciesId => dexData[speciesId].caughtCount > 0);
  system.caughtStarters = [...new Set([...getCaughtStarters(system), ...caught.flatMap(getStartersOf)])];
}

/** Everything caught can be a starter from then on. Safe to call at any time, because it only reports what is new. */
export function recordCatches(system: PokelockeSystemData, session: RunResult): PokelockeUnlockEvent[] {
  const known = getCaughtStarters(system);
  const caught = session.routeCatchLedger
    .filter(entry => entry.caught)
    .flatMap(entry => getStartersOf(entry.speciesId));
  const added = [...new Set(caught)].filter(speciesId => !known.includes(speciesId));
  system.caughtStarters = [...known, ...added];
  const speciesIds = added.filter(
    speciesId => !defaultStarterSpecies.includes(speciesId) && !system.permanentStarterUnlocks.includes(speciesId),
  );
  return speciesIds.length > 0 ? [{ kind: "caught", speciesIds }] : [];
}

/**
 * Record what a cleared stage of the run brings. Call once for each battle that ends a stage.
 * @param team - The Pokemon still in the party
 */
export function recordClearedNode(
  system: PokelockeSystemData,
  session: PokelockeSessionData,
  { node }: PokelockeBattlePlan,
  team: readonly SpeciesId[],
): PokelockeUnlockEvent[] {
  return node.kind === PokelockeNodeKind.CHAMPION ? recordWin(system, session, team) : [];
}

/** Record what beating the Champion brings. Call once for each run. */
export function recordWin(
  system: PokelockeSystemData,
  session: RunResult,
  team: readonly SpeciesId[],
): PokelockeUnlockEvent[] {
  recordLegendaryWin(system, session, team);
  return [
    ...unlockShinies(system, team),
    ...unlockHiddenAbility(system, session.caughtFamilies[0]),
    ...claimAchievements(system),
  ];
}

/** Whether a species, or anybody that it is related to by evolution, was on a team that beat the Champion. */
export function hasWon(system: PokelockeSystemData, speciesId: SpeciesId): boolean {
  return !!system.winners?.includes(getFirstStage(speciesId));
}

/** Everybody on a team that beats the Champion can be shiny from then on, along with the rest of its evolution line. */
function unlockShinies(system: PokelockeSystemData, team: readonly SpeciesId[]): PokelockeUnlockEvent[] {
  const added = [...new Set(team.map(getFirstStage))].filter(speciesId => !hasWon(system, speciesId));
  system.winners = [...(system.winners ?? []), ...added];
  return added.length > 0 ? [{ kind: "shiny", speciesIds: added }] : [];
}

/** Step back to the first stage of an evolution line. */
export function getFirstStage(speciesId: SpeciesId): SpeciesId {
  let current = speciesId;
  const prevolutions = pokemonPrevolutions as Record<number, SpeciesId>;
  while (Object.hasOwn(prevolutions, current)) {
    current = prevolutions[current];
  }
  return current;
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
function recordLegendaryWin(system: PokelockeSystemData, session: RunResult, team: readonly SpeciesId[]): void {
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

export function getProgress(system: PokelockeSystemData, counter: string): number {
  return system.achievementProgress[counter] ?? 0;
}

function count(system: PokelockeSystemData, counter: string): number {
  const total = getProgress(system, counter) + 1;
  system.achievementProgress[counter] = total;
  return total;
}
