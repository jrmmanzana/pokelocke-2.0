/*
 * SPDX-FileCopyrightText: 2026 Pokelocke contributors
 *
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { getPvpHost } from "#pokelocke/pvp/current-host";
import type { PvpGuest } from "#pokelocke/pvp/guest";
import type { Connection } from "#pokelocke/pvp/link";
import type { RoomKind } from "#pokelocke/pvp/protocol";
import { WatchHost } from "#pokelocke/pvp/watch-host";
import { RUN_MODE_LABELS } from "#pokelocke/run/run-mode";

/** The room of somebody else that this player is in. */
let guest: PvpGuest | null = null;

export function setCurrentGuest(newGuest: PvpGuest | null): void {
  guest = newGuest;
}

const LABELS: Readonly<Record<RoomKind, string>> = { ...RUN_MODE_LABELS, watch: "Spectator" };

export interface RoomStatus {
  code: string;
  label: string;
  connection: Connection;
  /** How many others watch this player, if this is a room for that. */
  watchers?: number;
}

/** Whether this player is a guest in the room of somebody else. */
export function isGuest(): boolean {
  return guest !== null;
}

/** What to tell a player about the room that they are in, or `null` if they are not in one. */
export function getRoomStatus(): RoomStatus | null {
  const host = getPvpHost();
  if (host) {
    return {
      code: host.code,
      label: LABELS[host.mode],
      connection: host.connection,
      ...(host instanceof WatchHost ? { watchers: host.countWatchers() } : {}),
    };
  }
  // It would cover what there is to see. Whoever watches finds out soon enough if there is nothing.
  if (guest?.mode === "watch" && guest.connection === "here") {
    return null;
  }
  return guest ? { code: guest.code, label: LABELS[guest.mode], connection: guest.connection } : null;
}
