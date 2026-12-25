/*
 * SPDX-FileCopyrightText: 2026 Pokelocke contributors
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { globalScene } from "#app/global-scene";
import { getPvpHost } from "#pokelocke/pvp/current-host";
import { copyInviteLink } from "#pokelocke/pvp/invite";
import { startHosting, stopHosting } from "#pokelocke/pvp/rooms";
import { WatchHost } from "#pokelocke/pvp/watch-host";
import { getRunMode } from "#pokelocke/run/run-mode";

/** The room of those who watch, if there is one. */
export function getWatchHost(): WatchHost | null {
  const host = getPvpHost();
  return host instanceof WatchHost ? host : null;
}

/** Whether this player can let others watch: only in a run of their own, without a friend in it. */
export function canBeWatched(): boolean {
  const { pokelocke, currentBattle } = globalScene;
  return !!pokelocke && !!currentBattle && getRunMode(pokelocke) === "solo" && (!getPvpHost() || !!getWatchHost());
}

/** @returns What to tell the player */
export async function letFriendsWatch(): Promise<string> {
  const { code } = getWatchHost() ?? startHosting(undefined, undefined, "watch");
  const isCopied = await copyInviteLink(code, false);
  return isCopied
    ? "Link copied! Whoever opens it can watch, but not play."
    : `Friends can watch with the code ${code}: New game, Multiplayer, Join with a code.`;
}

export function stopWatching(): void {
  if (getWatchHost()) {
    stopHosting();
  }
}
