/*
 * SPDX-FileCopyrightText: 2026 Pokelocke contributors
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import type { RoomMode } from "#pokelocke/pvp/protocol";

const KEY = "pokelocke_last_friend";
/** After this long, nobody is waiting any more. */
const KEEP_MS = 14 * 24 * 60 * 60 * 1000;

/** Remember whose room this player is in, so that they can get back without the code. */
export function rememberFriend(code: string, mode: RoomMode): void {
  localStorage.setItem(KEY, JSON.stringify({ code, mode, at: Date.now() }));
}

export function forgetFriend(code: string): void {
  if (getLastFriend()?.code === code) {
    localStorage.removeItem(KEY);
  }
}

/** The room of a friend that this player was in last, if its run may still be going on. */
export function getLastFriend(): { code: string; mode: RoomMode } | null {
  try {
    const { code, mode, at } = JSON.parse(localStorage.getItem(KEY) ?? "null") ?? {};
    return typeof code === "string" && Date.now() - at < KEEP_MS
      ? { code, mode: mode === "coop" ? "coop" : "boss" }
      : null;
  } catch {
    return null;
  }
}
