/*
 * SPDX-FileCopyrightText: 2026 Pokelocke contributors
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { globalScene } from "#app/global-scene";
import type { SpeciesId } from "#enums/species-id";
import type { Spoils } from "#pokelocke/pvp/protocol";
import { type PokelockeUnlockEvent, recordCatches, recordWin } from "#pokelocke/rules/unlocks";
import type { PokelockeSessionData, PokelockeSystemData } from "#pokelocke/run/run-state";

/** How many wins to remember, so that none of them counts twice. */
const REMEMBERED_WINS = 20;

/** Remember a win, for the friend to have it as well. */
export function noteCoopWin({ coop, deathBox }: PokelockeSessionData, team: readonly SpeciesId[]): void {
  if (coop) {
    coop.win = { team: [...team], losses: deathBox.length };
  }
}

/** What a run for two has brought so far. Both players keep all of it, and so does whoever takes the friend's place. */
export function getSpoils(session: PokelockeSessionData, run: string): Spoils {
  return {
    run,
    // The first two families are the first Pokemon of both players.
    starter: session.caughtFamilies[1] ?? session.caughtFamilies[0],
    caught: session.routeCatchLedger.filter(({ caught }) => caught).map(({ speciesId }) => speciesId),
    win: session.coop?.win ?? null,
  };
}

/**
 * Add what a run for two has brought to the friend's own save. Safe to call again with the same run.
 * @returns What is new
 */
export function addSpoils(system: PokelockeSystemData, { run, starter, caught, win }: Spoils): PokelockeUnlockEvent[] {
  const result = {
    caughtFamilies: [starter],
    routeCatchLedger: caught.map(speciesId => ({ speciesId, caught: true })),
    deathBox: { length: win?.losses ?? 0 },
  };
  const events = recordCatches(system, result);
  if (win && !system.coopWins?.includes(run)) {
    system.coopWins = [...(system.coopWins ?? []), run].slice(-REMEMBERED_WINS);
    events.push(...recordWin(system, result, win.team));
  }
  return events;
}

/** The same for the player of this browser, who may close it at any time. */
export function keepSpoils(spoils: Spoils): PokelockeUnlockEvent[] {
  const events = addSpoils(globalScene.gameData.pokelocke, spoils);
  void globalScene.gameData.saveSystem();
  return events;
}
