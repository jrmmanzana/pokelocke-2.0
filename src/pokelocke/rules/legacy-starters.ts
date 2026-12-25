/*
 * SPDX-FileCopyrightText: 2026 Pokelocke contributors
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { defaultStarterSpecies } from "#app/constants";
import type { SpeciesId } from "#enums/species-id";
import { isLegendary } from "#pokelocke/content/legendaries";
import { getAchievementFor } from "#pokelocke/rules/achievements";
import {
  getAllStarterSpecies,
  getCaughtStarters,
  getFirstStage,
  getProgress,
  getStartersOf,
  hasWon,
} from "#pokelocke/rules/unlocks";
import type { PokelockeLastRun, PokelockeSessionData, PokelockeSystemData } from "#pokelocke/run/run-state";
import { getPokemonSpecies } from "#utils/pokemon-utils";

export type StarterSource = "base" | "caught" | "earned" | "locked";

export interface PokelockeStarterOption {
  speciesId: SpeciesId;
  source: StarterSource;
  /** Where it comes from, or what it takes to start with it. */
  note: string;
  /** Whether it was caught in the last run, which gives it perfect IVs and a nature that the player picks. */
  isCarriedOver: boolean;
  /** Whether it was on a team that beat the Champion, so that it can be shiny. */
  hasWon: boolean;
}

/** Every species in the starter list, including those that are still locked. */
export function getStarterOptions(system: PokelockeSystemData): PokelockeStarterOption[] {
  return getAllStarterSpecies().map(speciesId => ({
    ...describeStarter(system, speciesId),
    isCarriedOver: isCarriedOver(system, speciesId),
    hasWon: hasWon(system, speciesId),
  }));
}

/** Whether a starter was caught in the last run, in any form. Legendaries never carry over. */
export function isCarriedOver(system: PokelockeSystemData, speciesId: SpeciesId): boolean {
  return (
    !isLegendary(getPokemonSpecies(speciesId))
    && system.previousRunCaughtFamilies.some(family => getStartersOf(family).includes(speciesId))
  );
}

function describeStarter(
  system: PokelockeSystemData,
  speciesId: SpeciesId,
): Pick<PokelockeStarterOption, "speciesId" | "source" | "note"> {
  if (defaultStarterSpecies.includes(speciesId)) {
    return { speciesId, source: "base", note: "Always available" };
  }
  if (getCaughtStarters(system).includes(speciesId)) {
    return { speciesId, source: "caught", note: "You have caught one, so it is yours to start with" };
  }
  const achievement = getAchievementFor(speciesId);
  if (system.permanentStarterUnlocks.includes(speciesId)) {
    return {
      speciesId,
      source: "earned",
      note: achievement?.description ?? "From before catching one was all it took",
    };
  }
  if (achievement) {
    const progress = achievement.goal > 1 ? ` (${getProgress(system, achievement.counter)}/${achievement.goal})` : "";
    return { speciesId, source: "locked", note: `Never seen in the wild. ${achievement.description}${progress}` };
  }
  return { speciesId, source: "locked", note: "Catch one, in any form, to start with it from then on" };
}

/** Remember who was caught in a finished run and how it ended, for the next one. Older catches lose their bonus. */
export function recordFinishedRun(system: PokelockeSystemData, session: PokelockeSessionData, isWon = false): void {
  const lastRun: PokelockeLastRun = { badges: session.badges, isWon };
  const starter = session.caughtFamilies[0];
  const { professorGift } = session.progress;
  if (starter !== undefined && hasFallen(session, starter)) {
    lastRun.fallenStarter = starter;
  }
  if (professorGift !== undefined && hasFallen(session, professorGift)) {
    lastRun.fallenGift = professorGift;
  }
  system.lastRun = lastRun;
  system.previousRunCaughtFamilies = session.routeCatchLedger
    .filter(entry => entry.caught)
    .map(entry => entry.familyId);
}

/** Whether somebody of a family is in the death box. Nobody can have two of the same family in a run. */
function hasFallen(session: PokelockeSessionData, speciesId: SpeciesId): boolean {
  return session.deathBox.some(({ pokemon }) => getFirstStage(pokemon.species) === getFirstStage(speciesId));
}
