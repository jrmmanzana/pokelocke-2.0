/*
 * SPDX-FileCopyrightText: 2026 Pokelocke contributors
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { speciesStarterCosts } from "#balance/starters";
import { getTrainerSpeciesPool } from "#pokelocke/content/species-pools";
import type { PokelockeTrainerPlan } from "#pokelocke/run/run-node";
import type { PokelockeSessionData } from "#pokelocke/run/run-state";
import { SeededPicker } from "#pokelocke/run/seeded-picker";

/** Everybody sends out two at a time, so whoever only has one Pokemon brings another that is no stronger. */
export function addSecondOpponent(session: PokelockeSessionData, { id, team, typeHint }: PokelockeTrainerPlan): void {
  if (team.length !== 1) {
    return;
  }
  const [ace] = team;
  const cost = Math.min((speciesStarterCosts as Record<number, number>)[ace.speciesId] ?? 3, 4);
  const pool = getTrainerSpeciesPool(typeHint === undefined ? [] : [typeHint], cost).filter(
    speciesId => speciesId !== ace.speciesId,
  );
  const speciesId = new SeededPicker(`${session.runSeed}-${id}-second`).pick(pool);
  // Whoever is the pride of the team comes last.
  team.unshift({ speciesId, level: Math.max(ace.level - 1, 2) });
}
