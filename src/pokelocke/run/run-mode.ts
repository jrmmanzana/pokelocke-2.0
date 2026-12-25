/*
 * SPDX-FileCopyrightText: 2026 Pokelocke contributors
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import type { RoomMode } from "#pokelocke/pvp/protocol";
import type { PokelockeSessionData } from "#pokelocke/run/run-state";

/** On your own, or one of the two ways to play with a friend. */
export type RunMode = "solo" | RoomMode;

export const RUN_MODE_LABELS: Readonly<Record<RunMode, string>> = { solo: "Solo", coop: "Co-op", boss: "PvP" };

/** Whether a run needs a friend. Runs from before this was written down give themselves away. */
export function getRunMode(session: PokelockeSessionData | null | undefined): RunMode {
  if (session?.room) {
    return session.room.mode;
  }
  if (session?.coop) {
    return "coop";
  }
  const { doneJobs = [], seen = [] } = session?.bossPlayer ?? {};
  return doneJobs.length > 0 || seen.length > 0 ? "boss" : "solo";
}
