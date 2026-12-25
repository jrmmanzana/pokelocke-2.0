/*
 * SPDX-FileCopyrightText: 2026 Pokelocke contributors
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { getPvpHost } from "#pokelocke/pvp/current-host";
import type { PvpGuest } from "#pokelocke/pvp/guest";
import { RUN_MODE_LABELS } from "#pokelocke/run/run-mode";

/** The room of somebody else that this player is in. */
let guest: PvpGuest | null = null;

export function setCurrentGuest(newGuest: PvpGuest | null): void {
  guest = newGuest;
}

/** What to tell a player about the room that they are in, or `null` if they are not in one. */
export function getRoomStatus(): { code: string; label: string; isFriendHere: boolean } | null {
  const host = getPvpHost();
  if (host) {
    return { code: host.code, label: RUN_MODE_LABELS[host.mode], isFriendHere: host.isGuestHere };
  }
  return guest ? { code: guest.code, label: RUN_MODE_LABELS[guest.mode], isFriendHere: guest.isHostHere } : null;
}
